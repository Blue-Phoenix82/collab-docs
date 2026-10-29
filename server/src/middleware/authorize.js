/**
 * src/middleware/authorize.js
 * Role-based document access middleware factory.
 * Usage: router.patch('/:id', authenticate, requireDocumentAccess('EDITOR'), handler)
 *
 * Role hierarchy: OWNER > EDITOR > VIEWER
 */

import prisma from '../config/database.js';
import { errorResponse } from '../utils/response.js';
import logger from '../config/logger.js';

const ROLE_RANK = { VIEWER: 1, EDITOR: 2, OWNER: 3 };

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

      // Check if user is the document owner
      const document = await prisma.document.findUnique({
        where: { id: docId },
        select: { id: true, ownerId: true },
      });

      if (!document) {
        return errorResponse(res, 'Document not found.', 404);
      }

      // OWNER always has full access
      if (document.ownerId === userId) {
        req.document = document;
        req.userDocumentRole = 'OWNER';
        return next();
      }

      // Look up member role
      const membership = await prisma.documentMember.findUnique({
        where: {
          documentId_userId: { documentId: docId, userId },
        },
        select: { role: true },
      });

      if (!membership) {
        return errorResponse(res, 'You do not have access to this document.', 403);
      }

      const userRank = ROLE_RANK[membership.role] ?? 0;
      const requiredRank = ROLE_RANK[requiredRole] ?? 0;

      if (userRank < requiredRank) {
        return errorResponse(
          res,
          `This action requires ${requiredRole} access. Your current role is ${membership.role}.`,
          403,
        );
      }

      req.document = document;
      req.userDocumentRole = membership.role;
      next();
    } catch (err) {
      logger.error('Error in requireDocumentAccess middleware', { error: err.message });
      next(err);
    }
  };
}

export default requireDocumentAccess;
