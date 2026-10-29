/**
 * src/services/sharing.service.js
 * Document sharing / member management.
 * Only the document OWNER can add, update, or remove members.
 */

import prisma from '../config/database.js';
import { AppError } from '../utils/AppError.js';
import logger from '../config/logger.js';

/**
 * Verify the requesting user is the document owner.
 * @param {string} docId
 * @param {string} userId
 */
async function assertOwner(docId, userId) {
  const document = await prisma.document.findUnique({
    where: { id: docId },
    select: { id: true, ownerId: true },
  });

  if (!document) {
    throw new AppError('Document not found.', 404);
  }

  if (document.ownerId !== userId) {
    throw new AppError('Only the document owner can manage sharing.', 403);
  }

  return document;
}

/**
 * Get all members of a document.
 * Accessible by any user who has access to the document.
 * @param {string} docId
 * @param {string} userId
 */
export async function getMembers(docId, userId) {
  // Verify the requesting user has at least some access
  const document = await prisma.document.findUnique({
    where: { id: docId },
    select: { id: true, ownerId: true },
  });

  if (!document) {
    throw new AppError('Document not found.', 404);
  }

  const isOwner = document.ownerId === userId;

  if (!isOwner) {
    const membership = await prisma.documentMember.findUnique({
      where: { documentId_userId: { documentId: docId, userId } },
    });
    if (!membership) {
      throw new AppError('You do not have access to this document.', 403);
    }
  }

  const members = await prisma.documentMember.findMany({
    where: { documentId: docId },
    select: {
      id: true,
      role: true,
      createdAt: true,
      user: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: 'asc' },
  });

  return members;
}

/**
 * Add a user as a member of a document.
 * @param {string} docId
 * @param {string} requestingUserId - Must be OWNER
 * @param {string} targetEmail - Email of user to add
 * @param {'VIEWER' | 'EDITOR'} role
 */
export async function addMember(docId, requestingUserId, targetEmail, role) {
  await assertOwner(docId, requestingUserId);

  // Find target user
  const targetUser = await prisma.user.findUnique({
    where: { email: targetEmail },
    select: { id: true, name: true, email: true },
  });

  if (!targetUser) {
    throw new AppError(`No user found with email: ${targetEmail}`, 404);
  }

  // Cannot share with yourself (you're already the owner)
  if (targetUser.id === requestingUserId) {
    throw new AppError('You cannot add yourself as a member — you are already the owner.', 400);
  }

  // Upsert membership (handles re-inviting with a new role)
  const member = await prisma.documentMember.upsert({
    where: {
      documentId_userId: { documentId: docId, userId: targetUser.id },
    },
    update: { role },
    create: { documentId: docId, userId: targetUser.id, role },
    select: {
      id: true,
      role: true,
      createdAt: true,
      user: { select: { id: true, name: true, email: true } },
    },
  });

  logger.info('Member added/updated', { docId, targetUserId: targetUser.id, role });
  return member;
}

/**
 * Update an existing member's role.
 * @param {string} docId
 * @param {string} requestingUserId - Must be OWNER
 * @param {string} memberId - DocumentMember.id
 * @param {'VIEWER' | 'EDITOR'} newRole
 */
export async function updateMemberRole(docId, requestingUserId, memberId, newRole) {
  await assertOwner(docId, requestingUserId);

  const membership = await prisma.documentMember.findFirst({
    where: { id: memberId, documentId: docId },
    select: { id: true, userId: true },
  });

  if (!membership) {
    throw new AppError('Member not found in this document.', 404);
  }

  // Cannot modify your own membership (you're the owner)
  if (membership.userId === requestingUserId) {
    throw new AppError('Cannot modify your own membership role as the owner.', 400);
  }

  const updated = await prisma.documentMember.update({
    where: { id: memberId },
    data: { role: newRole },
    select: {
      id: true,
      role: true,
      user: { select: { id: true, name: true, email: true } },
    },
  });

  logger.info('Member role updated', { docId, memberId, newRole });
  return updated;
}

/**
 * Remove a member from a document.
 * @param {string} docId
 * @param {string} requestingUserId - Must be OWNER
 * @param {string} memberId - DocumentMember.id
 */
export async function removeMember(docId, requestingUserId, memberId) {
  await assertOwner(docId, requestingUserId);

  const membership = await prisma.documentMember.findFirst({
    where: { id: memberId, documentId: docId },
    select: { id: true, userId: true },
  });

  if (!membership) {
    throw new AppError('Member not found in this document.', 404);
  }

  if (membership.userId === requestingUserId) {
    throw new AppError('Cannot remove yourself as the owner.', 400);
  }

  await prisma.documentMember.delete({ where: { id: memberId } });

  logger.info('Member removed', { docId, memberId });
}
