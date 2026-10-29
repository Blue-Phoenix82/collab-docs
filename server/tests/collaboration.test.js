/**
 * tests/collaboration.test.js
 * WebSocket/Socket.IO collaboration tests.
 */

import { io as ioc } from 'socket.io-client';
import { httpServer } from '../src/app.js';
import {
  createTestUser,
  createTestDocument,
  addDocumentMember,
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
  });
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
