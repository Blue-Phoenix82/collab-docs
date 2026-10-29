/**
 * src/services/revision.service.js
 * Document revision history management and authorized restore.
 *
 * Revisions are versioned, document-scoped snapshots. Each snapshot stores the
 * title, sanitized plain text, and (when available) canonical Yjs state so a
 * restore can replace the live collaborative content without losing rich text.
 */

import * as Y from 'yjs';
import prisma from '../config/database.js';
import logger from '../config/logger.js';
import { AppError } from '../utils/AppError.js';
import {
  hasRoleAtLeast,
  resolveDocumentAccess,
} from './document-access.service.js';
import {
  applyRevisionToDoc,
  collaborationEvents,
  CONTENT_FORMAT,
  ensureRoomLoaded,
  flushRoom,
  markRoomDirty,
} from './collaboration-persistence.service.js';
import {
  deleteRoom,
  getRoom,
  getRoomUserCount,
} from '../websocket/rooms.js';
import {
  buildRevisionData,
  createRevisionInTransaction,
  REVISION_DETAIL_SELECT,
  REVISION_LIST_SELECT,
} from './revision-snapshot.service.js';
import {
  sanitizeRevisionContent,
  sanitizeTitle,
} from '../utils/sanitizeContent.js';

/**
 * Resolve document access and require at least the given role.
 * @param {string} documentId
 * @param {string} userId
 * @param {'VIEWER' | 'EDITOR' | 'OWNER'} requiredRole
 */
async function assertDocumentAccess(documentId, userId, requiredRole = 'VIEWER') {
  const access = await resolveDocumentAccess(documentId, userId);

  if (!access) {
    throw new AppError('Document not found.', 404);
  }

  if (!access.role) {
    throw new AppError('You do not have access to this document.', 403);
  }

  if (!hasRoleAtLeast(access.role, requiredRole)) {
    throw new AppError(
      `This action requires ${requiredRole} access. Your current role is ${access.role}.`,
      403,
    );
  }

  return access;
}

/**
 * Create a revision snapshot directly. Used by internal callers and tests.
 * @param {string} documentId
 * @param {string} content
 * @param {string} userId
 * @param {{ yjsState?: Uint8Array | Buffer | null }} [options]
 */
export async function createRevision(documentId, content, userId, options = {}) {
  await assertDocumentAccess(documentId, userId, 'EDITOR');

  return prisma.$transaction((tx) =>
    createRevisionInTransaction(tx, {
      documentId,
      content,
      yjsState: options.yjsState ?? null,
      authorId: userId,
    }),
  );
}

/**
 * List revisions for a document (newest version first).
 * Content is intentionally excluded to keep list responses light.
 * @param {string} documentId
 * @param {string} userId
 */
export async function getRevisions(documentId, userId) {
  await assertDocumentAccess(documentId, userId, 'VIEWER');

  const revisions = await prisma.documentRevision.findMany({
    where: { documentId },
    select: REVISION_LIST_SELECT,
    orderBy: { version: 'desc' },
    take: 100, // Safety cap
  });

  return revisions.map((revision) => ({
    ...revision,
    title: sanitizeTitle(revision.title),
  }));
}

/**
 * Get a specific revision's full content. The revision must belong to the
 * document in the URL, preventing cross-document IDOR.
 * @param {string} documentId
 * @param {string} revisionId
 * @param {string} userId
 */
export async function getRevisionById(documentId, revisionId, userId) {
  await assertDocumentAccess(documentId, userId, 'VIEWER');

  const revision = await prisma.documentRevision.findFirst({
    where: { id: revisionId, documentId },
    select: REVISION_DETAIL_SELECT,
  });

  if (!revision) {
    throw new AppError('Revision not found.', 404);
  }

  return {
    ...revision,
    title: sanitizeTitle(revision.title),
    // Defense in depth for rows created before server-side sanitization.
    content: sanitizeRevisionContent(revision.content),
  };
}

/**
 * Restore a revision into the live collaborative document.
 *
 * The restore is applied as a Yjs transaction on the server's canonical room,
 * persisted with a new versioned revision, and broadcast to connected clients
 * so every participant converges on the restored content.
 *
 * @param {string} documentId
 * @param {string} revisionId
 * @param {string} userId
 */
