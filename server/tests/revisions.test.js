/**
 * tests/revisions.test.js
 * Revision creation, listing, preview, restore, permission, and XSS tests.
 */

import request from 'supertest';
import * as Y from 'yjs';
import { io as ioc } from 'socket.io-client';
import { app, httpServer } from '../src/app.js';
import { createRevision } from '../src/services/revision.service.js';
import {
  addDocumentMember,
  createTestDocument,
  createTestUser,
  prisma,
} from './setup.js';

let serverAddress;

beforeAll((done) => {
  httpServer.listen(0, () => {
    serverAddress = `http://localhost:${httpServer.address().port}`;
    done();
  });
});

afterAll((done) => {
  httpServer.close(done);
});

/**
 * Build a canonical Yjs state containing one paragraph.
 * @param {string} text
 * @returns {Uint8Array}
 */
function makeYjsState(text) {
  const doc = new Y.Doc();
  const fragment = doc.getXmlFragment('content');
  const paragraph = new Y.XmlElement('paragraph');
  const ytext = new Y.XmlText();
  ytext.insert(0, text);
  paragraph.insert(0, [ytext]);
  fragment.insert(0, [paragraph]);
  const state = Y.encodeStateAsUpdate(doc);
  doc.destroy();
  return state;
}

/**
 * Read the plain text out of an encoded Yjs state.
 * @param {Uint8Array | Buffer} state
 * @returns {string}
 */
function readYjsText(state) {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, new Uint8Array(state));
    const fragment = doc.getXmlFragment('content');
    return fragment
      .toArray()
      .map((node) => (node instanceof Y.XmlElement ? node.toString() : ''))
      .join('\n');
  } finally {
    doc.destroy();
  }
}

function connectClient(token) {
  return new Promise((resolve, reject) => {
    const client = ioc(serverAddress, {
      auth: { token },
      transports: ['websocket'],
      reconnection: false,
    });
    const timer = setTimeout(() => {
      client.disconnect();
      reject(new Error('Socket connection timed out.'));
    }, 5000);

    client.once('connect', () => {
      clearTimeout(timer);
      resolve(client);
    });
    client.once('connect_error', (err) => {
      clearTimeout(timer);
      client.disconnect();
      reject(err);
    });
  });
}

function joinDocument(client, docId) {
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
    client.emit('join-document', docId);
  });
}

