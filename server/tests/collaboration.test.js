/**
 * tests/collaboration.test.js
 * WebSocket/Socket.IO collaboration and write-authorization tests.
 */

import * as Y from 'yjs';
import { io as ioc } from 'socket.io-client';
import { httpServer } from '../src/app.js';
import { getRoom, getRoomCount } from '../src/websocket/rooms.js';
import {
  MAX_YJS_UPDATE_BYTES,
  YJS_UPDATE_RATE_MAX,
  SAVE_RATE_MAX,
} from '../src/websocket/handlers/collaboration.handler.js';
import { CURSOR_RATE_MAX } from '../src/websocket/handlers/presence.handler.js';
import {
  createTestUser,
  createTestDocument,
  addDocumentMember,
  prisma,
} from './setup.js';

let serverAddress;

beforeAll((done) => {
  // The httpServer is already initialized with Socket.IO in app.js.
  // Start it on a random port for testing.
  httpServer.listen(0, () => {
    const port = httpServer.address().port;
    serverAddress = `http://localhost:${port}`;
    done();
  });
});

afterAll((done) => {
  httpServer.close(done);
});

/**
 * Helper: create a Socket.IO client connecting with a given token.
 * @param {string} token
 * @returns {import('socket.io-client').Socket}
 */
function createClient(token) {
  return ioc(serverAddress, {
    auth: { token },
    transports: ['websocket'],
    autoConnect: true,
    reconnection: false,
  });
}

/**
 * Connect and resolve once the socket is ready.
 * @param {string} token
 * @returns {Promise<import('socket.io-client').Socket>}
 */
function connectClient(token) {
  return new Promise((resolve, reject) => {
    const client = createClient(token);
    const timer = setTimeout(() => {
      client.disconnect();
      reject(new Error('Socket connection timed out.'));
    }, 5000);

    function cleanup() {
      clearTimeout(timer);
      client.off('connect', onConnect);
      client.off('connect_error', onError);
    }

    function onConnect() {
      cleanup();
      resolve(client);
    }

    function onError(err) {
      cleanup();
      client.disconnect();
      reject(err);
    }

    client.once('connect', onConnect);
    client.once('connect_error', onError);
  });
}

/**
 * Join a document room and return the initial-state payload.
 * @param {import('socket.io-client').Socket} client
 * @param {string} docId
 * @param {Uint8Array} [stateVector]
 * @returns {Promise<{ docId: string, update: ArrayBuffer | Uint8Array, stateVector?: ArrayBuffer | Uint8Array }>}
 */
function joinDocumentPayload(client, docId, stateVector) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('join-document timed out.'));
    }, 5000);

    function cleanup() {
      clearTimeout(timer);
      client.off('yjs-initial-state', onInitialState);
      client.off('error', onError);
    }

    function onInitialState(payload) {
      cleanup();
      resolve(payload);
    }

    function onError({ message }) {
      cleanup();
      reject(new Error(message));
    }

    client.once('yjs-initial-state', onInitialState);
    client.once('error', onError);
    client.emit(
      'join-document',
      stateVector ? { docId, stateVector } : docId,
    );
  });
}

/**
 * Join a document room and wait for the initial state.
 * @param {import('socket.io-client').Socket} client
 * @param {string} docId
 * @returns {Promise<string>}
 */
async function joinDocument(client, docId) {
  const payload = await joinDocumentPayload(client, docId);
  return payload.docId;
}

/**
 * Poll until `check` returns a truthy value.
 * @param {() => Promise<any> | any} check
 * @param {{ timeoutMs?: number, intervalMs?: number }} [options]
 * @returns {Promise<any>}
 */
async function waitFor(check, { timeoutMs = 5000, intervalMs = 100 } = {}) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const result = await check();
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  throw new Error('Timed out waiting for condition.');
}

/**
 * Wait for one event, rejecting on timeout.
 * @param {import('socket.io-client').Socket} client
 * @param {string} event
 * @param {number} [timeoutMs]
 * @returns {Promise<any>}
 */
