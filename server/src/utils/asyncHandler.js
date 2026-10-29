/**
 * src/utils/asyncHandler.js
 * Wraps an async Express route handler to automatically catch errors
 * and forward them to the Express error-handling middleware via next().
 *
 * @param {function} fn - Async Express handler (req, res, next) => Promise
 * @returns {function} Wrapped Express handler
 */
export function asyncHandler(fn) {
  return function asyncWrapper(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export default asyncHandler;
