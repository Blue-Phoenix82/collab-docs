/**
 * src/websocket/handlers/collaboration.handler.js
 * Handles real-time Y.js document collaboration via Socket.IO.
 *
 * Events handled:
 *   join-document    — Join a document room, receive initial Y.js state
 *   leave-document   — Explicitly leave a document room
 *   yjs-update       — Binary Y.js update to apply and relay to room
 *   document-save    — Manual save trigger
 *
 * Write authorization:
 *   A socket must first join a document successfully. The role resolved at join
 *   time is stored on the socket. `yjs-update` and `document-save` require that
 *   stored role to be OWNER or EDITOR. Write paths never create a room.
 *
 * Auto-save: Debounced 2000ms after last yjs-update.
 */

import * as Y from 'yjs';
import prisma from '../../config/database.js';
import logger from '../../config/logger.js';
import { hasRoleAtLeast, resolveDocumentAccess } from '../../services/document-access.service.js';
import {
  addUserToRoom,
  removeUserFromRoom,
  getRoomDoc,
  getRoomDocIfExists,
  getRoomUsers,
} from '../rooms.js';

/** @type {Map<string, NodeJS.Timeout>} docId → debounce timer */
const saveTimers = new Map();

const SAVE_DEBOUNCE_MS = 2000;
const MAX_DOC_ID_LENGTH = 128;

/** Maximum accepted Yjs update size. */
export const MAX_YJS_UPDATE_BYTES = 1024 * 1024; // 1 MiB
/** Sliding rate-limit window for yjs-update events. */
export const YJS_UPDATE_RATE_WINDOW_MS = 5000;
/** Maximum yjs-update events per socket per window. */
export const YJS_UPDATE_RATE_MAX = 100;

/**
 * Emit a structured collaboration error to a socket.
 * @param {import('socket.io').Socket} socket
 * @param {string} code
 * @param {string} message
 */
function emitError(socket, code, message) {
  socket.emit('error', { code, message });
}

/**
 * Validate a document ID received over the wire.
 * @param {unknown} docId
 * @returns {docId is string}
 */
function isValidDocId(docId) {
  return (
    typeof docId === 'string' &&
    docId.length > 0 &&
    docId.length <= MAX_DOC_ID_LENGTH
  );
}

/**
 * Get the role stored on the socket for a document, if the socket joined it.
 * @param {import('socket.io').Socket} socket
 * @param {string} docId
 * @returns {'OWNER' | 'EDITOR' | 'VIEWER' | null}
 */
function getJoinedRole(socket, docId) {
  return socket.data.documentRoles?.get(docId) ?? null;
}

/**
 * Authorize a write event. Emits an error and returns null when rejected.
 * @param {import('socket.io').Socket} socket
 * @param {unknown} docId
 * @param {string} actionLabel
 * @returns {'OWNER' | 'EDITOR' | null}
 */
function authorizeWrite(socket, docId, actionLabel) {
  if (!isValidDocId(docId)) {
    emitError(socket, 'INVALID_DOCUMENT_ID', 'Invalid document ID.');
    return null;
  }

  const role = getJoinedRole(socket, docId);

  if (!role) {
    emitError(
      socket,
      'NOT_JOINED',
      'You must join the document before sending updates.',
    );
    return null;
  }

  if (!hasRoleAtLeast(role, 'EDITOR')) {
    emitError(
      socket,
      'FORBIDDEN',
      `You do not have permission to ${actionLabel} this document.`,
    );
    return null;
  }

  return role;
}

/**
 * Per-socket sliding-window rate limit for yjs-update.
 * @param {import('socket.io').Socket} socket
 * @returns {boolean} true when the update is allowed
 */
function checkUpdateRate(socket) {
  const now = Date.now();
  let rate = socket.data.yjsUpdateRate;

  if (!rate || now - rate.windowStart >= YJS_UPDATE_RATE_WINDOW_MS) {
    rate = { windowStart: now, count: 0, warned: false };
  }

  rate.count += 1;
  socket.data.yjsUpdateRate = rate;

  if (rate.count <= YJS_UPDATE_RATE_MAX) return true;

  if (!rate.warned) {
    rate.warned = true;
    emitError(
      socket,
      'RATE_LIMITED',
      'Too many document updates. Please slow down.',
    );
  }

  return false;
}

