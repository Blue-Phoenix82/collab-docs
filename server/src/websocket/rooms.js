/**
 * src/websocket/rooms.js
 * Y.Doc room management for real-time collaboration.
 * Maintains a Map of docId → { ydoc, users: Map<socketId, userInfo> }
 */

import * as Y from 'yjs';
import logger from '../config/logger.js';

/**
 * @typedef {{ id: string, name: string, email: string, color: string }} UserInfo
 * @typedef {{
 *   ydoc: Y.Doc,
 *   users: Map<string, UserInfo>,
 *   loaded: boolean,
 *   loadPromise: Promise<Y.Doc> | null,
 *   dirty: boolean,
 *   updateVersion: number,
 *   debounceTimer: NodeJS.Timeout | null,
 *   maxWaitTimer: NodeJS.Timeout | null,
 *   flushPromise: Promise<boolean> | null,
 *   restorePromise: Promise<void> | null,
 *   lastEditorId: string | null,
 *   lastRevisionAt: number,
 *   lastRevisionContent: string | null,
 * }} Room
 */

/** @type {Map<string, Room>} */
const rooms = new Map();

// Predefined colors for user presence indicators
const PRESENCE_COLORS = [
  '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEAA7',
  '#DDA0DD', '#98D8C8', '#F7DC6F', '#BB8FCE', '#85C1E9',
];

let colorIndex = 0;

function nextColor() {
  const color = PRESENCE_COLORS[colorIndex % PRESENCE_COLORS.length];
  colorIndex++;
  return color;
}

/**
 * Get or create a room for a given document ID.
 * @param {string} docId
 * @returns {Room}
 */
export function getOrCreateRoom(docId) {
  if (!rooms.has(docId)) {
    const ydoc = new Y.Doc();
    rooms.set(docId, {
      ydoc,
      users: new Map(),
      loaded: false,
      loadPromise: null,
      dirty: false,
      updateVersion: 0,
      debounceTimer: null,
      maxWaitTimer: null,
      flushPromise: null,
      restorePromise: null,
      lastEditorId: null,
      lastRevisionAt: 0,
      lastRevisionContent: null,
    });
    logger.info('Room created', { docId });
  }
  return rooms.get(docId);
}

/**
 * Get an existing room without creating one.
 * @param {string} docId
 * @returns {Room | undefined}
 */
export function getRoom(docId) {
  return rooms.get(docId);
}

/**
 * List all active room IDs.
 * @returns {string[]}
 */
export function getRoomIds() {
  return [...rooms.keys()];
}

/**
 * Add a user to a room.
 * @param {string} docId
 * @param {string} socketId
 * @param {{ id: string, name: string, email: string }} userInfo
 * @returns {UserInfo} User info with assigned color
 */
export function addUserToRoom(docId, socketId, userInfo) {
  const room = getOrCreateRoom(docId);
  const userWithColor = { ...userInfo, color: nextColor() };
  room.users.set(socketId, userWithColor);
  logger.info('User joined room', { docId, socketId, userId: userInfo.id });
  return userWithColor;
}

/**
 * Remove a user from a room. Returns the number of remaining users.
 * The caller is responsible for flushing and deleting an empty room; deleting
 * it here would discard a pending save before it can be persisted.
 * @param {string} docId
 * @param {string} socketId
 * @returns {number} remaining user count
 */
export function removeUserFromRoom(docId, socketId) {
  const room = rooms.get(docId);
  if (!room) return 0;

  room.users.delete(socketId);

  if (room.users.size > 0) {
    logger.info('User left room', { docId, socketId, remaining: room.users.size });
  }

  return room.users.size;
}

/**
 * Destroy a room and its Y.Doc.
 * @param {string} docId
 */
export function deleteRoom(docId) {
  const room = rooms.get(docId);
  if (room) {
    if (room.debounceTimer) clearTimeout(room.debounceTimer);
    if (room.maxWaitTimer) clearTimeout(room.maxWaitTimer);
    room.ydoc.destroy();
    rooms.delete(docId);
    logger.info('Room deleted', { docId });
  }
}

/**
 * Get the number of connected users in a room.
 * @param {string} docId
 * @returns {number}
 */
export function getRoomUserCount(docId) {
  return rooms.get(docId)?.users.size ?? 0;
}

/**
 * Get all user info objects in a room.
 * @param {string} docId
 * @returns {UserInfo[]}
 */
export function getRoomUsers(docId) {
  const room = rooms.get(docId);
  if (!room) return [];
  return Array.from(room.users.values());
}

/**
 * Get the Y.Doc for a room (creates room if not exists).
 * @param {string} docId
 * @returns {Y.Doc}
 */
export function getRoomDoc(docId) {
  return getOrCreateRoom(docId).ydoc;
}

/**
 * Get the Y.Doc for an existing room without creating one.
 * Used by write paths so an unauthorized or stale event can never instantiate
 * a room as a side effect.
 * @param {string} docId
 * @returns {Y.Doc | null}
 */
export function getRoomDocIfExists(docId) {
  return rooms.get(docId)?.ydoc ?? null;
}

/**
 * Get total number of active rooms.
 * @returns {number}
 */
export function getRoomCount() {
  return rooms.size;
}
