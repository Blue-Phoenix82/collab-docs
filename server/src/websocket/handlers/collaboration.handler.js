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
 * Auto-save: Debounced 2000ms after last yjs-update.
 */

import * as Y from 'yjs';
import prisma from '../../config/database.js';
import logger from '../../config/logger.js';
import {
  addUserToRoom,
  removeUserFromRoom,
  getRoomDoc,
  getRoomUsers,
} from '../rooms.js';

/** @type {Map<string, NodeJS.Timeout>} docId → debounce timer */
const saveTimers = new Map();

const SAVE_DEBOUNCE_MS = 2000;

/**
 * Debounced save of Y.Doc text content to the database.
 * @param {string} docId
 * @param {string} userId  - User who triggered the save
 */
function scheduleSave(docId, userId) {
  if (saveTimers.has(docId)) {
    clearTimeout(saveTimers.get(docId));
  }

  const timer = setTimeout(async () => {
    saveTimers.delete(docId);
    await persistDocument(docId, userId);
  }, SAVE_DEBOUNCE_MS);

  saveTimers.set(docId, timer);
}

/**
 * Persist the current Y.Doc content to the database.
 * Also creates a revision snapshot.
 * @param {string} docId
 * @param {string} userId
 */
async function persistDocument(docId, userId) {
  try {
    const ydoc = getRoomDoc(docId);

    // Extract plain text from the shared Y.Text type named 'content'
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
  } catch (err) {
    logger.error('Failed to auto-save document', { docId, error: err.message });
  }
}

/**
 * Check if a user has access to a document.
 * @param {string} docId
 * @param {string} userId
 * @returns {Promise<boolean>}
 */
async function hasDocumentAccess(docId, userId) {
  const document = await prisma.document.findUnique({
    where: { id: docId },
    select: {
      ownerId: true,
      members: {
        where: { userId },
        select: { id: true },
      },
    },
  });

  if (!document) return false;
  return document.ownerId === userId || document.members.length > 0;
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
      if (!docId || typeof docId !== 'string') {
        socket.emit('error', { message: 'Invalid document ID.' });
        return;
      }

      // Verify access in DB
      const hasAccess = await hasDocumentAccess(docId, user.id);
      if (!hasAccess) {
        socket.emit('error', { message: 'Access denied to this document.' });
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

      // Store current docId on socket for cleanup
      if (!socket.data.rooms) socket.data.rooms = new Set();
      socket.data.rooms.add(docId);

      // Send initial Y.Doc state to the joining client
      const ydoc = getRoomDoc(docId);
      const stateVector = Y.encodeStateAsUpdate(ydoc);
      socket.emit('yjs-initial-state', { docId, update: stateVector });

      // Broadcast updated presence to room
      const roomUsers = getRoomUsers(docId);
      io.to(docId).emit('presence-update', { docId, users: roomUsers });

      logger.info('User joined document room', { userId: user.id, docId, socketId: socket.id });
    } catch (err) {
      logger.error('Error handling join-document', { error: err.message, userId: user.id, docId });
      socket.emit('error', { message: 'Failed to join document.' });
    }
  });

  // ── leave-document ─────────────────────────────────────────────────────────
  socket.on('leave-document', (docId) => {
    if (!docId) return;
    _leaveRoom(socket, io, docId, user);
  });

  // ── yjs-update ─────────────────────────────────────────────────────────────
  socket.on('yjs-update', ({ docId, update }) => {
    try {
      if (!docId || !update) return;

      const ydoc = getRoomDoc(docId);

      // Apply the binary update to the server-side Y.Doc
      Y.applyUpdate(ydoc, new Uint8Array(update));

      // Relay update to all OTHER clients in the room
      socket.to(docId).emit('yjs-update', { docId, update });

      // Schedule debounced auto-save
      scheduleSave(docId, user.id);
    } catch (err) {
      logger.error('Error applying yjs-update', { error: err.message, docId, userId: user.id });
    }
  });

  // ── document-save ──────────────────────────────────────────────────────────
  socket.on('document-save', async ({ docId }) => {
    try {
      if (!docId) return;
      // Cancel any pending debounce and save immediately
      if (saveTimers.has(docId)) {
        clearTimeout(saveTimers.get(docId));
        saveTimers.delete(docId);
      }
      await persistDocument(docId, user.id);
      socket.emit('document-saved', { docId, savedAt: new Date().toISOString() });
    } catch (err) {
      logger.error('Error handling document-save', { error: err.message, docId, userId: user.id });
      socket.emit('error', { message: 'Failed to save document.' });
    }
  });

  // ── disconnect ─────────────────────────────────────────────────────────────
  socket.on('disconnect', () => {
    const rooms = socket.data.rooms;
    if (rooms) {
      for (const docId of rooms) {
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
  removeUserFromRoom(docId, socket.id);
  if (socket.data.rooms) socket.data.rooms.delete(docId);

  const roomUsers = getRoomUsers(docId);
  io.to(docId).emit('presence-update', { docId, users: roomUsers });

  logger.info('User left document room', { userId: user.id, docId, socketId: socket.id });
}
