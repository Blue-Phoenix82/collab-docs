/**
 * src/services/collaboration-persistence.service.js
 * Canonical Yjs room loading and persistence.
 *
 * The Y.Doc is the source of truth. `Document.yjsState` stores the full Yjs
 * update, while `Document.content` is a derived plain-text snapshot for search,
 * revisions, and non-collaborative reads.
 */

import { EventEmitter } from 'node:events';
import * as Y from 'yjs';
import prisma from '../config/database.js';
import logger from '../config/logger.js';
import { getOrCreateRoom, getRoom, getRoomIds } from '../websocket/rooms.js';

/**
 * Emits `document-saved` after a successful flush. The WebSocket layer listens
 * and broadcasts it to the document room so clients can leave the saving state.
 */
export const collaborationEvents = new EventEmitter();

export const SAVE_DEBOUNCE_MS = 2000;
export const SAVE_MAX_WAIT_MS = 10000;
export const REVISION_MIN_INTERVAL_MS = 30000;
export const CONTENT_FORMAT = 'yjs-xml-fragment';

/**
 * Extract readable text from a Y.XmlFragment used by TipTap.
 * Paragraphs are separated by newlines; inline text is concatenated.
 * @param {Y.XmlFragment} fragment
 * @returns {string}
 */
function xmlNodeText(node) {
  if (node instanceof Y.XmlText) return node.toString();

  if (node instanceof Y.XmlElement) {
    const inner = node.toArray().map(xmlNodeText).join('');
    return node.nodeName === 'paragraph' ? `${inner}\n` : inner;
  }

  return '';
}

/**
 * Derive the plain-text snapshot stored in Document.content.
 * @param {Y.Doc} ydoc
 * @returns {string}
 */
