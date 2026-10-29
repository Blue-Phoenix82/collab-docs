/**
 * src/middleware/authenticate.js
 * Extracts and verifies the Bearer JWT from the Authorization header.
 * Attaches req.user = { id, email, name } on success.
 * Returns 401 if token is missing, malformed, or expired.
 */

import { verifyAccessToken } from '../utils/jwt.js';
import { errorResponse } from '../utils/response.js';
import logger from '../config/logger.js';

/**
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
export function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return errorResponse(res, 'Authentication required. Please provide a valid Bearer token.', 401);
    }

    const token = authHeader.slice(7); // Remove "Bearer " prefix

    if (!token) {
      return errorResponse(res, 'Authentication token is missing.', 401);
    }

    const decoded = verifyAccessToken(token);

    // Attach only safe, non-sensitive user fields to req
    req.user = {
      id: decoded.id,
      email: decoded.email,
      name: decoded.name,
    };

    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return errorResponse(res, 'Access token has expired. Please refresh your session.', 401);
    }
    if (err.name === 'JsonWebTokenError') {
      return errorResponse(res, 'Invalid access token.', 401);
    }
    logger.error('Unexpected error in authenticate middleware', { error: err.message });
    return errorResponse(res, 'Authentication failed.', 401);
  }
}

export default authenticate;
