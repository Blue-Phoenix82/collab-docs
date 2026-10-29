/**
 * src/middleware/validate.js
 * Zod schema validation middleware factory.
 * Validates req.body against the provided schema.
 * Returns 400 with field-level errors on failure.
 */

import { errorResponse } from '../utils/response.js';

/**
 * Returns an Express middleware that validates req.body against a Zod schema.
 * @param {import('zod').ZodSchema} schema
 * @returns {import('express').RequestHandler}
 */
export function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      const errors = {};
      for (const issue of result.error.issues) {
        const field = issue.path.join('.');
        errors[field] = issue.message;
      }
      return errorResponse(res, 'Validation failed. Please check your input.', 400, errors);
    }

    // Replace req.body with the parsed (coerced + stripped) data
    req.body = result.data;
    next();
  };
}

export default validate;