function waitForEvent(client, event, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      client.off(event, onEvent);
      reject(new Error(`Timed out waiting for "${event}".`));
    }, timeoutMs);

    function onEvent(payload) {
      clearTimeout(timer);
      client.off(event, onEvent);
      resolve(payload);
    }

    client.once(event, onEvent);
  });
}

/**
 * Assert that an event does not arrive within a short window.
 * @param {import('socket.io-client').Socket} client
 * @param {string} event
 * @param {number} [timeoutMs]
 * @returns {Promise<void>}
 */
function expectNoEvent(client, event, timeoutMs = 400) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      client.off(event, onEvent);
      resolve();
    }, timeoutMs);

    function onEvent(payload) {
      clearTimeout(timer);
      client.off(event, onEvent);
      reject(new Error(`Unexpected "${event}" event: ${JSON.stringify(payload)}`));
    }

    client.once(event, onEvent);
  });
}

/**
 * Build a valid Yjs update for the TipTap Y.XmlFragment('content') type.
 * @param {string} text
 * @returns {Uint8Array}
 */
function makeUpdate(text = 'hello') {
  const doc = new Y.Doc();
  const fragment = doc.getXmlFragment('content');
  const paragraph = new Y.XmlElement('paragraph');
  const ytext = new Y.XmlText();
  ytext.insert(0, text);
  paragraph.insert(0, [ytext]);
  fragment.insert(0, [paragraph]);
  const update = Y.encodeStateAsUpdate(doc);
  doc.destroy();
  return update;
}

/**
 * Read the serialized XmlFragment from a Y.Doc for assertions.
 * @param {Y.Doc} doc
 * @returns {string}
 */
function fragmentJson(doc) {
  return doc.getXmlFragment('content').toJSON();
}

/**
 * Append a paragraph to a Y.Doc's XmlFragment.
 * @param {Y.Doc} doc
 * @param {string} text
 */
function appendParagraph(doc, text) {
  const fragment = doc.getXmlFragment('content');
  const paragraph = new Y.XmlElement('paragraph');
  const ytext = new Y.XmlText();
  ytext.insert(0, text);
  paragraph.insert(0, [ytext]);
  fragment.insert(fragment.toArray().length, [paragraph]);
}

describe('WebSocket Authentication', () => {
  it('connects successfully with a valid JWT', (done) => {
    createTestUser().then(({ token }) => {
      const client = createClient(token);
      client.on('connect', () => {
        expect(client.connected).toBe(true);
        client.disconnect();
        done();
      });
      client.on('connect_error', (err) => {
        client.disconnect();
        done(new Error(`Should not fail: ${err.message}`));
      });
    });
  });

  it('rejects connection without a token', (done) => {
    const client = ioc(serverAddress, {
      auth: {},
      transports: ['websocket'],
      reconnection: false,
    });

    client.on('connect_error', (err) => {
      expect(err.message).toMatch(/Authentication required/i);
      client.disconnect();
      done();
    });

    client.on('connect', () => {
      client.disconnect();
      done(new Error('Should have rejected unauthenticated connection'));
    });
  });

  it('rejects connection with an invalid token', (done) => {
    const client = ioc(serverAddress, {
      auth: { token: 'invalid.jwt.token' },
      transports: ['websocket'],
      reconnection: false,
    });

    client.on('connect_error', (err) => {
      expect(err.message).toMatch(/invalid/i);
      client.disconnect();
      done();
    });

    client.on('connect', () => {
      client.disconnect();
      done(new Error('Should have rejected invalid token'));
    });
  });

  it('rejects a token supplied only in the query string', (done) => {
    createTestUser().then(({ token }) => {
      const client = ioc(serverAddress, {
        query: { token },
        transports: ['websocket'],
        reconnection: false,
      });

      client.on('connect_error', (err) => {
        expect(err.message).toMatch(/Authentication required/i);
        client.disconnect();
        done();
      });

      client.on('connect', () => {
        client.disconnect();
        done(new Error('Should not accept a query-string token'));
      });
    });
  });
});

