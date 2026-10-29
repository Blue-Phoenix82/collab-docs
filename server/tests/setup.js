/**
 * tests/setup.js
 * Global Jest test setup.
 * - Connects to the test database.
 * - Provides seed/cleanup utilities.
 * - Cleans all tables before each test file.
 */

import prisma from '../src/config/database.js';
import { hashPassword } from '../src/utils/hash.js';
import { generateAccessToken } from '../src/utils/jwt.js';

// The shared Prisma client is created after tests/env.cjs has selected the
// isolated test database. Reuse it so the API and test helpers see the same DB.
export { prisma };

/**
 * Clean all tables in the correct order (respecting FK constraints).
 */
export async function cleanDatabase() {
  await prisma.$transaction([
    prisma.documentRevision.deleteMany(),
    prisma.documentMember.deleteMany(),
    prisma.refreshToken.deleteMany(),
    prisma.document.deleteMany(),
    prisma.user.deleteMany(),
  ]);
}

/**
 * Create a test user and return user object + JWT access token.
 * @param {{ name?: string, email?: string, password?: string }} overrides
 */
export async function createTestUser(overrides = {}) {
  const data = {
    name: overrides.name ?? 'Test User',
    email: overrides.email ?? `test-${Date.now()}@example.com`,
    password: overrides.password ?? 'TestPassword123',
  };

  const passwordHash = await hashPassword(data.password);

  const user = await prisma.user.create({
    data: { name: data.name, email: data.email, passwordHash },
    select: { id: true, name: true, email: true, createdAt: true },
  });

  const token = generateAccessToken({ id: user.id, email: user.email, name: user.name });

  return { user, token, password: data.password };
}

/**
 * Create a test document owned by the given user.
 * @param {string} ownerId
 * @param {{ title?: string, content?: string }} overrides
 */
export async function createTestDocument(ownerId, overrides = {}) {
  return prisma.document.create({
    data: {
      title: overrides.title ?? 'Test Document',
      content: overrides.content ?? 'Test content',
      ownerId,
    },
  });
}

/**
 * Add a member to a document.
 * @param {string} documentId
 * @param {string} userId
 * @param {'VIEWER' | 'EDITOR'} role
 */
export async function addDocumentMember(documentId, userId, role = 'VIEWER') {
  return prisma.documentMember.create({
    data: { documentId, userId, role },
  });
}

// ── Jest Lifecycle ────────────────────────────────────────────────────────────

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await cleanDatabase();
});

afterAll(async () => {
  await cleanDatabase();
  await prisma.$disconnect();
});
