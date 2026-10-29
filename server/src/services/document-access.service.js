/**
 * src/services/document-access.service.js
 * Canonical document access and role resolution.
 *
 * This is the single source of truth for "what role does this user have on
 * this document?" and is shared by the REST authorization middleware and the
 * Socket.IO collaboration handlers.
 */

import prisma from '../config/database.js';

/** Role hierarchy: OWNER > EDITOR > VIEWER */
export const ROLE_RANK = Object.freeze({
  VIEWER: 1,
  EDITOR: 2,
  OWNER: 3,
});

/**
 * Resolve a user's access to a document.
 *
 * @param {string} docId
 * @param {string} userId
 * @returns {Promise<{ document: { id: string, ownerId: string }, role: 'OWNER' | 'EDITOR' | 'VIEWER' | null } | null>}
 *   `null` when the document does not exist. `role` is `null` when the user is
 *   not the owner and has no membership.
 */
export async function resolveDocumentAccess(docId, userId) {
  if (typeof docId !== 'string' || docId.length === 0) return null;
  if (typeof userId !== 'string' || userId.length === 0) return null;

  const document = await prisma.document.findUnique({
    where: { id: docId },
    select: { id: true, ownerId: true },
  });

  if (!document) return null;

  if (document.ownerId === userId) {
    return { document, role: 'OWNER' };
  }

  const membership = await prisma.documentMember.findUnique({
    where: {
      documentId_userId: { documentId: docId, userId },
    },
    select: { role: true },
  });

  return { document, role: membership?.role ?? null };
}

/**
 * Check whether `role` is at least as privileged as `requiredRole`.
 *
 * @param {'OWNER' | 'EDITOR' | 'VIEWER' | null | undefined} role
 * @param {'OWNER' | 'EDITOR' | 'VIEWER'} requiredRole
 * @returns {boolean}
 */
export function hasRoleAtLeast(role, requiredRole) {
  const userRank = ROLE_RANK[role] ?? 0;
  const requiredRank = ROLE_RANK[requiredRole] ?? 0;
  return userRank >= requiredRank;
}