describe('WebSocket Room Joining', () => {
  it('successfully joins a document room with valid access', (done) => {
    createTestUser().then(async ({ user, token }) => {
      const doc = await createTestDocument(user.id, { title: 'WS Doc' });
      const client = createClient(token);

      client.on('connect', () => {
        client.emit('join-document', doc.id);
      });

      client.on('yjs-initial-state', ({ docId }) => {
        expect(docId).toBe(doc.id);
        client.disconnect();
        done();
      });

      client.on('error', (err) => {
        client.disconnect();
        done(new Error(`Unexpected error: ${err.message}`));
      });
    });
  });

  it('rejects joining a document the user has no access to', (done) => {
    createTestUser({ email: 'ws-owner@test.com' })
      .then(async ({ user: owner }) => {
        const doc = await createTestDocument(owner.id);
        const { token: otherToken } = await createTestUser({ email: 'ws-other@test.com' });

        const client = createClient(otherToken);

        client.on('connect', () => {
          client.emit('join-document', doc.id);
        });

        client.on('error', ({ message }) => {
          expect(message).toMatch(/access denied/i);
          client.disconnect();
          done();
        });

        client.on('yjs-initial-state', () => {
          client.disconnect();
          done(new Error('Should not have received initial state'));
        });
      });
  });

  it('member with VIEWER role can join document room', (done) => {
    createTestUser({ email: 'ws-owner2@test.com' })
      .then(async ({ user: owner }) => {
        const { user: viewer, token: viewerToken } = await createTestUser({ email: 'ws-viewer@test.com' });
        const doc = await createTestDocument(owner.id);
        await addDocumentMember(doc.id, viewer.id, 'VIEWER');

        const client = createClient(viewerToken);

        client.on('connect', () => {
          client.emit('join-document', doc.id);
        });

        client.on('yjs-initial-state', ({ docId }) => {
          expect(docId).toBe(doc.id);
          client.disconnect();
          done();
        });

        client.on('error', (err) => {
          client.disconnect();
          done(new Error(`Unexpected error: ${err.message}`));
        });
      });
  });
});

