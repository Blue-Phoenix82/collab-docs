/**
 * tests/env-validation.test.js
 * Production configuration must fail fast on missing, short, placeholder, or
 * duplicated secrets. Each case runs the real config module in a child process
 * so module caching cannot hide a previous result.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const configLoader = path.join(testDir, 'fixtures', 'load-env.mjs');
const emptyCwd = fs.mkdtempSync(path.join(os.tmpdir(), 'collab-env-test-'));

const strongEnv = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/collab_docs?schema=public',
  JWT_ACCESS_SECRET: 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8',
  JWT_REFRESH_SECRET: 'Z9y8X7w6V5u4T3s2R1q0P9o8N7m6L5k4J3i2',
  COOKIE_SECRET: 'C0o1K2i3E4s5E6c7R8e9T0m1I2n3G4h5J6k7',
  CLIENT_ORIGIN: 'https://docs.example.com',
  LOG_LEVEL: 'error',
};

/**
 * Run config loading with the supplied overrides.
 * @param {Record<string, string | undefined>} overrides
 */
function loadConfig(overrides = {}) {
  const env = { ...process.env, ...strongEnv, ...overrides };

  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete env[key];
  }

  return spawnSync(process.execPath, [configLoader], {
    cwd: emptyCwd,
    env,
    encoding: 'utf8',
    timeout: 20000,
  });
}

afterAll(() => {
  fs.rmSync(emptyCwd, { recursive: true, force: true });
});

describe('production environment validation', () => {
  it('accepts strong, distinct secrets and an explicit origin', () => {
    const result = loadConfig();
    expect(result.status).toBe(0);
  });

  it('accepts multiple comma-separated origins', () => {
    const result = loadConfig({
      CLIENT_ORIGIN: 'https://docs.example.com,https://admin.example.com',
    });

    expect(result.status).toBe(0);
  });

  it('rejects placeholder JWT secrets', () => {
    const result = loadConfig({
      JWT_ACCESS_SECRET: 'change-me-access-secret-min-32-chars',
    });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/placeholder/i);
  });

  it('rejects secrets shorter than 32 characters', () => {
    const result = loadConfig({ JWT_REFRESH_SECRET: 'too-short-secret' });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/at least 32 characters/i);
  });

  it('rejects identical access and refresh secrets', () => {
    const result = loadConfig({
      JWT_REFRESH_SECRET: strongEnv.JWT_ACCESS_SECRET,
    });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/must be different/i);
  });

  it('requires COOKIE_SECRET in production', () => {
    const result = loadConfig({ COOKIE_SECRET: undefined });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/COOKIE_SECRET/);
  });

  it('rejects a wildcard client origin', () => {
    const result = loadConfig({ CLIENT_ORIGIN: '*' });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/wildcard/i);
  });

  it('rejects a client origin containing a path', () => {
    const result = loadConfig({
      CLIENT_ORIGIN: 'https://docs.example.com/app',
    });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/bare origin/i);
  });

  it('allows development placeholders so local setup still works', () => {
    const result = loadConfig({
      NODE_ENV: 'development',
      JWT_ACCESS_SECRET: 'change-me-access-secret-min-32-chars',
      JWT_REFRESH_SECRET: 'change-me-refresh-secret-min-32-chars',
      COOKIE_SECRET: undefined,
    });

    expect(result.status).toBe(0);
  });
});
