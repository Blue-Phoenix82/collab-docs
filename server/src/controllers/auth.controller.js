/**
 * src/controllers/auth.controller.js
 * Auth route handlers — register, login, refresh, logout, getMe.
 * Refresh token is set as an HttpOnly cookie for XSS protection.
 */

import { z } from 'zod';
import * as authService from '../services/auth.service.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import {
  setCsrfCookie,
  clearCsrfCookie,
} from '../middleware/csrf.js';
import logger from '../config/logger.js';
import config from '../config/env.js';

// ── Validation Schemas ─────────────────────────────────────────────────────

const registerSchema = z.object({
  name: z.string().min(1, 'Name is required').max(255, 'Name too long').trim(),
  email: z.string().email('Invalid email address').toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password too long'),
});

const loginSchema = z.object({
  email: z.string().email('Invalid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

// ── Cookie Options ─────────────────────────────────────────────────────────

const REFRESH_COOKIE_NAME = 'refreshToken';

function getRefreshCookieOptions() {
  return {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: config.isProduction ? 'strict' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days in ms
    path: '/',
    signed: true,
  };
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: config.isProduction ? 'strict' : 'lax',
    path: '/',
  });
}

// ── Handlers ───────────────────────────────────────────────────────────────

/**
 * POST /api/auth/register
 */
export const register = [
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    const { name, email, password } = req.body;
    const { user, accessToken, refreshToken } = await authService.registerUser(name, email, password);

    res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());
    setCsrfCookie(res);

    return successResponse(
      res,
      { user, accessToken },
      'Account created successfully.',
      201,
    );
  }),
];

/**
 * POST /api/auth/login
 */
export const login = [
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const { user, accessToken, refreshToken } = await authService.loginUser(email, password);

    res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());
    setCsrfCookie(res);

    return successResponse(res, { user, accessToken }, 'Login successful.');
  }),
];

/**
 * POST /api/auth/refresh
 * Reads refresh token from HttpOnly cookie.
 */
export const refresh = asyncHandler(async (req, res) => {
  const token = req.signedCookies?.[REFRESH_COOKIE_NAME];

  if (!token) {
    return errorResponse(res, 'Refresh token not found. Please log in again.', 401);
  }

  const { accessToken, refreshToken: newRefreshToken } = await authService.refreshTokens(token);

  res.cookie(REFRESH_COOKIE_NAME, newRefreshToken, getRefreshCookieOptions());
  setCsrfCookie(res);

  return successResponse(res, { accessToken }, 'Token refreshed successfully.');
});

/**
 * POST /api/auth/logout
 * Reads refresh token from cookie, revokes it, clears the cookie.
 */
export const logout = asyncHandler(async (req, res) => {
  const token = req.signedCookies?.[REFRESH_COOKIE_NAME];

  await authService.logoutUser(token);

  clearRefreshCookie(res);
  clearCsrfCookie(res);

  return successResponse(res, null, 'Logged out successfully.');
});

/**
 * GET /api/auth/me
 * Returns the currently authenticated user's profile.
 * Requires authenticate middleware upstream.
 */
export const getMe = asyncHandler(async (req, res) => {
  const { id, email, name } = req.user;
  logger.info('User fetched own profile', { userId: id });
  return successResponse(res, { id, email, name }, 'Profile fetched successfully.');
});