describe('WebSocket write authorization', () => {
  it('rejects yjs-update from a VIEWER and does not persist it', async () => {
    const { user: owner, token: ownerToken } = await createTestUser({
      email: 'ws-write-owner-viewer@test.com',
    });
    const { user: viewer, token: viewerToken } = await createTestUser({
      email: 'ws-write-viewer@test.com',
    });
    const doc = await createTestDocument(owner.id, { content: 'original content' });
    await addDocumentMember(doc.id, viewer.id, 'VIEWER');

    const ownerClient = await connectClient(ownerToken);
    const viewerClient = await connectClient(viewerToken);

    try {
      await joinDocument(ownerClient, doc.id);
      await joinDocument(viewerClient, doc.id);

      const errorPromise = waitForEvent(viewerClient, 'error');
      const noRelayPromise = expectNoEvent(ownerClient, 'yjs-update', 500);

      viewerClient.emit('yjs-update', {
        docId: doc.id,
        update: makeUpdate('viewer edit'),
      });

      const { message } = await errorPromise;
      expect(message).toMatch(/permission/i);
      await noRelayPromise;

      const stored = await prisma.document.findUnique({
        where: { id: doc.id },
        select: { content: true },
      });
      expect(stored.content).toBe('original content');
    } finally {
      viewerClient.disconnect();
      ownerClient.disconnect();
    }
  }, 10000);

  it('rejects document-save from a VIEWER', async () => {
    const { user: owner, token: ownerToken } = await createTestUser({
      email: 'ws-save-owner-viewer@test.com',
    });
    const { user: viewer, token: viewerToken } = await createTestUser({
      email: 'ws-save-viewer@test.com',
    });
    const doc = await createTestDocument(owner.id);
    await addDocumentMember(doc.id, viewer.id, 'VIEWER');

    const ownerClient = await connectClient(ownerToken);
    const viewerClient = await connectClient(viewerToken);

    try {
      await joinDocument(ownerClient, doc.id);
      await joinDocument(viewerClient, doc.id);

      const errorPromise = waitForEvent(viewerClient, 'error');
      viewerClient.emit('document-save', { docId: doc.id });

      const { message } = await errorPromise;
      expect(message).toMatch(/permission/i);
    } finally {
      viewerClient.disconnect();
      ownerClient.disconnect();
    }
  }, 10000);

  it('rejects writes from an unjoined EDITOR without creating a room', async () => {
    const { user: owner } = await createTestUser({
      email: 'ws-unjoined-owner@test.com',
    });
    const { user: editor, token: editorToken } = await createTestUser({
      email: 'ws-unjoined-editor@test.com',
    });
    const doc = await createTestDocument(owner.id);
    await addDocumentMember(doc.id, editor.id, 'EDITOR');

    const editorClient = await connectClient(editorToken);
    const roomsBefore = getRoomCount();

    try {
      const updateErrorPromise = waitForEvent(editorClient, 'error');
      editorClient.emit('yjs-update', {
        docId: doc.id,
        update: makeUpdate('unjoined edit'),
      });
      expect((await updateErrorPromise).message).toMatch(/join/i);

      const saveErrorPromise = waitForEvent(editorClient, 'error');
      editorClient.emit('document-save', { docId: doc.id });
      expect((await saveErrorPromise).message).toMatch(/join/i);

      expect(getRoomCount()).toBe(roomsBefore);
    } finally {
      editorClient.disconnect();
    }
  }, 10000);

  it('rejects writes from a non-member', async () => {
    const { user: owner } = await createTestUser({
      email: 'ws-nonmember-owner@test.com',
    });
    const { token: otherToken } = await createTestUser({
      email: 'ws-nonmember-other@test.com',
    });
    const doc = await createTestDocument(owner.id);

    const otherClient = await connectClient(otherToken);
    const roomsBefore = getRoomCount();

    try {
      const joinErrorPromise = waitForEvent(otherClient, 'error');
      otherClient.emit('join-document', doc.id);
      expect((await joinErrorPromise).message).toMatch(/access denied/i);

      const writeErrorPromise = waitForEvent(otherClient, 'error');
      otherClient.emit('yjs-update', {
        docId: doc.id,
        update: makeUpdate('non-member edit'),
      });
      expect((await writeErrorPromise).message).toMatch(/join/i);

      expect(getRoomCount()).toBe(roomsBefore);
    } finally {
      otherClient.disconnect();
    }
  }, 10000);

  it('accepts yjs-update and document-save from an EDITOR', async () => {
    const { user: owner, token: ownerToken } = await createTestUser({
      email: 'ws-editor-owner@test.com',
    });
    const { user: editor, token: editorToken } = await createTestUser({
      email: 'ws-editor-writer@test.com',
    });
    const doc = await createTestDocument(owner.id);
    await addDocumentMember(doc.id, editor.id, 'EDITOR');

    const ownerClient = await connectClient(ownerToken);
    const editorClient = await connectClient(editorToken);

    try {
      await joinDocument(ownerClient, doc.id);
      await joinDocument(editorClient, doc.id);

      const relayPromise = waitForEvent(ownerClient, 'yjs-update');
      const noErrorPromise = expectNoEvent(editorClient, 'error', 500);
      editorClient.emit('yjs-update', {
        docId: doc.id,
        update: Array.from(makeUpdate('editor edit')),
      });

      const relayed = await relayPromise;
      expect(relayed.docId).toBe(doc.id);
      await noErrorPromise;

      const savedPromise = waitForEvent(editorClient, 'document-saved');
      editorClient.emit('document-save', { docId: doc.id });
      const saved = await savedPromise;
      expect(saved.docId).toBe(doc.id);
    } finally {
      editorClient.disconnect();
      ownerClient.disconnect();
    }
  }, 10000);

  it('accepts yjs-update and document-save from the OWNER', async () => {
    const { user: owner, token: ownerToken } = await createTestUser({
      email: 'ws-owner-writer@test.com',
    });
    const { user: editor, token: editorToken } = await createTestUser({
      email: 'ws-owner-editor@test.com',
    });
    const doc = await createTestDocument(owner.id);
    await addDocumentMember(doc.id, editor.id, 'EDITOR');

    const ownerClient = await connectClient(ownerToken);
    const editorClient = await connectClient(editorToken);

    try {
      await joinDocument(ownerClient, doc.id);
      await joinDocument(editorClient, doc.id);

      const relayPromise = waitForEvent(editorClient, 'yjs-update');
      const noErrorPromise = expectNoEvent(ownerClient, 'error', 500);
      ownerClient.emit('yjs-update', {
        docId: doc.id,
        update: makeUpdate('owner edit'),
      });

      const relayed = await relayPromise;
      expect(relayed.docId).toBe(doc.id);
      await noErrorPromise;

      const savedPromise = waitForEvent(ownerClient, 'document-saved');
      ownerClient.emit('document-save', { docId: doc.id });
      const saved = await savedPromise;
      expect(saved.docId).toBe(doc.id);
    } finally {
      editorClient.disconnect();
      ownerClient.disconnect();
    }
  }, 10000);

  it('rejects malformed and oversized updates', async () => {
    const { user: owner } = await createTestUser({
      email: 'ws-payload-owner@test.com',
    });
    const { user: editor, token: editorToken } = await createTestUser({
      email: 'ws-payload-editor@test.com',
    });
    const doc = await createTestDocument(owner.id);
    await addDocumentMember(doc.id, editor.id, 'EDITOR');

    const editorClient = await connectClient(editorToken);

    try {
      await joinDocument(editorClient, doc.id);

      const malformedPromise = waitForEvent(editorClient, 'error');
      editorClient.emit('yjs-update', { docId: doc.id, update: 'not-bytes' });
      expect((await malformedPromise).message).toMatch(/invalid/i);

      const nullPayloadPromise = waitForEvent(editorClient, 'error');
      editorClient.emit('yjs-update', null);
      expect((await nullPayloadPromise).message).toMatch(/invalid document id/i);

      const oversizedPromise = waitForEvent(editorClient, 'error');
      editorClient.emit('yjs-update', {
        docId: doc.id,
        update: new Uint8Array(MAX_YJS_UPDATE_BYTES + 1),
      });
      expect((await oversizedPromise).message).toMatch(/exceeds|too large/i);
    } finally {
      editorClient.disconnect();
    }
  }, 15000);

  it('rate-limits excessive yjs-update events', async () => {
    const { user: owner } = await createTestUser({
      email: 'ws-rate-owner@test.com',
    });
    const { user: editor, token: editorToken } = await createTestUser({
      email: 'ws-rate-editor@test.com',
    });
    const doc = await createTestDocument(owner.id);
    await addDocumentMember(doc.id, editor.id, 'EDITOR');

    const editorClient = await connectClient(editorToken);

    try {
      await joinDocument(editorClient, doc.id);

      const update = makeUpdate('rate limit');
      const errorPromise = waitForEvent(editorClient, 'error', 5000);

      for (let i = 0; i <= YJS_UPDATE_RATE_MAX; i += 1) {
        editorClient.emit('yjs-update', { docId: doc.id, update });
      }

      const { message } = await errorPromise;
      expect(message).toMatch(/too many/i);
    } finally {
      editorClient.disconnect();
    }
  }, 15000);

  it('rate-limits manual save requests', async () => {
    const { user: owner, token } = await createTestUser({
      email: 'ws-save-rate@test.com',
    });
    const doc = await createTestDocument(owner.id);
    const client = await connectClient(token);

    try {
      await joinDocument(client, doc.id);

      const errorPromise = waitForEvent(client, 'error', 5000);
      for (let i = 0; i <= SAVE_RATE_MAX; i += 1) {
        client.emit('document-save', { docId: doc.id });
      }

      const { message } = await errorPromise;
      expect(message).toMatch(/too many save/i);
    } finally {
      client.disconnect();
    }
  }, 15000);
});

