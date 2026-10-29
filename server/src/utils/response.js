/**
 * src/utils/response.js
 * Consistent API response shape helpers.
 * All responses: { success, message, data?, errors? }
 */

/**
 * Send a successful JSON response.
 * @param {import('express').Response} res
 * @param {any} data
 * @param {string} [message]
 * @param {number} [statusCode]
 */
export function successResponse(res, data = null, message = 'Success', statusCode = 200) {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
  });
}

/**
 * Send an error JSON response.
 * @param {import('express').Response} res
 * @param {string} [message]
 * @param {number} [statusCode]
 * @param {Record<string, string> | string[] | null} [errors]
 */
export function errorResponse(res, message = 'An error occurred', statusCode = 500, errors = null) {
  const body = {
    success: false,
    message,
  };
  if (errors !== null) {
    body.errors = errors;
  }
  return res.status(statusCode).json(body);
}