export async function restoreRevision(documentId, revisionId, userId) {
  await assertDocumentAccess(documentId, userId, 'EDITOR');

  const revision = await prisma.documentRevision.findFirst({
    where: { id: revisionId, documentId },
    select: {
      id: true,
      documentId: true,
      version: true,
      title: true,
      content: true,
      yjsState: true,
    },
  });

  if (!revision) {
    throw new AppError('Revision not found.', 404);
  }

  const ydoc = await ensureRoomLoaded(documentId);
  const room = getRoom(documentId);
  if (!room) {
    throw new AppError('The document room is not available. Please try again.', 503);
  }

  // Persist pending edits before replacing content; never silently overwrite
  // work that has not reached the database yet.
  const flushed = await flushRoom(documentId);
  if (!flushed) {
    throw new AppError(
      'The current document could not be saved before restoring. Please try again.',
      503,
    );
  }

  // Serialize against incoming socket updates and scheduled flushes. The gate
  // resolves when the restore finishes, so waiting writers proceed afterwards.
  let releaseRestore;
  const restoreGate = new Promise((resolve) => {
    releaseRestore = resolve;
  });
  room.restorePromise = restoreGate;

  const beforeVector = Y.encodeStateVector(ydoc);
  let broadcast = false;

  try {
    const restoredContent = applyRevisionToDoc(ydoc, revision);
    const state = Y.encodeStateAsUpdate(ydoc);
    const update = Y.encodeStateAsUpdate(ydoc, beforeVector);

    // Notify connected clients as soon as the canonical room has changed. If
    // persistence fails below, the room remains dirty and retries the save.
    broadcast = true;
    collaborationEvents.emit('document-restored', {
      docId: documentId,
      update: Buffer.from(update),
      sourceRevision: {
        id: revision.id,
        version: revision.version,
        title: sanitizeTitle(revision.title),
      },
      savedAt: new Date().toISOString(),
    });

    const now = new Date();
    const result = await prisma.$transaction(async (tx) => {
      const document = await tx.document.update({
        where: { id: documentId },
        data: {
          yjsState: Buffer.from(state),
          content: sanitizeRevisionContent(restoredContent),
          contentFormat: CONTENT_FORMAT,
          revisionVersion: { increment: 1 },
        },
        select: {
          id: true,
          title: true,
          content: true,
          updatedAt: true,
          revisionVersion: true,
        },
      });

      const newRevision = await tx.documentRevision.create({
        data: buildRevisionData({
          documentId,
          version: document.revisionVersion,
          title: document.title,
          content: restoredContent,
          yjsState: state,
          authorId: userId,
        }),
        select: REVISION_DETAIL_SELECT,
      });

      return { document, revision: newRevision };
    });

    room.updateVersion += 1;
    room.dirty = false;
    room.lastEditorId = userId;
    room.lastRevisionAt = now.getTime();
    room.lastRevisionContent = sanitizeRevisionContent(restoredContent);

    collaborationEvents.emit('document-saved', {
      docId: documentId,
      savedAt: now.toISOString(),
    });

    logger.info('Revision restored', {
      docId: documentId,
      revisionId,
      restoredVersion: revision.version,
      newVersion: result.revision.version,
      userId,
    });

    return {
      revision: result.revision,
      document: {
        id: result.document.id,
        title: result.document.title,
        content: result.document.content,
        updatedAt: result.document.updatedAt,
      },
    };
  } catch (err) {
    if (broadcast) {
      // The in-memory document has already changed. Keep it dirty so the
      // normal persistence retry can make the restore durable.
      markRoomDirty(documentId, userId);
    }

    logger.error('Failed to restore revision', {
      docId: documentId,
      revisionId,
      error: err.message,
    });
    throw err;
  } finally {
    releaseRestore();
    if (room.restorePromise === restoreGate) room.restorePromise = null;

    // A REST restore can load a room that has no connected users. Do not leave
    // it in memory after a successful save.
    if (getRoomUserCount(documentId) === 0 && !getRoom(documentId)?.dirty) {
      deleteRoom(documentId);
    }
  }
}