/**
 * Convert an incoming update to bytes, accepting the binary formats emitted by
 * Socket.IO as well as the legacy number-array format used by the web client.
 *
 * @param {unknown} update
 * @returns {{ bytes: Uint8Array } | { error: 'invalid' | 'too_large' }}
 */
function normalizeUpdate(update) {
  if (update instanceof Uint8Array) {
    if (update.byteLength === 0) return { error: 'invalid' };
    if (update.byteLength > MAX_YJS_UPDATE_BYTES) return { error: 'too_large' };
    return { bytes: update };
  }

  if (update instanceof ArrayBuffer) {
    if (update.byteLength === 0) return { error: 'invalid' };
    if (update.byteLength > MAX_YJS_UPDATE_BYTES) return { error: 'too_large' };
    return { bytes: new Uint8Array(update) };
  }

  if (Array.isArray(update)) {
    if (update.length === 0) return { error: 'invalid' };
    if (update.length > MAX_YJS_UPDATE_BYTES) return { error: 'too_large' };

    for (const byte of update) {
      if (!Number.isInteger(byte) || byte < 0 || byte > 255) {
        return { error: 'invalid' };
      }
    }

    return { bytes: Uint8Array.from(update) };
  }

  return { error: 'invalid' };
}

/**
 * Cancel a pending debounced save.
 * @param {string} docId
 */
function clearSaveTimer(docId) {
  if (saveTimers.has(docId)) {
    clearTimeout(saveTimers.get(docId));
    saveTimers.delete(docId);
  }
}

/**
 * Debounced save of Y.Doc text content to the database.
 * @param {string} docId
 * @param {string} userId  - User who triggered the save
 */
function scheduleSave(docId, userId) {
  clearSaveTimer(docId);

  const timer = setTimeout(async () => {
    saveTimers.delete(docId);
    await persistDocument(docId, userId);
  }, SAVE_DEBOUNCE_MS);

  saveTimers.set(docId, timer);
}

/**
 * Persist the current Y.Doc content to the database.
 * Also creates a revision snapshot.
 *
 * Returns false without touching the database when the room no longer exists,
 * so a pending timer cannot recreate an empty room after the last user leaves.
 *
 * @param {string} docId
 * @param {string} userId
 * @returns {Promise<boolean>}
 */
async function persistDocument(docId, userId) {
  try {
    const ydoc = getRoomDocIfExists(docId);
    if (!ydoc) {
      logger.debug('Skipped save for closed room', { docId });
      return false;
    }

    // Extract plain text from the shared Y.Text type named 'content'.
    // Phase 1b replaces this with canonical Y.Doc state persistence.
    const yText = ydoc.getText('content');
    const content = yText.toString();

    await prisma.$transaction([
      prisma.document.update({
        where: { id: docId },
        data: { content },
      }),
      prisma.documentRevision.create({
        data: { documentId: docId, content, createdBy: userId },
      }),
    ]);

    logger.info('Document auto-saved', { docId, userId, contentLength: content.length });
    return true;
  } catch (err) {
    logger.error('Failed to auto-save document', { docId, error: err.message });
    return false;
  }
}

/**
 * Register collaboration event handlers on a socket.
 * @param {import('socket.io').Socket} socket
 * @param {import('socket.io').Server} io
 */
