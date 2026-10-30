/**
 * src/utils/jwt.js
 * JWT token generation and verification utilities.
 */

import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import config from '../config/env.js';

/**
 * Generate a short-lived access token.
 * @param {{ id: string, email: string, name: string }} payload
 * @returns {string}
 */
export function generateAccessToken(payload) {
  return jwt.sign(payload, config.jwt.accessSecret, {
    expiresIn: config.jwt.accessExpiry,
    issuer: 'collab-docs',
    audience: 'collab-docs-client',
  });
}

/**
 * Generate a long-lived refresh token.
 *
 * A unique `jti` is required: JWT `iat` has second precision, so signing the
 * same payload twice in one second would otherwise produce identical tokens.
 * Refresh rotation stores tokens by hash, and a duplicate would violate the
 * unique constraint and sign the user out.
 * @param {{ id: string, email: string }} payload
 * @returns {string}
 */
export function generateRefreshToken(payload) {
  return jwt.sign(payload, config.jwt.refreshSecret, {
    expiresIn: config.jwt.refreshExpiry,
    issuer: 'collab-docs',
    audience: 'collab-docs-client',
    jwtid: crypto.randomUUID(),
  });
}

/**
 * Verify an access token and return its decoded payload.
 * Throws JsonWebTokenError or TokenExpiredError on failure.
 * @param {string} token
 * @returns {jwt.JwtPayload}
 */
export function verifyAccessToken(token) {
  return jwt.verify(token, config.jwt.accessSecret, {
    issuer: 'collab-docs',
    audience: 'collab-docs-client',
  });
}

/**
 * Verify a refresh token and return its decoded payload.
 * @param {string} token
 * @returns {jwt.JwtPayload}
 */
export function verifyRefreshToken(token) {
  return jwt.verify(token, config.jwt.refreshSecret, {
    issuer: 'collab-docs',
    audience: 'collab-docs-client',
  });
}
