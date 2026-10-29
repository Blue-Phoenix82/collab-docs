/**
 * tests/permissions.test.js
 * Tests OWNER/EDITOR/VIEWER role-based access and sharing flows.
 */

import request from 'supertest';
import { app } from '../src/app.js';
import {
  createTestUser,
  createTestDocument,
  addDocumentMember,
} from './setup.js';

describe('Role-Based Access Control', () => {
  describe('OWNER permissions', () => {
    it('OWNER can read, edit, and delete', async () => {
      const { user, token } = await createTestUser({ email: 'owner-perm@test.com' });
      const doc = await createTestDocument(user.id, { title: 'Owner Doc' });

      const readRes = await request(app)
        .get(`/api/documents/${doc.id}`)
        .set('Authorization', `Bearer ${token}`);
      expect(readRes.status).toBe(200);
      expect(readRes.body.data.document.userRole).toBe('OWNER');

      const editRes = await request(app)
        .patch(`/api/documents/${doc.id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ title: 'Owner Edited' });
      expect(editRes.status).toBe(200);

      const deleteRes = await request(app)
        .delete(`/api/documents/${doc.id}`)
        .set('Authorization', `Bearer ${token}`);
      expect(deleteRes.status).toBe(200);
    });

    it('OWNER can manage members', async () => {
      const { user: owner, token: ownerToken } = await createTestUser({ email: 'owner-share@test.com' });
      const { user: target } = await createTestUser({ email: 'target-share@test.com' });
      const doc = await createTestDocument(owner.id);

      // Add member
      const addRes = await request(app)
        .post(`/api/documents/${doc.id}/share`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ email: target.email, role: 'VIEWER' });
      expect(addRes.status).toBe(201);

      const memberId = addRes.body.data.member.id;

      // Update role
      const updateRes = await request(app)
        .patch(`/api/documents/${doc.id}/share/${memberId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ role: 'EDITOR' });
      expect(updateRes.status).toBe(200);
      expect(updateRes.body.data.member.role).toBe('EDITOR');

      // Remove member
      const removeRes = await request(app)
        .delete(`/api/documents/${doc.id}/share/${memberId}`)
        .set('Authorization', `Bearer ${ownerToken}`);
      expect(removeRes.status).toBe(200);
    });
  });

  describe('EDITOR permissions', () => {
    it('EDITOR can read and edit but not delete or manage members', async () => {
      const { user: owner } = await createTestUser({ email: 'owner-ed@test.com' });
      const { user: editor, token: editorToken } = await createTestUser({ email: 'editor-ed@test.com' });
      const { user: thirdUser } = await createTestUser({ email: 'third-ed@test.com' });
      const doc = await createTestDocument(owner.id);
      await addDocumentMember(doc.id, editor.id, 'EDITOR');

      // Editor can read
      const readRes = await request(app)
        .get(`/api/documents/${doc.id}`)
        .set('Authorization', `Bearer ${editorToken}`);
      expect(readRes.status).toBe(200);
      expect(readRes.body.data.document.userRole).toBe('EDITOR');

      // Editor can edit
      const editRes = await request(app)
        .patch(`/api/documents/${doc.id}`)
        .set('Authorization', `Bearer ${editorToken}`)
        .send({ content: 'Editor content' });
      expect(editRes.status).toBe(200);

      // Editor cannot delete
      const deleteRes = await request(app)
        .delete(`/api/documents/${doc.id}`)
        .set('Authorization', `Bearer ${editorToken}`);
      expect(deleteRes.status).toBe(403);

      // Editor cannot add members (only owner can)
      const addMemberRes = await request(app)
        .post(`/api/documents/${doc.id}/share`)
        .set('Authorization', `Bearer ${editorToken}`)
        .send({ email: thirdUser.email, role: 'VIEWER' });
      expect(addMemberRes.status).toBe(403);
    });
  });

  describe('VIEWER permissions', () => {
    it('VIEWER can read but not edit, delete, or manage members', async () => {
      const { user: owner } = await createTestUser({ email: 'owner-view@test.com' });
      const { user: viewer, token: viewerToken } = await createTestUser({ email: 'viewer-view@test.com' });
      const { user: thirdUser } = await createTestUser({ email: 'third-view@test.com' });
      const doc = await createTestDocument(owner.id);
      await addDocumentMember(doc.id, viewer.id, 'VIEWER');

      // Viewer can read
      const readRes = await request(app)
        .get(`/api/documents/${doc.id}`)
        .set('Authorization', `Bearer ${viewerToken}`);
      expect(readRes.status).toBe(200);
      expect(readRes.body.data.document.userRole).toBe('VIEWER');

      // Viewer cannot edit
      const editRes = await request(app)
        .patch(`/api/documents/${doc.id}`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .send({ title: 'Viewer cannot edit' });
      expect(editRes.status).toBe(403);

      // Viewer cannot delete
      const deleteRes = await request(app)
        .delete(`/api/documents/${doc.id}`)
        .set('Authorization', `Bearer ${viewerToken}`);
      expect(deleteRes.status).toBe(403);

      // Viewer cannot add members
      const addMemberRes = await request(app)
        .post(`/api/documents/${doc.id}/share`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .send({ email: thirdUser.email, role: 'VIEWER' });
      expect(addMemberRes.status).toBe(403);
    });
  });

  describe('Unauthorized access', () => {
    it('completely unauthorized user gets 403 on all document endpoints', async () => {
      const { user: owner } = await createTestUser({ email: 'owner-unauth@test.com' });
      const { token: otherToken } = await createTestUser({ email: 'unauth@test.com' });
      const doc = await createTestDocument(owner.id);

      const readRes = await request(app)
        .get(`/api/documents/${doc.id}`)
        .set('Authorization', `Bearer ${otherToken}`);
      expect(readRes.status).toBe(403);

      const editRes = await request(app)
        .patch(`/api/documents/${doc.id}`)
        .set('Authorization', `Bearer ${otherToken}`)
        .send({ title: 'Cannot' });
      expect(editRes.status).toBe(403);

      const shareRes = await request(app)
        .get(`/api/documents/${doc.id}/share`)
        .set('Authorization', `Bearer ${otherToken}`);
      expect(shareRes.status).toBe(403);
    });
  });

  describe('Share/unshare flows', () => {
    it('sharing with invalid email returns 404', async () => {
      const { user: owner, token: ownerToken } = await createTestUser({ email: 'owner-flow@test.com' });
      const doc = await createTestDocument(owner.id);

      const res = await request(app)
        .post(`/api/documents/${doc.id}/share`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ email: 'nonexistent@nowhere.com', role: 'VIEWER' });

      expect(res.status).toBe(404);
    });

    it('sharing with invalid role returns 400', async () => {
      const { user: owner, token: ownerToken } = await createTestUser({ email: 'owner-badrol@test.com' });
      const { user: target } = await createTestUser({ email: 'target-badrol@test.com' });
      const doc = await createTestDocument(owner.id);

      const res = await request(app)
        .post(`/api/documents/${doc.id}/share`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ email: target.email, role: 'SUPERUSER' });

      expect(res.status).toBe(400);
    });

    it('after removing a member, they lose access', async () => {
      const { user: owner, token: ownerToken } = await createTestUser({ email: 'owner-rem@test.com' });
      const { user: viewer, token: viewerToken } = await createTestUser({ email: 'viewer-rem@test.com' });
      const doc = await createTestDocument(owner.id);
      const member = await addDocumentMember(doc.id, viewer.id, 'VIEWER');

      // Viewer has access
      const beforeRes = await request(app)
        .get(`/api/documents/${doc.id}`)
        .set('Authorization', `Bearer ${viewerToken}`);
      expect(beforeRes.status).toBe(200);

      // Owner removes viewer
      await request(app)
        .delete(`/api/documents/${doc.id}/share/${member.id}`)
        .set('Authorization', `Bearer ${ownerToken}`);

      // Viewer no longer has access
      const afterRes = await request(app)
        .get(`/api/documents/${doc.id}`)
        .set('Authorization', `Bearer ${viewerToken}`);
      expect(afterRes.status).toBe(403);
    });
  });
});
