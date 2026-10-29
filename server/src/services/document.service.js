/**
 * src/services/document.service.js
 * Document CRUD business logic with role-based access control.
 */

import prisma from '../config/database.js';
import { AppError } from '../utils/AppError.js';
import logger from '../config/logger.js';

// Select fields safe to return for documents
const DOCUMENT_SELECT = {
  id: true,
  title: true,
  content: true,
  ownerId: true,
  createdAt: true,
  updatedAt: true,
  owner: { select: { id: true, name: true, email: true } },
};

const DOCUMENT_LIST_SELECT = {
  id: true,
  title: true,
  ownerId: true,
  createdAt: true,
  updatedAt: true,
  owner: { select: { id: true, name: true, email: true } },
};

/**
 * Create a new document owned by the user.
 * @param {string} userId
 * @param {string} [title]
 * @param {string} [content]
 */
export async function createDocument(userId, title = 'Untitled Document', content = '') {
  const document = await prisma.document.create({
    data: { title, content, ownerId: userId },
    select: DOCUMENT_SELECT,
  });

  logger.info('Document created', { docId: document.id, userId });
  return { ...document, userRole: 'OWNER' };
}

/**
 * List all documents accessible by the user (owned + shared).
 * @param {string} userId
 */
export async function listDocuments(userId) {
  const [owned, shared] = await Promise.all([
    prisma.document.findMany({
      where: { ownerId: userId },
      select: DOCUMENT_LIST_SELECT,
      orderBy: { updatedAt: 'desc' },
    }),
    prisma.document.findMany({
      where: {
        members: { some: { userId } },
        ownerId: { not: userId },
      },
      select: {
        ...DOCUMENT_LIST_SELECT,
        members: {
          where: { userId },
          select: { role: true },
        },
      },
      orderBy: { updatedAt: 'desc' },
    }),
  ]);

  const ownedWithRole = owned.map((doc) => ({ ...doc, userRole: 'OWNER' }));
  const sharedWithRole = shared.map(({ members, ...doc }) => ({
    ...doc,
    userRole: members[0]?.role ?? 'VIEWER',
  }));

  return [...ownedWithRole, ...sharedWithRole].sort(
    (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt),
  );
}

/**
 * Get a single document by ID, verifying the user has access.
 * @param {string} docId
 * @param {string} userId
 */
export async function getDocumentById(docId, userId) {
  const document = await prisma.document.findUnique({
    where: { id: docId },
    select: {
      ...DOCUMENT_SELECT,
      members: {
        where: { userId },
        select: { role: true },
      },
    },
  });

  if (!document) {
    throw new AppError('Document not found.', 404);
  }

  const isOwner = document.ownerId === userId;
  const membership = document.members[0];

  if (!isOwner && !membership) {
    throw new AppError('You do not have access to this document.', 403);
  }

  const doc = { ...document };
  delete doc.members;
  return {
    ...doc,
    userRole: isOwner ? 'OWNER' : membership.role,
  };
}

/**
 * Update document metadata (title).
 * Content is owned by the Yjs collaboration state and is not writable here.
 * Requires EDITOR or OWNER access (enforced by authorize middleware before this).
 * @param {string} docId
 * @param {string} userId
 * @param {{ title?: string }} updates
 */
export async function updateDocument(docId, userId, updates) {
  // Verify document exists (access already checked by middleware)
  const document = await prisma.document.findUnique({
    where: { id: docId },
    select: { id: true, ownerId: true },
  });

  if (!document) {
    throw new AppError('Document not found.', 404);
  }

  const updated = await prisma.document.update({
    where: { id: docId },
    data: {
      ...(updates.title !== undefined && { title: updates.title }),
    },
    select: DOCUMENT_SELECT,
  });

  logger.info('Document updated', { docId, userId });
  return updated;
}

/**
 * Delete a document. Only the OWNER can delete.
 * @param {string} docId
 * @param {string} userId
 */
export async function deleteDocument(docId, userId) {
  const document = await prisma.document.findUnique({
    where: { id: docId },
    select: { id: true, ownerId: true },
  });

  if (!document) {
    throw new AppError('Document not found.', 404);
  }

  if (document.ownerId !== userId) {
    throw new AppError('Only the document owner can delete this document.', 403);
  }

  await prisma.document.delete({ where: { id: docId } });

  logger.info('Document deleted', { docId, userId });
}
