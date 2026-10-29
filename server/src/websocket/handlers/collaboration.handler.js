/**
 * src/websocket/handlers/collaboration.handler.js
 * Handles real-time Y.js document collaboration via Socket.IO.
 *
 * Events handled:
 *   join-document    — Join a room, exchange Yjs state vectors, receive missing state
 *   leave-document   — Explicitly leave a document room
 *   yjs-update       — Binary Y.js update to apply and relay to room
 *   document-save    — Manual save trigger
 *
 * Write authorization:
 *   A socket must first join a document successfully. The role resolved at join
 *   time is stored on the socket. `yjs-update` and `document-save` require that
 *   stored role to be OWNER or EDITOR. Write paths never create a room.
 *
 * Persistence:
 *   Updates mark the room dirty. Saves are debounced (2s) with a maximum wait
 *   (10s). The last disconnect flushes before the room is destroyed.
 */

import * as Y from 'yjs';
import logger from '../../config/logger.js';
import { hasRoleAtLeast, resolveDocumentAccess } from '../../services/document-access.service.js';
import {
  ensureRoomLoaded,
  flushRoom,
  markRoomDirty,
} from '../../services/collaboration-persistence.service.js';
import {
  addUserToRoom,
  removeUserFromRoom,
  getRoom,
  getRoomDocIfExists,
  getRoomUserCount,
  getRoomUsers,
  deleteRoom,
} from '../rooms.js';

const MAX_DOC_ID_LENGTH = 128;

/** Maximum accepted Yjs update or state-vector size. */
export const MAX_YJS_UPDATE_BYTES = 1024 * 1024; // 1 MiB
/** Sliding rate-limit window for yjs-update events. */
export const YJS_UPDATE_RATE_WINDOW_MS = 5000;
/** Maximum yjs-update events per socket per window. */
export const YJS_UPDATE_RATE_MAX = 100;
/** Sliding rate-limit window for document-save events. */
export const SAVE_RATE_WINDOW_MS = 10000;
/** Maximum manual saves per socket per window. */
export const SAVE_RATE_MAX = 10;
/** Sliding rate-limit window for join-document attempts. */
export const JOIN_RATE_WINDOW_MS = 10000;
/** Maximum join-document attempts per socket per window. */
export const JOIN_RATE_MAX = 20;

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
 * Per-socket sliding-window rate limit.
 * @param {import('socket.io').Socket} socket
 * @param {string} key
 * @param {{ max: number, windowMs: number, message: string }} options
 * @returns {boolean} true when the event is allowed
 */
function checkRate(socket, key, { max, windowMs, message }) {
  const now = Date.now();
  let rate = socket.data[key];

  if (!rate || now - rate.windowStart >= windowMs) {
    rate = { windowStart: now, count: 0, warned: false };
  }

  rate.count += 1;
  socket.data[key] = rate;

  if (rate.count <= max) return true;

  if (!rate.warned) {
    rate.warned = true;
    emitError(socket, 'RATE_LIMITED', message);
  }

  return false;
}

/**
 * Per-socket sliding-window rate limit for yjs-update.
 * @param {import('socket.io').Socket} socket
 * @returns {boolean} true when the update is allowed
 */
function checkUpdateRate(socket) {
  return checkRate(socket, 'yjsUpdateRate', {
    max: YJS_UPDATE_RATE_MAX,
    windowMs: YJS_UPDATE_RATE_WINDOW_MS,
    message: 'Too many document updates. Please slow down.',
  });
}

/**
 * Per-socket rate limit for manual save triggers.
 * @param {import('socket.io').Socket} socket
 * @returns {boolean} true when the save is allowed
 */
function checkSaveRate(socket) {
  return checkRate(socket, 'documentSaveRate', {
    max: SAVE_RATE_MAX,
    windowMs: SAVE_RATE_WINDOW_MS,
    message: 'Too many save requests. Please slow down.',
  });
}

/**
 * Per-socket rate limit for join attempts, before any database work.
 * @param {import('socket.io').Socket} socket
 * @returns {boolean} true when the join is allowed
 */
function checkJoinRate(socket) {
  return checkRate(socket, 'documentJoinRate', {
    max: JOIN_RATE_MAX,
    windowMs: JOIN_RATE_WINDOW_MS,
    message: 'Too many document join attempts. Please slow down.',
  });
}

/**
 * Convert an incoming binary payload to bytes. Accepts the binary formats
 * emitted by Socket.IO and the legacy number-array format used by older web
 * clients.
 *
 * @param {unknown} value
 * @param {{ allowEmpty?: boolean }} [options]
 * @returns {{ bytes: Uint8Array } | { error: 'invalid' | 'too_large' }}
 */
function normalizeBinary(value, { allowEmpty = false } = {}) {
  if (value instanceof Uint8Array) {
    if (value.byteLength === 0 && !allowEmpty) return { error: 'invalid' };
    if (value.byteLength > MAX_YJS_UPDATE_BYTES) return { error: 'too_large' };
    return { bytes: value };
  }

  if (value instanceof ArrayBuffer) {
    if (value.byteLength === 0 && !allowEmpty) return { error: 'invalid' };
    if (value.byteLength > MAX_YJS_UPDATE_BYTES) return { error: 'too_large' };
    return { bytes: new Uint8Array(value) };
  }

  if (Array.isArray(value)) {
    if (value.length === 0 && !allowEmpty) return { error: 'invalid' };
    if (value.length > MAX_YJS_UPDATE_BYTES) return { error: 'too_large' };

    for (const byte of value) {
      if (!Number.isInteger(byte) || byte < 0 || byte > 255) {
        return { error: 'invalid' };
      }
    }

    return { bytes: Uint8Array.from(value) };
  }

  return { error: 'invalid' };
}

