/**
 * src/middleware/authorize.js
 * Role-based document access middleware factory.
 * Usage: router.patch('/:id', authenticate, requireDocumentAccess('EDITOR'), handler)
 *
 * Role hierarchy: OWNER > EDITOR > VIEWER
 */

import {
  resolveDocumentAccess,
  hasRoleAtLeast,
} from '../services/document-access.service.js';
import { errorResponse } from '../utils/response.js';
import logger from '../config/logger.js';

/**
 * Middleware factory that checks whether the authenticated user has at least
 * `requiredRole` access on the document identified by req.params.id.
 *
 * @param {'VIEWER' | 'EDITOR' | 'OWNER'} requiredRole
 * @returns {import('express').RequestHandler}
 */
export function requireDocumentAccess(requiredRole) {
  return async (req, res, next) => {
    try {
      const { id: docId } = req.params;
      const userId = req.user?.id;

      if (!userId) {
        return errorResponse(res, 'Authentication required.', 401);
      }

      if (!docId) {
        return errorResponse(res, 'Document ID is required.', 400);
      }

      const access = await resolveDocumentAccess(docId, userId);

      if (!access) {
        return errorResponse(res, 'Document not found.', 404);
      }

      const { document, role } = access;

      if (!role) {
        return errorResponse(res, 'You do not have access to this document.', 403);
      }

      if (!hasRoleAtLeast(role, requiredRole)) {
        return errorResponse(
          res,
          `This action requires ${requiredRole} access. Your current role is ${role}.`,
          403,
        );
      }

      req.document = document;
      req.userDocumentRole = role;
      next();
    } catch (err) {
      logger.error('Error in requireDocumentAccess middleware', { error: err.message });
      next(err);
    }
  };
}

export default requireDocumentAccess;
