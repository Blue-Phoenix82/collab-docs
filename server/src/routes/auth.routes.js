/**
 * src/routes/auth.routes.js
 * Authentication routes.
 * POST /register, POST /login, POST /refresh, POST /logout, GET /me
 */

import { Router } from 'express';
import { register, login, refresh, logout, getMe } from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { authLimiter } from '../middleware/rateLimiter.js';

const router = Router();

// Apply strict rate limiting to all auth routes
router.use(authLimiter);

/**
 * @route   POST /api/auth/register
 * @desc    Register a new user account
 * @access  Public
 */
router.post('/register', register);

/**
 * @route   POST /api/auth/login
 * @desc    Authenticate user and return tokens
 * @access  Public
 */
router.post('/login', login);

/**
 * @route   POST /api/auth/refresh
 * @desc    Issue new access/refresh token pair using the HttpOnly cookie
 * @access  Public (uses refresh token cookie)
 */
router.post('/refresh', refresh);

/**
 * @route   POST /api/auth/logout
 * @desc    Revoke refresh token and clear cookie
 * @access  Public (uses refresh token cookie)
 */
router.post('/logout', logout);

/**
 * @route   GET /api/auth/me
 * @desc    Get the currently authenticated user's profile
 * @access  Private
 */
router.get('/me', authenticate, getMe);

export default router;
