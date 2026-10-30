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
import { buildRevisionData } from './revision-snapshot.service.js';
import { sanitizeRevisionContent } from '../utils/sanitizeContent.js';

/**
 * Emits `document-saved` after a successful flush. The WebSocket layer listens
 * and broadcasts it to the document room so clients can leave the saving state.
 */
export const collaborationEvents = new EventEmitter();

export const SAVE_DEBOUNCE_MS = 2000;
export const SAVE_MAX_WAIT_MS = 10000;

// Revision snapshots are throttled per room. Configurable for the E2E server
// (see e2e/support/start-api.mjs) so tests can exercise snapshot behaviour without
// waiting out the production 30-second minimum.
const parsedRevisionIntervalMs = Number(process.env.REVISION_MIN_INTERVAL_MS);
export const REVISION_MIN_INTERVAL_MS =
  Number.isFinite(parsedRevisionIntervalMs) && parsedRevisionIntervalMs >= 0
    ? parsedRevisionIntervalMs
    : 30000;
export const CONTENT_FORMAT = 'yjs-xml-fragment';
/** Yjs transaction origin for server-originated revision restores. */
export const RESTORE_ORIGIN = 'revision-restore';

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
 * Clone a Yjs XML node into a new, unattached node so it can be inserted into
 * another Y.Doc. Yjs types cannot be shared between documents.
 * @param {Y.XmlElement | Y.XmlText} node
 * @returns {Y.XmlElement | Y.XmlText | null}
 */
function cloneXmlNode(node) {
  if (node instanceof Y.XmlText) {
    const clone = new Y.XmlText();
    let index = 0;

    for (const operation of node.toDelta()) {
      if (typeof operation.insert === 'string') {
        clone.insert(index, operation.insert, operation.attributes);
        index += operation.insert.length;
      } else {
        clone.insertEmbed(index, operation.insert, operation.attributes);
        index += 1;
      }
    }

    return clone;
  }

  if (node instanceof Y.XmlElement) {
    const clone = new Y.XmlElement(node.nodeName);

    for (const [key, value] of Object.entries(node.getAttributes())) {
      clone.setAttribute(key, value);
    }

    const children = node.toArray().map(cloneXmlNode).filter(Boolean);
    if (children.length > 0) clone.insert(0, children);
    return clone;
  }

  return null;
}

/**
 * Build fresh XML nodes from a stored Yjs snapshot.
 * @param {Uint8Array | Buffer} yjsState
 * @returns {Array<Y.XmlElement | Y.XmlText>}
 */
function nodesFromYjsState(yjsState) {
  const snapshotDoc = new Y.Doc();

  try {
    Y.applyUpdate(snapshotDoc, new Uint8Array(yjsState), 'revision');
    return snapshotDoc
      .getXmlFragment('content')
      .toArray()
      .map(cloneXmlNode)
      .filter(Boolean);
  } finally {
    snapshotDoc.destroy();
  }
}

/**
 * Build paragraph nodes from sanitized plain text. Used for legacy revisions
 * that predate canonical Yjs snapshots.
 * @param {string} content
 * @returns {Y.XmlElement[]}
 */
function nodesFromPlainText(content) {
  if (content.length === 0) return [];

  return content.split('\n').map((line) => {
    const paragraph = new Y.XmlElement('paragraph');

    if (line.length > 0) {
      const text = new Y.XmlText();
      text.insert(0, line);
      paragraph.insert(0, [text]);
    }

    return paragraph;
  });
}

/**
 * Replace the live document content with a revision snapshot inside a Yjs
 * transaction. The caller is responsible for persistence and broadcasting the
 * resulting update to connected clients.
 *
 * @param {Y.Doc} ydoc
 * @param {{ content?: string | null, yjsState?: Uint8Array | Buffer | null }} revision
 * @returns {string} the resulting plain-text snapshot
 */
export function applyRevisionToDoc(ydoc, revision) {
  let nodes;

  if (revision.yjsState && revision.yjsState.length > 0) {
    try {
      nodes = nodesFromYjsState(revision.yjsState);
    } catch (err) {
      logger.warn('Failed to decode revision Yjs state; falling back to text', {
        error: err.message,
      });
    }
  }

  if (!nodes) {
    nodes = nodesFromPlainText(sanitizeRevisionContent(revision.content ?? ''));
  }

  const fragment = ydoc.getXmlFragment('content');
  ydoc.transact(() => {
    if (fragment.length > 0) fragment.delete(0, fragment.length);
    if (nodes.length > 0) fragment.insert(0, nodes);
  }, RESTORE_ORIGIN);

  return extractPlainText(ydoc);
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
    room.lastRevisionContent = sanitizeRevisionContent(extractPlainText(room.ydoc));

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
    // A restore owns the room while it replaces the canonical fragment.
    if (room.restorePromise) await room.restorePromise;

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
    // The canonical Yjs state preserves the exact editor text. The derived
    // snapshot is sanitized before storage so no plain-text field can carry
    // executable markup into a future HTML renderer.
    const content = sanitizeRevisionContent(extractPlainText(room.ydoc));
    const revisionContent = content;
    // Attribute automatic snapshots to the last editor, not necessarily the
    // user who happened to trigger the save.
    const authorId = room.lastEditorId ?? userId;
    const now = Date.now();
    const createRevision =
      Boolean(authorId) &&
      now - room.lastRevisionAt >= REVISION_MIN_INTERVAL_MS &&
      revisionContent !== room.lastRevisionContent;

    await prisma.$transaction(async (tx) => {
      const document = await tx.document.update({
        where: { id: docId },
        data: {
          yjsState: Buffer.from(state),
          content,
          contentFormat: CONTENT_FORMAT,
          ...(createRevision ? { revisionVersion: { increment: 1 } } : {}),
        },
        select: { revisionVersion: true, title: true },
      });

      if (createRevision) {
        await tx.documentRevision.create({
          data: buildRevisionData({
            documentId: docId,
            version: document.revisionVersion,
            title: document.title,
            content: revisionContent,
            yjsState: state,
            authorId,
          }),
        });
      }
    });

    if (room.updateVersion === version) room.dirty = false;
    if (createRevision) {
      room.lastRevisionAt = now;
      room.lastRevisionContent = revisionContent;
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