function waitForEvent(client, event, timeoutMs = 5000) {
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

describe('Revision history', () => {
  it('creates versioned snapshots with title and author metadata', async () => {
    const { user: owner, token } = await createTestUser({
      email: 'rev-create-owner@test.com',
    });
    const doc = await createTestDocument(owner.id, { title: 'Versioned Doc' });

    const first = await createRevision(doc.id, 'first content', owner.id, {
      yjsState: makeYjsState('first content'),
    });
    const second = await createRevision(doc.id, 'second content', owner.id);

    expect(first.version).toBe(1);
    expect(first.title).toBe('Versioned Doc');
    expect(first.author.id).toBe(owner.id);
    expect(second.version).toBe(2);

    const res = await request(app)
      .get(`/api/documents/${doc.id}/revisions`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.count).toBe(2);
    expect(res.body.data.revisions.map((revision) => revision.version)).toEqual([2, 1]);
    expect(res.body.data.revisions[0].title).toBe('Versioned Doc');
    expect(res.body.data.revisions[0].author.id).toBe(owner.id);
    expect(res.body.data.revisions[0].content).toBeUndefined();
  });

  it('returns sanitized preview content only for revisions in the URL document', async () => {
    const { user: owner, token } = await createTestUser({
      email: 'rev-preview-owner@test.com',
    });
    const docA = await createTestDocument(owner.id, { title: 'Doc A' });
    const docB = await createTestDocument(owner.id, { title: 'Doc B' });

    const revisionA = await createRevision(docA.id, 'preview A', owner.id);
    const revisionB = await createRevision(docB.id, 'preview B', owner.id);

    const res = await request(app)
      .get(`/api/documents/${docA.id}/revisions/${revisionA.id}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.revision.content).toBe('preview A');
    expect(res.body.data.revision.version).toBe(1);
    expect(res.body.data.revision.title).toBe('Doc A');

    // A revision from another document must not be readable through this URL.
    const crossDocRes = await request(app)
      .get(`/api/documents/${docA.id}/revisions/${revisionB.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(crossDocRes.status).toBe(404);
  });

  it('restores content through the canonical Yjs room and creates a new revision', async () => {
    const { user: owner, token } = await createTestUser({
      email: 'rev-restore-owner@test.com',
    });
    const doc = await createTestDocument(owner.id, { title: 'Restore Doc' });
    const target = await createRevision(
      doc.id,
      'restored content',
      owner.id,
      { yjsState: makeYjsState('restored content') },
    );

    const res = await request(app)
      .post(`/api/documents/${doc.id}/revisions/${target.id}/restore`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.revision.version).toBe(2);
    expect(res.body.data.revision.content).toBe('restored content');
    expect(res.body.data.document.content).toContain('restored content');

    const stored = await prisma.document.findUnique({
      where: { id: doc.id },
      select: { content: true, yjsState: true, contentFormat: true, revisionVersion: true },
    });
    expect(stored.content).toContain('restored content');
    expect(stored.contentFormat).toBe('yjs-xml-fragment');
    expect(stored.revisionVersion).toBe(2);
    expect(stored.yjsState).not.toBeNull();
    expect(readYjsText(stored.yjsState)).toContain('restored content');

    const latest = await prisma.documentRevision.findFirst({
      where: { documentId: doc.id },
      orderBy: { version: 'desc' },
      select: { version: true, title: true, content: true, createdBy: true },
    });
    expect(latest.version).toBe(2);
    expect(latest.title).toBe('Restore Doc');
    expect(latest.content).toBe('restored content');
    expect(latest.createdBy).toBe(owner.id);
  });

  it('broadcasts a restore to connected collaborators', async () => {
    const { user: owner, token } = await createTestUser({
      email: 'rev-broadcast-owner@test.com',
    });
    const doc = await createTestDocument(owner.id, { title: 'Broadcast Doc' });
    const target = await createRevision(
      doc.id,
      'broadcast restore',
      owner.id,
      { yjsState: makeYjsState('broadcast restore') },
    );

    const client = await connectClient(token);

    try {
      const initial = await joinDocument(client, doc.id);
      const restoredEvent = waitForEvent(client, 'document-restored');

      const res = await request(app)
        .post(`/api/documents/${doc.id}/revisions/${target.id}/restore`)
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);

      const event = await restoredEvent;
      expect(event.docId).toBe(doc.id);
      expect(event.sourceRevision.id).toBe(target.id);

      const local = new Y.Doc();
      Y.applyUpdate(local, new Uint8Array(initial.update), 'remote');
      Y.applyUpdate(local, new Uint8Array(event.update), 'remote');
      expect(local.getXmlFragment('content').toString()).toContain('broadcast restore');
      local.destroy();
    } finally {
      client.disconnect();
    }
  }, 15000);

  it('denies preview and restore to viewers and non-members', async () => {
    const { user: owner, token: ownerToken } = await createTestUser({
      email: 'rev-perm-owner@test.com',
    });
    const { user: viewer, token: viewerToken } = await createTestUser({
      email: 'rev-perm-viewer@test.com',
    });
    const { token: strangerToken } = await createTestUser({
      email: 'rev-perm-stranger@test.com',
    });
    const doc = await createTestDocument(owner.id);
    await addDocumentMember(doc.id, viewer.id, 'VIEWER');
    const revision = await createRevision(doc.id, 'permission target', owner.id);

    const viewerPreview = await request(app)
      .get(`/api/documents/${doc.id}/revisions/${revision.id}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(viewerPreview.status).toBe(200);

    const viewerRestore = await request(app)
      .post(`/api/documents/${doc.id}/revisions/${revision.id}/restore`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(viewerRestore.status).toBe(403);

    const strangerList = await request(app)
      .get(`/api/documents/${doc.id}/revisions`)
      .set('Authorization', `Bearer ${strangerToken}`);
    expect(strangerList.status).toBe(403);

    const strangerRestore = await request(app)
      .post(`/api/documents/${doc.id}/revisions/${revision.id}/restore`)
      .set('Authorization', `Bearer ${strangerToken}`);
    expect(strangerRestore.status).toBe(403);

    const unauthenticated = await request(app)
      .post(`/api/documents/${doc.id}/revisions/${revision.id}/restore`);
    expect(unauthenticated.status).toBe(401);

    // The owner can still restore.
    const ownerRestore = await request(app)
      .post(`/api/documents/${doc.id}/revisions/${revision.id}/restore`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(ownerRestore.status).toBe(200);
  });

  it('strips malicious HTML from stored and restored revision content', async () => {
    const { user: owner, token } = await createTestUser({
      email: 'rev-xss-owner@test.com',
    });
    const doc = await createTestDocument(owner.id, { title: 'XSS Doc' });
    const malicious =
      '<script>alert("xss")</script>' +
      '<img src=x onerror=alert(1)>' +
      '<b>Safe text</b>' +
      '<a href="javascript:alert(1)">link</a>';

    const revision = await createRevision(doc.id, malicious, owner.id);

    expect(revision.content).toBe('Safe textlink');
    expect(revision.content).not.toContain('<');
    expect(revision.content).not.toContain('onerror');
    expect(revision.content).not.toContain('javascript:');

    const detail = await request(app)
      .get(`/api/documents/${doc.id}/revisions/${revision.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.revision.content).toBe('Safe textlink');
    expect(detail.body.data.revision.content).not.toContain('<script');

    const restore = await request(app)
      .post(`/api/documents/${doc.id}/revisions/${revision.id}/restore`)
      .set('Authorization', `Bearer ${token}`);
    expect(restore.status).toBe(200);
    expect(restore.body.data.document.content).toBe('Safe textlink');
    expect(restore.body.data.document.content).not.toContain('<');
  });
});