/**
 * Register collaboration event handlers on a socket.
 * @param {import('socket.io').Socket} socket
 * @param {import('socket.io').Server} io
 */
export function registerCollaborationHandlers(socket, io) {
  const user = socket.data.user; // Set by auth middleware

  // ── join-document ──────────────────────────────────────────────────────────
  socket.on('join-document', async (payload) => {
    try {
      const isObjectPayload = payload && typeof payload === 'object';
      const docId = isObjectPayload ? payload.docId : payload;

      if (!isValidDocId(docId)) {
        emitError(socket, 'INVALID_DOCUMENT_ID', 'Invalid document ID.');
        return;
      }

      if (!checkJoinRate(socket)) return;

      let clientStateVector = null;
      if (
        isObjectPayload &&
        payload.stateVector !== null &&
        payload.stateVector !== undefined
      ) {
        const normalized = normalizeBinary(payload.stateVector, { allowEmpty: true });
        if ('error' in normalized) {
          emitError(socket, 'INVALID_STATE_VECTOR', 'Invalid state vector payload.');
          return;
        }
        clientStateVector = normalized.bytes;
      }

      // Verify access and resolve the role once, using the same resolver as REST.
      const access = await resolveDocumentAccess(docId, user.id);

      if (!access || !access.role) {
        // If this socket previously joined, revoke that access immediately.
        if (socket.data.rooms?.has(docId)) {
          await _leaveRoom(socket, io, docId, user);
        }

        emitError(socket, 'ACCESS_DENIED', 'Access denied to this document.');
        logger.warn('Unauthorized document join attempt via WebSocket', {
          userId: user.id,
          docId,
        });
        return;
      }

      // Load canonical state (or seed legacy content) before exposing the room.
      const ydoc = await ensureRoomLoaded(docId);

      let initialUpdate;
      try {
        initialUpdate = clientStateVector
          ? Y.encodeStateAsUpdate(ydoc, clientStateVector)
          : Y.encodeStateAsUpdate(ydoc);
      } catch (err) {
        logger.warn('Invalid Yjs state vector on join', {
          userId: user.id,
          docId,
          error: err.message,
        });
        emitError(socket, 'INVALID_STATE_VECTOR', 'Invalid state vector payload.');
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

      // Send the diff the client is missing plus the server state vector, so the
      // client can upload any local/offline state in its own sync step.
      socket.emit('yjs-initial-state', {
        docId,
        update: initialUpdate,
        stateVector: Y.encodeStateVector(ydoc),
      });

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
      logger.error('Error handling join-document', { error: err.message, userId: user.id });
      emitError(socket, 'JOIN_FAILED', 'Failed to join document.');
    }
  });

  // ── leave-document ─────────────────────────────────────────────────────────
  socket.on('leave-document', (docId) => {
    if (!isValidDocId(docId)) return;
    _leaveRoom(socket, io, docId, user).catch((err) => {
      logger.error('Error leaving document room', {
        error: err.message,
        userId: user.id,
        docId,
      });
    });
  });

  // ── yjs-update ─────────────────────────────────────────────────────────────
  socket.on('yjs-update', async (payload) => {
    try {
      const { docId, update } =
        payload && typeof payload === 'object' ? payload : {};
      const role = authorizeWrite(socket, docId, 'edit');
      if (!role) return;

      if (!checkUpdateRate(socket)) return;

      const normalized = normalizeBinary(update);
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

      // A REST revision restore replaces the canonical fragment. Wait for it
      // to finish so concurrent edits are applied to the restored state.
      const room = getRoom(docId);
      if (room?.restorePromise) await room.restorePromise;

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

      // Mark dirty and schedule debounced + maximum-wait persistence.
      markRoomDirty(docId, user.id);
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

      if (!checkSaveRate(socket)) return;

      const saved = await flushRoom(docId, user.id);
      if (!saved) {
        emitError(socket, 'SAVE_FAILED', 'Failed to save document.');
        return;
      }

      socket.emit('document-saved', { docId, savedAt: new Date().toISOString() });
    } catch (err) {
      logger.error('Error handling document-save', { error: err.message, userId: user.id });
      emitError(socket, 'SAVE_FAILED', 'Failed to save document.');
    }
  });

  // ── disconnect ─────────────────────────────────────────────────────────────
  socket.on('disconnect', async () => {
    const rooms = socket.data.rooms;
    if (rooms) {
      for (const docId of [...rooms]) {
        await _leaveRoom(socket, io, docId, user);
      }
    }
    logger.info('Socket disconnected', { socketId: socket.id, userId: user.id });
  });
}

/**
 * Remove a user from a room and broadcast updated presence. When the last user
 * leaves, flush pending state before destroying the room.
 *
 * @param {import('socket.io').Socket} socket
 * @param {import('socket.io').Server} io
 * @param {string} docId
 * @param {{ id: string }} user
 */
async function _leaveRoom(socket, io, docId, user) {
  socket.leave(docId);
  socket.data.documentRoles?.delete(docId);
  const remaining = removeUserFromRoom(docId, socket.id);
  if (socket.data.rooms) socket.data.rooms.delete(docId);

  const roomUsers = getRoomUsers(docId);
  io.to(docId).emit('presence-update', { docId, users: roomUsers });

  logger.info('User left document room', { userId: user.id, docId, socketId: socket.id });

  if (remaining === 0) {
    const saved = await flushRoom(docId, user.id);

    // A new user may have joined while the flush was in flight.
    if (saved && getRoomUserCount(docId) === 0) {
      deleteRoom(docId);
    } else if (!saved) {
      logger.error('Keeping empty room because final save failed', { docId });
    }
  }
}
