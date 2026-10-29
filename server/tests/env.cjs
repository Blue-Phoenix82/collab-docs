/**
 * tests/env.cjs
 * Runs before any test module is imported (Jest setupFiles).
 *
 * Tests must never target the development database. Require an explicit
 * TEST_DATABASE_URL and fail fast if it is missing or points at DATABASE_URL.
 */

const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

if (!testDatabaseUrl) {
  throw new Error(
    'TEST_DATABASE_URL is required to run tests. ' +
      'Create an isolated PostgreSQL test database and set TEST_DATABASE_URL in server/.env or the environment.',
  );
}

if (testDatabaseUrl === process.env.DATABASE_URL) {
  throw new Error(
    'TEST_DATABASE_URL must point to a different database than DATABASE_URL. ' +
      'Refusing to run destructive test cleanup against the development database.',
  );
}

process.env.DATABASE_URL = testDatabaseUrl;
process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-min-32-chars-long!!';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-min-32-chars-long!';
process.env.COOKIE_SECRET = 'test-cookie-secret-min-32-chars-long!!';
process.env.CLIENT_ORIGIN = 'http://localhost:5173';
process.env.JWT_ACCESS_EXPIRY = '15m';
process.env.JWT_REFRESH_EXPIRY = '7d';
process.env.RATE_LIMIT_MAX = '10000';
process.env.AUTH_RATE_LIMIT_MAX = '10000';
process.env.LOG_LEVEL = 'error';