export function extractPlainText(ydoc) {
  const fragment = ydoc.getXmlFragment('content');
  return fragment
    .toArray()
    .map(xmlNodeText)
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Seed a Y.XmlFragment from legacy plain-text content.
 * @param {Y.Doc} ydoc
 * @param {string | null | undefined} content
 * @returns {boolean} true when content was seeded
 */
export function seedLegacyContent(ydoc, content) {
  if (typeof content !== 'string' || content.length === 0) return false;

  const fragment = ydoc.getXmlFragment('content');
  if (fragment.toArray().length > 0) return false;

  const paragraphs = content.split(/\r?\n/);
  paragraphs.forEach((line) => {
    const paragraph = new Y.XmlElement('paragraph');
    if (line.length > 0) {
      const text = new Y.XmlText();
      text.insert(0, line);
      paragraph.insert(0, [text]);
    }
    fragment.insert(fragment.toArray().length, [paragraph]);
  });

  return true;
}

/**
 * Schedule a debounced save, plus a maximum wait so a continuously edited
 * document is still persisted.
 * @param {string} docId
 */
function scheduleRoomSave(docId) {
  const room = getRoom(docId);
  if (!room) return;

  if (room.debounceTimer) clearTimeout(room.debounceTimer);
  room.debounceTimer = setTimeout(() => {
    void flushRoom(docId);
  }, SAVE_DEBOUNCE_MS);

  if (!room.maxWaitTimer) {
    room.maxWaitTimer = setTimeout(() => {
      void flushRoom(docId);
    }, SAVE_MAX_WAIT_MS);
  }
}

/**
 * Mark a room dirty and schedule persistence.
 * @param {string} docId
 * @param {string | null} [userId]
 */
export function markRoomDirty(docId, userId = null) {
  const room = getRoom(docId);
  if (!room) return;

  room.dirty = true;
  room.updateVersion += 1;
  if (userId) room.lastEditorId = userId;
  scheduleRoomSave(docId);
}

/**
 * Load a room's Y.Doc from `yjsState`, or seed it from legacy `content`.
 * Safe to call concurrently: all callers share one load promise.
 * @param {string} docId
 * @returns {Promise<Y.Doc>}
 */
export async function ensureRoomLoaded(docId) {
  const room = getOrCreateRoom(docId);
  if (room.loaded) return room.ydoc;
  if (room.loadPromise) return room.loadPromise;

  room.loadPromise = (async () => {
    const document = await prisma.document.findUnique({
      where: { id: docId },
      select: { id: true, content: true, yjsState: true },
    });

    if (!document) throw new Error('Document not found.');

    let loadedFromState = false;

    if (document.yjsState && document.yjsState.length > 0) {
      try {
        Y.applyUpdate(room.ydoc, new Uint8Array(document.yjsState), 'database');
        loadedFromState = true;
      } catch (err) {
        logger.error('Failed to load persisted Yjs state; falling back to content', {
          docId,
          error: err.message,
        });
      }
    }

    if (!loadedFromState) {
      const seeded = seedLegacyContent(room.ydoc, document.content);
      if (seeded) room.dirty = true;
    }

    room.loaded = true;
    // Avoid creating a duplicate revision immediately after every restart.
    room.lastRevisionAt = Date.now();
    room.lastRevisionContent = extractPlainText(room.ydoc);

    if (room.dirty) scheduleRoomSave(docId);

    logger.info('Room state loaded', {
      docId,
      fromState: loadedFromState,
      contentLength: document.content?.length ?? 0,
    });

    return room.ydoc;
  })()
    .catch((err) => {
      room.loadPromise = null;
      throw err;
    })
    .finally(() => {
      room.loadPromise = null;
    });

  return room.loadPromise;
}

/**
 * Persist a room immediately. Concurrent callers share one in-flight flush.
 * @param {string} docId
 * @param {string | null} [userId]
 * @returns {Promise<boolean>} true when the save succeeded or nothing was dirty
 */
export function flushRoom(docId, userId = null) {
  const room = getRoom(docId);
  if (!room) return Promise.resolve(false);
  if (room.flushPromise) return room.flushPromise;

  room.flushPromise = (async () => {
    if (room.debounceTimer) {
      clearTimeout(room.debounceTimer);
      room.debounceTimer = null;
    }
    if (room.maxWaitTimer) {
      clearTimeout(room.maxWaitTimer);
      room.maxWaitTimer = null;
    }

    if (!room.loaded || !room.dirty) return true;

    const version = room.updateVersion;
    const state = Y.encodeStateAsUpdate(room.ydoc);
    const content = extractPlainText(room.ydoc);
    const authorId = userId ?? room.lastEditorId;
    const now = Date.now();
    const createRevision =
      Boolean(authorId) &&
      now - room.lastRevisionAt >= REVISION_MIN_INTERVAL_MS &&
      content !== room.lastRevisionContent;

    const operations = [
      prisma.document.update({
        where: { id: docId },
        data: {
          yjsState: Buffer.from(state),
          content,
          contentFormat: CONTENT_FORMAT,
        },
      }),
    ];

    if (createRevision) {
      operations.push(
        prisma.documentRevision.create({
          data: { documentId: docId, content, createdBy: authorId },
        }),
      );
    }

    await prisma.$transaction(operations);

    if (room.updateVersion === version) room.dirty = false;
    if (createRevision) {
      room.lastRevisionAt = now;
      room.lastRevisionContent = content;
    }
    if (room.dirty) scheduleRoomSave(docId);

    logger.info('Document persisted', {
      docId,
      contentLength: content.length,
      revision: createRevision,
    });

    collaborationEvents.emit('document-saved', {
      docId,
      savedAt: new Date().toISOString(),
    });

    return true;
  })()
    .catch((err) => {
      logger.error('Failed to persist document', { docId, error: err.message });
      if (getRoom(docId)?.dirty) scheduleRoomSave(docId);
      return false;
    })
    .finally(() => {
      const current = getRoom(docId);
      if (current) current.flushPromise = null;
    });

  return room.flushPromise;
}

/**
 * Flush every active room, used during graceful shutdown.
 * @returns {Promise<boolean>}
 */
export async function flushAllRooms() {
  const results = await Promise.all(getRoomIds().map((docId) => flushRoom(docId)));
  return results.every(Boolean);
}