describe('WebSocket presence authorization and limits', () => {
  async function setupPresencePair() {
    const { user: owner, token: ownerToken } = await createTestUser({
      email: 'ws-presence-owner@test.com',
    });
    const { user: editor, token: editorToken } = await createTestUser({
      email: 'ws-presence-editor@test.com',
    });
    const doc = await createTestDocument(owner.id);
    await addDocumentMember(doc.id, editor.id, 'EDITOR');

    const ownerClient = await connectClient(ownerToken);
    const editorClient = await connectClient(editorToken);

    await joinDocument(ownerClient, doc.id);
    await joinDocument(editorClient, doc.id);

    return { doc, ownerClient, editorClient, editor };
  }

  it('drops presence from a socket that has not joined the document', async () => {
    const { user: owner, token: ownerToken } = await createTestUser({
      email: 'ws-presence-unjoined-owner@test.com',
    });
    const { token: outsiderToken } = await createTestUser({
      email: 'ws-presence-outsider@test.com',
    });
    const doc = await createTestDocument(owner.id);

    const ownerClient = await connectClient(ownerToken);
    const outsiderClient = await connectClient(outsiderToken);

    try {
      await joinDocument(ownerClient, doc.id);

      const noEvent = expectNoEvent(ownerClient, 'cursor-update', 500);
      outsiderClient.emit('cursor-update', {
        docId: doc.id,
        cursor: { anchor: 1, head: 1, color: '#123456' },
      });

      await noEvent;
    } finally {
      ownerClient.disconnect();
      outsiderClient.disconnect();
    }
  }, 15000);

  it('relays sanitized awareness to the document room', async () => {
    const { doc, ownerClient, editorClient, editor } = await setupPresencePair();

    try {
      const eventPromise = waitForEvent(ownerClient, 'awareness-update', 3000);
      editorClient.emit('awareness-update', {
        docId: doc.id,
        awareness: {
          color: 'javascript:alert(1)',
          cursor: { anchor: 1.9, head: 2 },
          selection: { anchor: -5, head: 2 },
          status: 'hacked',
          extra: 'must-not-be-relayed',
        },
      });

      const payload = await eventPromise;
      expect(payload.userId).toBe(editor.id);
      expect(payload.color).toBeUndefined();
      expect(payload.cursor).toEqual({ anchor: 1, head: 2 });
      expect(payload.selection).toBeNull();
      expect(payload.status).toBe('active');
      expect(payload).not.toHaveProperty('extra');
    } finally {
      ownerClient.disconnect();
      editorClient.disconnect();
    }
  }, 15000);

  it('rate-limits cursor updates', async () => {
    const { doc, ownerClient, editorClient } = await setupPresencePair();

    try {
      const errorPromise = waitForEvent(editorClient, 'error', 5000);
      for (let i = 0; i <= CURSOR_RATE_MAX; i += 1) {
        editorClient.emit('cursor-update', {
          docId: doc.id,
          cursor: { anchor: i, head: i, color: '#123456' },
        });
      }

      const { code, message } = await errorPromise;
      expect(code).toBe('RATE_LIMITED');
      expect(message).toMatch(/presence/i);
    } finally {
      ownerClient.disconnect();
      editorClient.disconnect();
    }
  }, 15000);
});

