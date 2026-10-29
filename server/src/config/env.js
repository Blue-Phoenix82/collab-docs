/**
 * src/config/env.js
 * Loads and validates environment variables with sensible defaults.
 * Exports a frozen config object to prevent mutation at runtime.
 */

import 'dotenv/config';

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

const config = Object.freeze({
  port: optionalInt('PORT', 5000),
  nodeEnv: optional('NODE_ENV', 'development'),
  isProduction: optional('NODE_ENV', 'development') === 'production',
  isDevelopment: optional('NODE_ENV', 'development') === 'development',

  databaseUrl: required('DATABASE_URL'),

  jwt: Object.freeze({
    accessSecret: required('JWT_ACCESS_SECRET'),
    refreshSecret: required('JWT_REFRESH_SECRET'),
    accessExpiry: optional('JWT_ACCESS_EXPIRY', '15m'),
    refreshExpiry: optional('JWT_REFRESH_EXPIRY', '7d'),
  }),

  cookieSecret: optional('COOKIE_SECRET', 'change-me-cookie-secret-min-32-chars'),
  clientOrigin: optional('CLIENT_ORIGIN', 'http://localhost:5173'),
  logLevel: optional('LOG_LEVEL', 'info'),

  rateLimit: Object.freeze({
    windowMs: optionalInt('RATE_LIMIT_WINDOW_MS', 900000),
    max: optionalInt('RATE_LIMIT_MAX', 100),
    authMax: optionalInt('AUTH_RATE_LIMIT_MAX', 20),
  }),
});

export default config;
