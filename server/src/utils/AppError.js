/**
 * src/utils/AppError.js
 * Custom application error class.
 * Carries an HTTP status code and an optional array of field errors.
 */

export class AppError extends Error {
  /**
   * @param {string} message - Human-readable error message
   * @param {number} statusCode - HTTP status code (default 500)
   * @param {any} [errors] - Optional field-level validation errors
   */
  constructor(message, statusCode = 500, errors = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.errors = errors;
    this.isOperational = true; // Signals this is a known, expected error

    // Capture stack trace, excluding this constructor
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, AppError);
    }
  }
}

export default AppError;
