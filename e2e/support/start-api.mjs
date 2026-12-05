#!/usr/bin/env node
/**
 * Starts the API on an isolated port with a dedicated E2E database.
 *
 * - Refuses to use a database whose name does not contain "e2e" or "test".
 * - Refuses to use the database configured in server/.env or the root .env.
 * - Applies Prisma migrations before the server starts.
 *
 * This file is invoked by Playwright's webServer configuration.
 */

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const apiPort = process.env.E2E_API_PORT ?? '5001';
const clientPort = process.env.E2E_CLIENT_PORT ?? '5174';
// Resolve the E2E database from the environment or the Git-ignored local env
// files, so local credentials are not hard-coded in tracked source.
const databaseUrl =
  process.env.E2E_DATABASE_URL?.trim() ||
  parseEnvFile(path.join(repoRoot, 'server', '.env')).E2E_DATABASE_URL?.trim() ||
  parseEnvFile(path.join(repoRoot, '.env')).E2E_DATABASE_URL?.trim() ||
  'postgresql://postgres:postgres@127.0.0.1:5432/collab_docs_e2e?schema=public';

function parseEnvFile(filePath) {
  if (!existsSync(filePath)) return {};

  const values = {};
  const contents = readFileSync(filePath, 'utf8');

  for (const line of contents.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;

    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }

  return values;
}

function comparableDatabase(value) {
  try {
    const parsed = new URL(value);
    return `${parsed.protocol}//${parsed.host}${parsed.pathname}`.toLowerCase();
  } catch {
    return String(value ?? '').trim().toLowerCase();
  }
}

function fail(message) {
  console.error(`\n[E2E API] ${message}\n`);
  process.exit(1);
}

function assertSafeDatabase() {
  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    fail('E2E_DATABASE_URL must be a valid PostgreSQL connection URL.');
  }

  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    fail('E2E_DATABASE_URL must use the postgres or postgresql protocol.');
  }

  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (!databaseName) {
    fail('E2E_DATABASE_URL must include a database name.');
  }

  if (!/(e2e|test)/i.test(databaseName)) {
    fail(
      `Refusing to run E2E tests against database "${databaseName}". ` +
        'The database name must contain "e2e" or "test".'
    );
  }

  const configuredDatabases = [
    ['process.env.DATABASE_URL', process.env.DATABASE_URL],
    ['server/.env', parseEnvFile(path.join(repoRoot, 'server/.env')).DATABASE_URL],
    ['.env', parseEnvFile(path.join(repoRoot, '.env')).DATABASE_URL],
  ];

  for (const [source, value] of configuredDatabases) {
    if (
      value &&
      comparableDatabase(value) === comparableDatabase(databaseUrl)
    ) {
      fail(
        `E2E_DATABASE_URL must differ from the application database configured in ${source}.`
      );
    }
  }
}

function applyMigrations() {
  const prismaCli = path.join(repoRoot, 'node_modules', 'prisma', 'build', 'index.js');
  if (!existsSync(prismaCli)) {
    fail(
      'Prisma CLI was not found. Run `npm install` at the repository root before running E2E tests.'
    );
  }

  console.log(`[E2E API] Applying migrations to ${databaseUrl}`);
  const result = spawnSync(
    process.execPath,
    [
      prismaCli,
      'migrate',
      'deploy',
      '--schema',
      path.join(repoRoot, 'server', 'prisma', 'schema.prisma'),
    ],
    {
      cwd: repoRoot,
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: 'inherit',
    }
  );

  if (result.error) {
    fail(`Could not run Prisma migrations: ${result.error.message}`);
  }

  if (result.status !== 0) {
    fail(
      'Prisma migrations failed. Make sure PostgreSQL is running and the E2E database exists ' +
        `(for example: CREATE DATABASE collab_docs_e2e;).\n` +
        'You can point at another isolated database with E2E_DATABASE_URL.'
    );
  }
}

assertSafeDatabase();
applyMigrations();

const serverEnv = {
  ...process.env,
  NODE_ENV: 'test',
  PORT: apiPort,
  DATABASE_URL: databaseUrl,
  CLIENT_ORIGIN: `http://127.0.0.1:${clientPort},http://localhost:${clientPort}`,
  // Test-only secrets. They are long enough and different from each other, but
  // this process is never used for a real deployment.
  JWT_ACCESS_SECRET: 'e2e-access-secret-min-32-characters!!',
  JWT_REFRESH_SECRET: 'e2e-refresh-secret-min-32-characters!',
  COOKIE_SECRET: 'e2e-cookie-secret-min-32-characters!!',
  JWT_ACCESS_EXPIRY: '15m',
  JWT_REFRESH_EXPIRY: '7d',
  LOG_LEVEL: process.env.LOG_LEVEL ?? 'warn',
  RATE_LIMIT_MAX: '100000',
  AUTH_RATE_LIMIT_MAX: '1000',
  TRUST_PROXY: 'false',
  // Make revision and reconnect behaviour deterministic and fast in E2E.
  REVISION_MIN_INTERVAL_MS: '0',
  SOCKET_PING_INTERVAL_MS: '2000',
  SOCKET_PING_TIMEOUT_MS: '2000',
};

console.log(`[E2E API] Starting server on http://127.0.0.1:${apiPort}`);

const child = spawn(
  process.execPath,
  [path.join(repoRoot, 'server', 'src', 'server.js')],
  {
    cwd: repoRoot,
    env: serverEnv,
    stdio: 'inherit',
  }
);

child.on('error', (error) => {
  fail(`Failed to start the API server: ${error.message}`);
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.exit(0);
  }
  process.exit(code ?? 1);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    if (!child.killed) child.kill(signal);
  });
}
