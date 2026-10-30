/**
 * src/websocket/index.js
 * Socket.IO server setup.
 * Attaches JWT auth middleware, registers collaboration and presence handlers.
 */

import { Server } from 'socket.io';
import { verifyAccessToken } from '../utils/jwt.js';
import {
  registerCollaborationHandlers,
  MAX_YJS_UPDATE_BYTES,
} from './handlers/collaboration.handler.js';
import { registerPresenceHandlers } from './handlers/presence.handler.js';
import { collaborationEvents } from '../services/collaboration-persistence.service.js';
import logger from '../config/logger.js';
import config from '../config/env.js';

// Test-friendly tuning of Socket.IO keep-alive intervals (defaults preserve the
// production values). Short intervals let E2E tests exercise reconnect behaviour
// quickly.
const pingIntervalMs = Number(process.env.SOCKET_PING_INTERVAL_MS ?? 10000);
const pingTimeoutMs = Number(process.env.SOCKET_PING_TIMEOUT_MS ?? 30000);

// Socket.IO rejects frames above maxHttpBufferSize before any handler runs.
// Keep a little headroom above the application limit so updates just over
// MAX_YJS_UPDATE_BYTES still reach the handler and receive a structured
// UPDATE_TOO_LARGE error instead of a silent transport disconnect.
const SOCKET_PACKET_HEADROOM_BYTES = 64 * 1024;

/**
 * Initialize Socket.IO on the given HTTP server.
 * @param {import('http').Server} httpServer
 * @returns {import('socket.io').Server}
 */
export function initializeWebSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: config.clientOrigins,
      methods: ['GET', 'POST'],
      credentials: true,
    },
    transports: ['websocket', 'polling'],
    // Reject clearly oversized frames before they are buffered or parsed, while
    // leaving room for the handler to reject updates just above the app limit.
    maxHttpBufferSize: MAX_YJS_UPDATE_BYTES + SOCKET_PACKET_HEADROOM_BYTES,
    pingInterval:
      Number.isFinite(pingIntervalMs) && pingIntervalMs > 0 ? pingIntervalMs : 10000,
    pingTimeout:
      Number.isFinite(pingTimeoutMs) && pingTimeoutMs > 0 ? pingTimeoutMs : 30000,
  });

  // ── Authentication Middleware ─────────────────────────────────────────────
  io.use((socket, next) => {
    try {
      // Accept the token only from the Socket.IO auth object. Query-string
      // tokens leak into proxy logs, browser history, and referrer headers.
      const token = socket.handshake.auth?.token;

      if (!token) {
        return next(new Error('Authentication required. Provide a token in handshake.auth.token'));
      }

      const decoded = verifyAccessToken(token);

      // Attach user to socket — only safe fields
      socket.data.user = {
        id: decoded.id,
        email: decoded.email,
        name: decoded.name,
      };

      logger.info('Socket authenticated', {
        socketId: socket.id,
        userId: decoded.id,
      });

      next();
    } catch (err) {
      logger.warn('Socket authentication failed', {
        socketId: socket.id,
        error: err.message,
      });

      if (err.name === 'TokenExpiredError') {
        return next(new Error('Access token has expired.'));
      }
      return next(new Error('Invalid access token.'));
    }
  });

  // Broadcast persistence confirmations to everyone viewing the document.
  collaborationEvents.on('document-saved', ({ docId, savedAt }) => {
    io.to(docId).emit('document-saved', { docId, savedAt });
  });

  // Broadcast a server-originated revision restore to every connected client.
  collaborationEvents.on(
    'document-restored',
    ({ docId, update, sourceRevision, savedAt }) => {
      io.to(docId).emit('document-restored', {
        docId,
        update,
        sourceRevision,
        savedAt,
      });
    },
  );

  // ── Connection Handler ────────────────────────────────────────────────────
  io.on('connection', (socket) => {
    logger.info('Socket connected', {
      socketId: socket.id,
      userId: socket.data.user.id,
    });

    // Register feature handlers
    registerCollaborationHandlers(socket, io);
    registerPresenceHandlers(socket, io);
  });

  logger.info('Socket.IO server initialized');
  return io;
}

export default initializeWebSocket;
