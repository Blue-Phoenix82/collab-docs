/**
 * src/middleware/errorHandler.js
 * Global Express error handler.
 * - Maps Prisma errors to appropriate HTTP codes.
 * - Hides stack traces in production.
 * - Returns consistent { success, message, errors? } shape.
 */

import { Prisma } from '@prisma/client';
import logger from '../config/logger.js';
import config from '../config/env.js';
import { AppError } from '../utils/AppError.js';

/**
 * @param {Error} err
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} _next
 */
export function errorHandler(err, req, res, _next) {
  // ── Prisma known errors ────────────────────────────────────────────────────
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      // Unique constraint violation
      const fields = err.meta?.target ?? [];
      logger.warn('Prisma unique constraint violation', { code: err.code, fields });
      return res.status(409).json({
        success: false,
        message: 'A record with that value already exists.',
        errors: { fields },
      });
    }

    if (err.code === 'P2025') {
      // Record not found
      logger.warn('Prisma record not found', { code: err.code });
      return res.status(404).json({
        success: false,
        message: 'The requested resource was not found.',
      });
    }

    logger.error('Prisma known request error', { code: err.code, message: err.message });
    return res.status(400).json({
      success: false,
      message: 'Database request error.',
    });
  }

  // ── Prisma validation errors ───────────────────────────────────────────────
  if (err instanceof Prisma.PrismaClientValidationError) {
    logger.error('Prisma validation error', { message: err.message });
    return res.status(400).json({
      success: false,
      message: 'Invalid data provided to the database.',
    });
  }

  // ── Operational / AppError ─────────────────────────────────────────────────
  if (err instanceof AppError && err.isOperational) {
    logger.warn('Operational error', {
      message: err.message,
      statusCode: err.statusCode,
      path: req.path,
    });
    const body = {
      success: false,
      message: err.message,
    };
    if (err.errors) body.errors = err.errors;
    return res.status(err.statusCode).json(body);
  }

  // ── Unexpected / programming errors ───────────────────────────────────────
  logger.error('Unhandled error', {
    message: err.message,
    stack: config.isProduction ? undefined : err.stack,
    path: req.path,
    method: req.method,
  });

  return res.status(500).json({
    success: false,
    message: config.isProduction
      ? 'An unexpected error occurred. Please try again later.'
      : err.message,
    ...(config.isProduction ? {} : { stack: err.stack }),
  });
}

export default errorHandler;
