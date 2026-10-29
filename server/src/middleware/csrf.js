/**
 * src/middleware/csrf.js
 * Double-submit cookie CSRF protection for cookie-authenticated endpoints.
 *
 * The refresh and logout endpoints authenticate with an HttpOnly cookie, so a
 * cross-site request would otherwise be able to exercise that cookie. A random
 * CSRF token is stored in a readable cookie and must be echoed in the
 * `X-CSRF-Token` header. SameSite cookies remain the primary defence; this is
 * defence in depth for browsers and proxy configurations that weaken SameSite.
 */

import crypto from 'node:crypto';
import config from '../config/env.js';
import { errorResponse } from '../utils/response.js';

export const CSRF_COOKIE_NAME = 'csrfToken';
export const CSRF_HEADER_NAME = 'x-csrf-token';
export const CSRF_TOKEN_BYTES = 32;
export const CSRF_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Generate a cryptographically random CSRF token.
 * @returns {string} 64-character hex token
 */
export function generateCsrfToken() {
  return crypto.randomBytes(CSRF_TOKEN_BYTES).toString('hex');
}

/**
 * Cookie options for the readable CSRF cookie. It must be readable by the
 * client so the token can be echoed in the request header.
 * @returns {import('express').CookieOptions}
 */
export function getCsrfCookieOptions() {
  return {
    httpOnly: false,
    secure: config.isProduction,
    sameSite: config.isProduction ? 'strict' : 'lax',
    maxAge: CSRF_COOKIE_MAX_AGE_MS,
    path: '/',
  };
}

/**
 * Set a fresh CSRF cookie. Returns the token so callers can include it in a
 * response body if they need a non-cookie fallback.
 * @param {import('express').Response} res
 * @param {string} [token]
 * @returns {string}
 */
export function setCsrfCookie(res, token = generateCsrfToken()) {
  res.cookie(CSRF_COOKIE_NAME, token, getCsrfCookieOptions());
  return token;
}

/**
 * Clear the CSRF cookie.
 * @param {import('express').Response} res
 */
export function clearCsrfCookie(res) {
  res.clearCookie(CSRF_COOKIE_NAME, { path: '/' });
}

/**
 * Require a valid double-submit CSRF token.
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
export function requireCsrf(req, res, next) {
  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.get(CSRF_HEADER_NAME);

  if (
    typeof cookieToken !== 'string' ||
    typeof headerToken !== 'string' ||
    cookieToken.length === 0 ||
    cookieToken.length !== headerToken.length
  ) {
    return errorResponse(res, 'Invalid or missing CSRF token.', 403);
  }

  const cookieBuffer = Buffer.from(cookieToken);
  const headerBuffer = Buffer.from(headerToken);

  if (
    cookieBuffer.length !== headerBuffer.length ||
    !crypto.timingSafeEqual(cookieBuffer, headerBuffer)
  ) {
    return errorResponse(res, 'Invalid or missing CSRF token.', 403);
  }

  next();
}
