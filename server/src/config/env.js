/**
 * src/config/env.js
 * Loads and validates environment variables with sensible defaults.
 * Exports a frozen config object to prevent mutation at runtime.
 *
 * Production safety:
 * - JWT and cookie secrets must be explicitly provided, at least 32 characters,
 *   and must not be known placeholders.
 * - Access and refresh secrets must differ.
 * - CLIENT_ORIGIN must be an explicit, comma-separated list of valid origins.
 */

import 'dotenv/config';

const NODE_ENVS = new Set(['development', 'test', 'production']);
const PLACEHOLDER_PATTERNS = [
  'change-me',
  'changeme',
  'change_me',
  'your-secret',
  'your_secret',
  'replace-me',
  'replace_me',
  'example-secret',
  'example_secret',
];

function required(key) {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

function optional(key, defaultValue) {
  return process.env[key] ?? defaultValue;
}

function optionalInt(key, defaultValue) {
  const raw = process.env[key];
  if (raw === undefined || raw === '') return defaultValue;
  const parsed = parseInt(raw, 10);
  if (isNaN(parsed)) {
    throw new Error(`Environment variable ${key} must be an integer, got: "${raw}"`);
  }
  return parsed;
}

/**
 * Parse a boolean, integer hop count, or trusted proxy string.
 * @param {string} key
 * @param {boolean | number | string} defaultValue
 */
function optionalTrustProxy(key, defaultValue) {
  const raw = process.env[key];
  if (raw === undefined || raw === '') return defaultValue;
  if (raw === 'true') return true;
  if (raw === 'false') return false;

  const hops = Number(raw);
  if (Number.isInteger(hops) && hops >= 0) return hops;

  // Express also accepts IP/subnet strings for trust proxy.
  return raw;
}

/**
 * Validate a secret and reject known placeholder values.
 * @param {string} key
 * @param {string} value
 * @param {{ minLength?: number, productionOnly?: boolean }} [options]
 */
function validateSecret(key, value, { minLength = 32, productionOnly = false } = {}) {
  if (productionOnly && process.env.NODE_ENV !== 'production') return value;

  if (value.length < minLength) {
    throw new Error(
      `Environment variable ${key} must be at least ${minLength} characters long.`,
    );
  }

  const normalized = value.toLowerCase();
  if (PLACEHOLDER_PATTERNS.some((pattern) => normalized.includes(pattern))) {
    throw new Error(
      `Environment variable ${key} uses a placeholder value. Generate a strong random secret.`,
    );
  }

  if (new Set(value).size < 8) {
    throw new Error(
      `Environment variable ${key} does not have enough character variety. Generate a strong random secret.`,
    );
  }

  return value;
}

/**
 * Parse and validate CLIENT_ORIGIN. Multiple origins may be comma-separated.
 * @param {string} raw
 * @param {boolean} isProduction
 * @returns {string[]}
 */
function parseClientOrigins(raw, isProduction) {
  const origins = raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (origins.length === 0) {
    throw new Error('CLIENT_ORIGIN must contain at least one origin.');
  }

  for (const origin of origins) {
    if (origin === '*') {
      throw new Error('CLIENT_ORIGIN must not be a wildcard when credentials are enabled.');
    }

    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`CLIENT_ORIGIN contains an invalid origin: "${origin}"`);
    }

    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error(`CLIENT_ORIGIN must use http or https: "${origin}"`);
    }

    if (parsed.origin !== origin.replace(/\/$/, '')) {
      throw new Error(
        `CLIENT_ORIGIN must be a bare origin without a path: "${origin}"`,
      );
    }
  }

  if (isProduction && origins.some((origin) => origin.startsWith('http://localhost'))) {
    console.warn(
      'CLIENT_ORIGIN points at localhost in production. Set it to the public client origin.',
    );
  }

  return [...new Set(origins)];
}

const nodeEnv = optional('NODE_ENV', 'development');
if (!NODE_ENVS.has(nodeEnv)) {
  throw new Error(
    `NODE_ENV must be one of ${[...NODE_ENVS].join(', ')}, got: "${nodeEnv}"`,
  );
}

const isProduction = nodeEnv === 'production';
const isDevelopment = nodeEnv === 'development';

const jwtAccessSecret = validateSecret(
  'JWT_ACCESS_SECRET',
  required('JWT_ACCESS_SECRET'),
  { productionOnly: true },
);
const jwtRefreshSecret = validateSecret(
  'JWT_REFRESH_SECRET',
  required('JWT_REFRESH_SECRET'),
  { productionOnly: true },
);

if (jwtAccessSecret === jwtRefreshSecret) {
  throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different.');
}

const cookieSecret = validateSecret(
  'COOKIE_SECRET',
  isProduction
    ? required('COOKIE_SECRET')
    : optional('COOKIE_SECRET', 'development-only-cookie-secret-min-32-chars'),
  { productionOnly: true },
);

// Render exposes its public URL automatically as RENDER_EXTERNAL_URL. Using it
// as a fallback keeps the same-origin deployment working without duplicating
// the URL in two places. CLIENT_ORIGIN still wins when explicitly configured.
const clientOrigins = parseClientOrigins(
  optional('CLIENT_ORIGIN', optional('RENDER_EXTERNAL_URL', 'http://localhost:5173')),
  isProduction,
);

const config = Object.freeze({
  port: optionalInt('PORT', 5000),
  nodeEnv,
  isProduction,
  isDevelopment,
  isTest: nodeEnv === 'test',

  databaseUrl: required('DATABASE_URL'),

  jwt: Object.freeze({
    accessSecret: jwtAccessSecret,
    refreshSecret: jwtRefreshSecret,
    accessExpiry: optional('JWT_ACCESS_EXPIRY', '15m'),
    refreshExpiry: optional('JWT_REFRESH_EXPIRY', '7d'),
  }),

  cookieSecret,
  /** Primary origin, kept for backward compatibility. */
  clientOrigin: clientOrigins[0],
  /** All allowed browser origins, used by CORS and Socket.IO. */
  clientOrigins,
  logLevel: optional('LOG_LEVEL', 'info'),
  /** Express trust proxy setting. Disabled by default; set TRUST_PROXY=1 behind nginx. */
  trustProxy: optionalTrustProxy('TRUST_PROXY', false),

  rateLimit: Object.freeze({
    windowMs: optionalInt('RATE_LIMIT_WINDOW_MS', 900000),
    // General API traffic includes document reads and title updates. Keep this
    // high enough that normal editing never hits a 429.
    max: optionalInt('RATE_LIMIT_MAX', 1000),
    authMax: optionalInt('AUTH_RATE_LIMIT_MAX', 20),
  }),
});

export default config;
