/**
 * src/utils/hash.js
 * Password and refresh-token hashing utilities.
 * Password hashes use bcryptjs; refresh tokens use keyed SHA-256 so a database
 * leak does not expose usable refresh tokens.
 */

import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import config from '../config/env.js';

const SALT_ROUNDS = 12;

/**
 * Hash a plain-text password.
 * @param {string} password
 * @returns {Promise<string>}
 */
export async function hashPassword(password) {
  return bcrypt.hash(password, SALT_ROUNDS);
}

/**
 * Compare a plain-text password against a stored hash.
 * @param {string} plain
 * @param {string} hash
 * @returns {Promise<boolean>}
 */
export async function comparePassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

/**
 * Hash a refresh token for storage. HMAC-SHA256 is deterministic so tokens can
 * be looked up by hash, and keying it with the refresh secret prevents offline
 * verification if the database is leaked without the application secret.
 * @param {string} token
 * @returns {string} 64-character hex digest
 */
export function hashRefreshToken(token) {
  return crypto
    .createHmac('sha256', config.jwt.refreshSecret)
    .update(token)
    .digest('hex');
}
