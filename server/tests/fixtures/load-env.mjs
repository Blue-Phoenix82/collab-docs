/**
 * tests/fixtures/load-env.mjs
 * Import the real config module so environment validation runs in a child
 * process. Exits non-zero if validation throws.
 */

await import('../../src/config/env.js');
