/**
 * tests/document.test.js
 * Document CRUD endpoint tests.
 */

import request from 'supertest';
import { app } from '../src/app.js';
import {
  createTestUser,
  createTestDocument,
  addDocumentMember,
} from './setup.js';

describe('POST /api/documents', () => {
  it('creates a document with default title', async () => {
    const { token } = await createTestUser();

    const res = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(res.status).toBe(201);
    expect(res.body.data.document.title).toBe('Untitled Document');
    expect(res.body.data.document.ownerId).toBeDefined();
  });

  it('creates a document with custom title and content', async () => {
    const { token } = await createTestUser();

    const res = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'My Doc', content: 'Hello world' });

    expect(res.status).toBe(201);
    expect(res.body.data.document.title).toBe('My Doc');
  });

  it('returns 401 without authentication', async () => {
    const res = await request(app).post('/api/documents').send({ title: 'Test' });
    expect(res.status).toBe(401);
  });

  it('returns 400 for title exceeding max length', async () => {
    const { token } = await createTestUser();
    const res = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'x'.repeat(501) });

    expect(res.status).toBe(400);
  });
});

describe('GET /api/documents', () => {
  it('lists owned and shared documents', async () => {
    const { user: owner, token: ownerToken } = await createTestUser({ email: 'owner@test.com' });
    const { user: viewer, token: viewerToken } = await createTestUser({ email: 'viewer@test.com' });

    const doc = await createTestDocument(owner.id, { title: 'Shared Doc' });
    await addDocumentMember(doc.id, viewer.id, 'VIEWER');

    // Owner sees it in their list
    const ownerRes = await request(app)
      .get('/api/documents')
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(ownerRes.status).toBe(200);
    expect(ownerRes.body.data.documents.length).toBe(1);
    expect(ownerRes.body.data.documents[0].userRole).toBe('OWNER');

    // Viewer sees it as shared
    const viewerRes = await request(app)
      .get('/api/documents')
      .set('Authorization', `Bearer ${viewerToken}`);

    expect(viewerRes.status).toBe(200);
    expect(viewerRes.body.data.documents.length).toBe(1);
    expect(viewerRes.body.data.documents[0].userRole).toBe('VIEWER');
  });

  it('returns empty list for new user', async () => {
    const { token } = await createTestUser();
    const res = await request(app)
      .get('/api/documents')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.documents).toHaveLength(0);
  });
});

describe('GET /api/documents/:id', () => {
  it('returns document for owner', async () => {
    const { user, token } = await createTestUser();
    const doc = await createTestDocument(user.id);

    const res = await request(app)
      .get(`/api/documents/${doc.id}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.document.id).toBe(doc.id);
    expect(res.body.data.document.userRole).toBe('OWNER');
  });

  it('returns document for member', async () => {
    const { user: owner } = await createTestUser({ email: 'owner2@test.com' });
    const { user: editor, token: editorToken } = await createTestUser({ email: 'editor2@test.com' });
    const doc = await createTestDocument(owner.id);
    await addDocumentMember(doc.id, editor.id, 'EDITOR');

    const res = await request(app)
      .get(`/api/documents/${doc.id}`)
      .set('Authorization', `Bearer ${editorToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.document.userRole).toBe('EDITOR');
  });

  it('returns 403 for unauthorized user', async () => {
    const { user: owner } = await createTestUser({ email: 'owner3@test.com' });
    const { token: otherToken } = await createTestUser({ email: 'other@test.com' });
    const doc = await createTestDocument(owner.id);

    const res = await request(app)
      .get(`/api/documents/${doc.id}`)
      .set('Authorization', `Bearer ${otherToken}`);

    expect(res.status).toBe(403);
  });

  it('returns 404 for non-existent document', async () => {
    const { token } = await createTestUser();
    const res = await request(app)
      .get('/api/documents/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(404);
  });
});

describe('PATCH /api/documents/:id', () => {
  it('allows owner to update document', async () => {
    const { user, token } = await createTestUser();
    const doc = await createTestDocument(user.id);

    const res = await request(app)
      .patch(`/api/documents/${doc.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Updated Title' });

    expect(res.status).toBe(200);
    expect(res.body.data.document.title).toBe('Updated Title');
  });

  it('allows editor to update document', async () => {
    const { user: owner } = await createTestUser({ email: 'owner4@test.com' });
    const { user: editor, token: editorToken } = await createTestUser({ email: 'editor4@test.com' });
    const doc = await createTestDocument(owner.id);
    await addDocumentMember(doc.id, editor.id, 'EDITOR');

    const res = await request(app)
      .patch(`/api/documents/${doc.id}`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ title: 'Editor renamed this' });

    expect(res.status).toBe(200);
    expect(res.body.data.document.title).toBe('Editor renamed this');
  });

  it('rejects direct content updates because Yjs is canonical', async () => {
    const { user, token } = await createTestUser({ email: 'owner-content@test.com' });
    const doc = await createTestDocument(user.id);

    const res = await request(app)
      .patch(`/api/documents/${doc.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ content: 'REST must not overwrite the Yjs snapshot' });

    expect(res.status).toBe(400);
  });

  it('denies viewer from updating document', async () => {
    const { user: owner } = await createTestUser({ email: 'owner5@test.com' });
    const { user: viewer, token: viewerToken } = await createTestUser({ email: 'viewer5@test.com' });
    const doc = await createTestDocument(owner.id);
    await addDocumentMember(doc.id, viewer.id, 'VIEWER');

    const res = await request(app)
      .patch(`/api/documents/${doc.id}`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ title: 'Viewer cannot do this' });

    expect(res.status).toBe(403);
  });

  it('returns 400 if no fields provided', async () => {
    const { user, token } = await createTestUser({ email: 'owner6@test.com' });
    const doc = await createTestDocument(user.id);

    const res = await request(app)
      .patch(`/api/documents/${doc.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/documents/:id', () => {
  it('allows owner to delete document', async () => {
    const { user, token } = await createTestUser();
    const doc = await createTestDocument(user.id);

    const res = await request(app)
      .delete(`/api/documents/${doc.id}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
  });

  it('denies non-owner from deleting document', async () => {
    const { user: owner } = await createTestUser({ email: 'owner7@test.com' });
    const { user: editor, token: editorToken } = await createTestUser({ email: 'editor7@test.com' });
    const doc = await createTestDocument(owner.id);
    await addDocumentMember(doc.id, editor.id, 'EDITOR');

    const res = await request(app)
      .delete(`/api/documents/${doc.id}`)
      .set('Authorization', `Bearer ${editorToken}`);

    expect(res.status).toBe(403);
  });

  it('returns 404 for already-deleted document', async () => {
    const { user, token } = await createTestUser({ email: 'owner8@test.com' });
    const doc = await createTestDocument(user.id);

    await request(app)
      .delete(`/api/documents/${doc.id}`)
      .set('Authorization', `Bearer ${token}`);

    const res = await request(app)
      .delete(`/api/documents/${doc.id}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(404);
  });
});
