/**
 * src/middleware/rateLimiter.js
 * Express rate limiters.
 * - apiLimiter: General API rate limit (100 req / 15 min by default)
 * - authLimiter: Strict limit for auth routes (20 req / 15 min by default)
 */

import rateLimit from 'express-rate-limit';
import config from '../config/env.js';
import { errorResponse } from '../utils/response.js';

const createLimiter = (max, message) =>
  rateLimit({
    windowMs: config.rateLimit.windowMs,
    max,
    standardHeaders: true,  // Return rate-limit info in RateLimit-* headers
    legacyHeaders: false,    // Disable X-RateLimit-* headers
    handler: (_req, res) => {
      return errorResponse(
        res,
        message,
        429,
      );
    },
  });

export const apiLimiter = createLimiter(
  config.rateLimit.max,
  'Too many requests. Please slow down and try again later.',
);

export const authLimiter = createLimiter(
  config.rateLimit.authMax,
  'Too many authentication attempts. Please wait before trying again.',
);