export function registerCollaborationHandlers(socket, io) {
  const user = socket.data.user; // Set by auth middleware

  // ── join-document ──────────────────────────────────────────────────────────
  socket.on('join-document', async (docId) => {
    try {
      if (!isValidDocId(docId)) {
        emitError(socket, 'INVALID_DOCUMENT_ID', 'Invalid document ID.');
        return;
      }

      // Verify access and resolve the role once, using the same resolver as REST.
      const access = await resolveDocumentAccess(docId, user.id);

      if (!access || !access.role) {
        // If this socket previously joined, revoke that access immediately.
        if (socket.data.rooms?.has(docId)) {
          _leaveRoom(socket, io, docId, user);
        }

        emitError(socket, 'ACCESS_DENIED', 'Access denied to this document.');
        logger.warn('Unauthorized document join attempt via WebSocket', {
          userId: user.id,
          docId,
        });
        return;
      }

      // Join Socket.IO room
      socket.join(docId);

      // Track user in room map
      addUserToRoom(docId, socket.id, {
        id: user.id,
        name: user.name,
        email: user.email,
      });

      // Store current docId and authorized role on the socket
      if (!socket.data.rooms) socket.data.rooms = new Set();
      socket.data.rooms.add(docId);
      if (!socket.data.documentRoles) socket.data.documentRoles = new Map();
      socket.data.documentRoles.set(docId, access.role);

      // Send initial Y.Doc state to the joining client
      const ydoc = getRoomDoc(docId);
      const stateVector = Y.encodeStateAsUpdate(ydoc);
      socket.emit('yjs-initial-state', { docId, update: stateVector });

      // Broadcast updated presence to room
      const roomUsers = getRoomUsers(docId);
      io.to(docId).emit('presence-update', { docId, users: roomUsers });

      logger.info('User joined document room', {
        userId: user.id,
        docId,
        role: access.role,
        socketId: socket.id,
      });
    } catch (err) {
      logger.error('Error handling join-document', { error: err.message, userId: user.id, docId });
      emitError(socket, 'JOIN_FAILED', 'Failed to join document.');
    }
  });

  // ── leave-document ─────────────────────────────────────────────────────────
  socket.on('leave-document', (docId) => {
    if (!isValidDocId(docId)) return;
    _leaveRoom(socket, io, docId, user);
  });

  // ── yjs-update ─────────────────────────────────────────────────────────────
  socket.on('yjs-update', (payload) => {
    try {
      const { docId, update } =
        payload && typeof payload === 'object' ? payload : {};
      const role = authorizeWrite(socket, docId, 'edit');
      if (!role) return;

      if (!checkUpdateRate(socket)) return;

      const normalized = normalizeUpdate(update);
      if ('error' in normalized) {
        if (normalized.error === 'too_large') {
          emitError(
            socket,
            'UPDATE_TOO_LARGE',
            `Document update exceeds the ${MAX_YJS_UPDATE_BYTES}-byte limit.`,
          );
        } else {
          emitError(socket, 'INVALID_UPDATE', 'Invalid document update payload.');
        }
        return;
      }

      const ydoc = getRoomDocIfExists(docId);
      if (!ydoc) {
        emitError(socket, 'NOT_JOINED', 'You are no longer connected to this document.');
        return;
      }

      // Apply the binary update to the server-side Y.Doc. The explicit origin
      // distinguishes remote updates from future local/server-originated ones.
      Y.applyUpdate(ydoc, normalized.bytes, 'remote');

      // Relay update to all OTHER clients in the room
      socket.to(docId).emit('yjs-update', { docId, update: normalized.bytes });

      // Schedule debounced auto-save
      scheduleSave(docId, user.id);
    } catch (err) {
      logger.error('Error applying yjs-update', { error: err.message, docId, userId: user.id });
      emitError(socket, 'INVALID_UPDATE', 'Invalid document update payload.');
    }
  });

  // ── document-save ──────────────────────────────────────────────────────────
  socket.on('document-save', async (payload) => {
    try {
      const { docId } = payload && typeof payload === 'object' ? payload : {};
      const role = authorizeWrite(socket, docId, 'save');
      if (!role) return;

      // Cancel any pending debounce and save immediately
      clearSaveTimer(docId);

      const saved = await persistDocument(docId, user.id);
      if (!saved) {
        emitError(socket, 'SAVE_FAILED', 'Failed to save document.');
        return;
      }

      socket.emit('document-saved', { docId, savedAt: new Date().toISOString() });
    } catch (err) {
      logger.error('Error handling document-save', { error: err.message, docId, userId: user.id });
      emitError(socket, 'SAVE_FAILED', 'Failed to save document.');
    }
  });

  // ── disconnect ─────────────────────────────────────────────────────────────
  socket.on('disconnect', () => {
    const rooms = socket.data.rooms;
    if (rooms) {
      for (const docId of [...rooms]) {
        _leaveRoom(socket, io, docId, user);
      }
    }
    logger.info('Socket disconnected', { socketId: socket.id, userId: user.id });
  });
}

/**
 * Helper: remove a user from a room and broadcast updated presence.
 */
function _leaveRoom(socket, io, docId, user) {
  socket.leave(docId);
  socket.data.documentRoles?.delete(docId);
  removeUserFromRoom(docId, socket.id);
  if (socket.data.rooms) socket.data.rooms.delete(docId);

  const roomUsers = getRoomUsers(docId);
  io.to(docId).emit('presence-update', { docId, users: roomUsers });

  logger.info('User left document room', { userId: user.id, docId, socketId: socket.id });
}
