/**
 * src/services/revision.service.js
 * Document revision history management.
 */

import prisma from '../config/database.js';
import { AppError } from '../utils/AppError.js';

/**
 * Verify that a user has at least VIEWER access to a document.
 * @param {string} docId
 * @param {string} userId
 */
async function assertDocumentAccess(docId, userId) {
  const document = await prisma.document.findUnique({
    where: { id: docId },
    select: {
      id: true,
      ownerId: true,
      members: {
        where: { userId },
        select: { id: true },
      },
    },
  });

  if (!document) {
    throw new AppError('Document not found.', 404);
  }

  const isOwner = document.ownerId === userId;
  const isMember = document.members.length > 0;

  if (!isOwner && !isMember) {
    throw new AppError('You do not have access to this document.', 403);
  }

  return document;
}

/**
 * Create a new revision snapshot for a document.
 * Typically called automatically by the collaboration handler.
 * @param {string} docId
 * @param {string} content
 * @param {string} userId
 */
export async function createRevision(docId, content, userId) {
  const revision = await prisma.documentRevision.create({
    data: { documentId: docId, content, createdBy: userId },
    select: {
      id: true,
      content: true,
      createdAt: true,
      author: { select: { id: true, name: true, email: true } },
    },
  });
  return revision;
}

/**
 * List all revisions for a document (newest first).
 * Strips content from list results to keep payloads light.
 * @param {string} docId
 * @param {string} userId
 */
export async function getRevisions(docId, userId) {
  await assertDocumentAccess(docId, userId);

  const revisions = await prisma.documentRevision.findMany({
    where: { documentId: docId },
    select: {
      id: true,
      createdAt: true,
      author: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 100, // Safety cap
  });

  return revisions;
}

/**
 * Get a specific revision's full content.
 * @param {string} revisionId
 * @param {string} userId
 */
export async function getRevisionById(revisionId, userId) {
  const revision = await prisma.documentRevision.findUnique({
    where: { id: revisionId },
    select: {
      id: true,
      content: true,
      createdAt: true,
      documentId: true,
      author: { select: { id: true, name: true, email: true } },
    },
  });

  if (!revision) {
    throw new AppError('Revision not found.', 404);
  }

  // Verify the user has access to the parent document
  await assertDocumentAccess(revision.documentId, userId);

  return revision;
}
