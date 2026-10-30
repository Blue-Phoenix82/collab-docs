/**
 * Shared E2E configuration and safety guards.
 *
 * The Playwright suite must never point at a developer or production database.
 * These values are used by both playwright.config.ts and the API launcher.
 */

const DEFAULT_E2E_DATABASE_URL =
  'postgresql://postgres:postgres@127.0.0.1:5432/collab_docs_e2e?schema=public';

function readPort(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;

  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`${name} must be a valid TCP port, got "${raw}".`);
  }
  return parsed;
}

export const E2E_API_PORT = readPort('E2E_API_PORT', 5001);
export const E2E_CLIENT_PORT = readPort('E2E_CLIENT_PORT', 5174);

export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL?.trim() || DEFAULT_E2E_DATABASE_URL;

export const API_BASE_URL = `http://127.0.0.1:${E2E_API_PORT}`;
export const CLIENT_BASE_URL = `http://127.0.0.1:${E2E_CLIENT_PORT}`;

function comparableDatabase(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}${parsed.pathname}`.toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
}

/**
 * Reject any E2E database that is not clearly an isolated test database.
 */
export function assertSafeE2eDatabase(url = E2E_DATABASE_URL): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('E2E_DATABASE_URL must be a valid PostgreSQL connection URL.');
  }

  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error('E2E_DATABASE_URL must use the postgres or postgresql protocol.');
  }

  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (!databaseName) {
    throw new Error('E2E_DATABASE_URL must include a database name.');
  }

  if (!/(e2e|test)/i.test(databaseName)) {
    throw new Error(
      `Refusing to run E2E tests against database "${databaseName}". ` +
        'The database name must contain "e2e" or "test".'
    );
  }

  const configuredDatabase = process.env.DATABASE_URL;
  if (
    configuredDatabase &&
    comparableDatabase(configuredDatabase) === comparableDatabase(url)
  ) {
    throw new Error(
      'E2E_DATABASE_URL must differ from DATABASE_URL. Refusing to run E2E tests against the configured application database.'
    );
  }
}

assertSafeE2eDatabase();