describe('WebSocket persistence and sync', () => {
  it('persists canonical Yjs state and reloads it after room eviction', async () => {
    const { user: owner, token } = await createTestUser({
      email: 'ws-persist-owner@test.com',
    });
    const doc = await createTestDocument(owner.id, { content: 'legacy content' });
    const client = await connectClient(token);

    try {
      const initial = await joinDocumentPayload(client, doc.id);
      const local = new Y.Doc();
      Y.applyUpdate(local, new Uint8Array(initial.update));
      expect(fragmentJson(local)).toContain('legacy content');

      client.emit('yjs-update', {
        docId: doc.id,
        update: makeUpdate('persisted edit'),
      });

      const savedPromise = waitForEvent(client, 'document-saved');
      client.emit('document-save', { docId: doc.id });
      await savedPromise;

      const stored = await prisma.document.findUnique({
        where: { id: doc.id },
        select: { yjsState: true, content: true, contentFormat: true },
      });
      expect(stored.yjsState).not.toBeNull();
      expect(stored.contentFormat).toBe('yjs-xml-fragment');
      expect(stored.content).toContain('persisted edit');

      // Disconnect, wait for the room to flush and be destroyed, then reload
      // from the database as a restarted server would.
      client.disconnect();
      await waitFor(() => !getRoom(doc.id));

      const reloadedClient = await connectClient(token);
      try {
        const reloaded = await joinDocumentPayload(reloadedClient, doc.id);
        const reloadedLocal = new Y.Doc();
        Y.applyUpdate(reloadedLocal, new Uint8Array(reloaded.update));
        expect(fragmentJson(reloadedLocal)).toContain('persisted edit');
      } finally {
        reloadedClient.disconnect();
      }
    } finally {
      client.disconnect();
    }
  }, 15000);

  it('flushes pending updates when the last user disconnects', async () => {
    const { user: owner, token } = await createTestUser({
      email: 'ws-flush-owner@test.com',
    });
    const doc = await createTestDocument(owner.id);
    const ownerClient = await connectClient(token);
    const observerClient = await connectClient(token);

    try {
      await joinDocument(ownerClient, doc.id);
      await joinDocument(observerClient, doc.id);

      const relayPromise = waitForEvent(observerClient, 'yjs-update');
      ownerClient.emit('yjs-update', {
        docId: doc.id,
        update: makeUpdate('flushed on disconnect'),
      });
      await relayPromise;

      ownerClient.disconnect();
      observerClient.disconnect();

      const stored = await waitFor(async () => {
        const row = await prisma.document.findUnique({
          where: { id: doc.id },
          select: { yjsState: true, content: true },
        });
        return row?.yjsState && row.content.includes('flushed on disconnect')
          ? row
          : null;
      });

      expect(stored.content).toContain('flushed on disconnect');
    } finally {
      ownerClient.disconnect();
      observerClient.disconnect();
    }
  }, 15000);

  it('exchanges state vectors on reconnect and uploads offline changes', async () => {
    const { user: owner, token } = await createTestUser({
      email: 'ws-reconnect-owner@test.com',
    });
    const doc = await createTestDocument(owner.id);
    const clientA = await connectClient(token);
    const clientB = await connectClient(token);
    const localA = new Y.Doc();
    const localB = new Y.Doc();

    try {
      const initialA = await joinDocumentPayload(clientA, doc.id);
      Y.applyUpdate(localA, new Uint8Array(initialA.update));

      const initialB = await joinDocumentPayload(clientB, doc.id);
      Y.applyUpdate(localB, new Uint8Array(initialB.update));

      // A edits while both are connected; B receives the relay.
      appendParagraph(localA, 'online edit');
      const onlineUpdate = Y.encodeStateAsUpdate(localA);
      const relayToB = waitForEvent(clientB, 'yjs-update');
      clientA.emit('yjs-update', { docId: doc.id, update: onlineUpdate });
      const relayedOnline = await relayToB;
      Y.applyUpdate(localB, new Uint8Array(relayedOnline.update), 'remote');

      // B goes offline; A edits again.
      clientB.disconnect();
      await new Promise((resolve) => setTimeout(resolve, 100));
      appendParagraph(localA, 'while offline');
      clientA.emit('yjs-update', {
        docId: doc.id,
        update: Y.encodeStateAsUpdate(localA),
      });

      // B reconnects with its old state vector and receives only the missing
      // server updates.
      const clientB2 = await connectClient(token);
      try {
        const reconnect = await joinDocumentPayload(
          clientB2,
          doc.id,
          Y.encodeStateVector(localB),
        );
        Y.applyUpdate(localB, new Uint8Array(reconnect.update), 'remote');
        expect(fragmentJson(localB)).toContain('while offline');

        // B now has an offline edit the server does not have. Upload exactly
        // the missing state using the server's state vector.
        appendParagraph(localB, 'offline edit');
        const missingLocal = Y.encodeStateAsUpdate(
          localB,
          new Uint8Array(reconnect.stateVector),
        );

        const relayToA = waitForEvent(clientA, 'yjs-update');
        clientB2.emit('yjs-update', { docId: doc.id, update: missingLocal });
        const relayedOffline = await relayToA;
        Y.applyUpdate(localA, new Uint8Array(relayedOffline.update), 'remote');

        expect(fragmentJson(localA)).toContain('offline edit');

        const savedPromise = waitForEvent(clientB2, 'document-saved');
        clientB2.emit('document-save', { docId: doc.id });
        await savedPromise;

        const stored = await prisma.document.findUnique({
          where: { id: doc.id },
          select: { content: true },
        });
        expect(stored.content).toContain('offline edit');
      } finally {
        clientB2.disconnect();
      }
    } finally {
      clientA.disconnect();
      clientB.disconnect();
    }
  }, 20000);

  it('throttles revision creation for rapid saves', async () => {
    const { user: owner, token } = await createTestUser({
      email: 'ws-revision-owner@test.com',
    });
    const doc = await createTestDocument(owner.id);
    const client = await connectClient(token);

    try {
      await joinDocument(client, doc.id);
      const room = getRoom(doc.id);
      room.lastRevisionAt = 0;
      room.lastRevisionContent = null;

      client.emit('yjs-update', {
        docId: doc.id,
        update: makeUpdate('revision one'),
      });
      let savedPromise = waitForEvent(client, 'document-saved');
      client.emit('document-save', { docId: doc.id });
      await savedPromise;

      let count = await prisma.documentRevision.count({
        where: { documentId: doc.id },
      });
      expect(count).toBe(1);

      const firstRevision = await prisma.documentRevision.findFirst({
        where: { documentId: doc.id },
        select: { version: true, title: true, createdBy: true },
      });
      expect(firstRevision.version).toBe(1);
      expect(firstRevision.title).toBe('Test Document');
      expect(firstRevision.createdBy).toBe(owner.id);

      client.emit('yjs-update', {
        docId: doc.id,
        update: makeUpdate('revision two'),
      });
      savedPromise = waitForEvent(client, 'document-saved');
      client.emit('document-save', { docId: doc.id });
      await savedPromise;

      count = await prisma.documentRevision.count({
        where: { documentId: doc.id },
      });
      expect(count).toBe(1);
    } finally {
      client.disconnect();
    }
  }, 15000);

  it('converges concurrent edits from two clients', async () => {
    const { user: owner } = await createTestUser({
      email: 'ws-concurrent-owner@test.com',
    });
    const { user: editor, token: editorToken } = await createTestUser({
      email: 'ws-concurrent-editor@test.com',
    });
    const doc = await createTestDocument(owner.id);
    await addDocumentMember(doc.id, editor.id, 'EDITOR');

    const ownerClient = await connectClient(editorToken);
    const editorClient = await connectClient(editorToken);
    const localA = new Y.Doc();
    const localB = new Y.Doc();

    try {
      const initialA = await joinDocumentPayload(ownerClient, doc.id);
      Y.applyUpdate(localA, new Uint8Array(initialA.update));

      const initialB = await joinDocumentPayload(editorClient, doc.id);
      Y.applyUpdate(localB, new Uint8Array(initialB.update));

      appendParagraph(localA, 'A concurrent edit');
      appendParagraph(localB, 'B concurrent edit');

      const relayToB = waitForEvent(editorClient, 'yjs-update');
      const relayToA = waitForEvent(ownerClient, 'yjs-update');

      ownerClient.emit('yjs-update', {
        docId: doc.id,
        update: Y.encodeStateAsUpdate(localA),
      });
      editorClient.emit('yjs-update', {
        docId: doc.id,
        update: Y.encodeStateAsUpdate(localB),
      });

      const [relayedA, relayedB] = await Promise.all([relayToB, relayToA]);
      Y.applyUpdate(localA, new Uint8Array(relayedB.update), 'remote');
      Y.applyUpdate(localB, new Uint8Array(relayedA.update), 'remote');

      expect(fragmentJson(localA)).toContain('A concurrent edit');
      expect(fragmentJson(localA)).toContain('B concurrent edit');
      expect(fragmentJson(localB)).toContain('A concurrent edit');
      expect(fragmentJson(localB)).toContain('B concurrent edit');

      const savedPromise = waitForEvent(ownerClient, 'document-saved');
      ownerClient.emit('document-save', { docId: doc.id });
      await savedPromise;

      const stored = await prisma.document.findUnique({
        where: { id: doc.id },
        select: { content: true },
      });
      expect(stored.content).toContain('A concurrent edit');
      expect(stored.content).toContain('B concurrent edit');
    } finally {
      ownerClient.disconnect();
      editorClient.disconnect();
    }
  }, 20000);
});
