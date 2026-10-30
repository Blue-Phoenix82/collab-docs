import { APIRequestContext, APIResponse, expect } from '@playwright/test';
import { API_BASE_URL } from './env';

export { API_BASE_URL } from './env';

export type TestRole = 'OWNER' | 'EDITOR' | 'VIEWER';

export interface TestUser {
  id?: string;
  name: string;
  email: string;
  password: string;
}

export interface RegisteredTestUser extends TestUser {
  id: string;
  accessToken: string;
}

export interface ApiDocument {
  id: string;
  title: string;
  content?: string;
  ownerId: string;
  userRole?: TestRole;
}

export interface ApiMember {
  id: string;
  role: TestRole;
  user: {
    id: string;
    name: string;
    email: string;
  };
}

let userCounter = 0;

function uniqueSegment(): string {
  userCounter += 1;
  return `${Date.now().toString(36)}${userCounter.toString(36)}${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}

export function uniqueTitle(label = 'Document'): string {
  return `${label} ${uniqueSegment()}`;
}

export function createTestUser(label = 'user'): TestUser {
  const segment = uniqueSegment();
  return {
    name: `${label} ${segment}`.trim(),
    email: `e2e-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${segment}@example.com`,
    password: 'E2e-Password-123!',
  };
}

export function authHeaders(accessToken: string): Record<string, string> {
  return { Authorization: `Bearer ${accessToken}` };
}

async function expectStatus(
  response: APIResponse,
  expected: number,
  operation: string
): Promise<void> {
  if (response.status() !== expected) {
    const body = await response.text();
    throw new Error(
      `${operation} failed with HTTP ${response.status()}: ${body || '<empty body>'}`
    );
  }
}

export async function registerUser(
  request: APIRequestContext,
  user: TestUser
): Promise<RegisteredTestUser> {
  const response = await request.post(`${API_BASE_URL}/api/auth/register`, {
    data: user,
  });
  await expectStatus(response, 201, 'Registering a test user');

  const body = await response.json();
  return {
    ...user,
    id: body.data.user.id,
    accessToken: body.data.accessToken,
  };
}

export async function createDocument(
  request: APIRequestContext,
  accessToken: string,
  title: string
): Promise<ApiDocument> {
  const response = await request.post(`${API_BASE_URL}/api/documents`, {
    headers: authHeaders(accessToken),
    data: { title },
  });
  await expectStatus(response, 201, 'Creating a test document');

  const body = await response.json();
  const document = body.data.document as ApiDocument;
  return {
    ...document,
    userRole: document.userRole ?? 'OWNER',
  };
}

export async function addDocumentMember(
  request: APIRequestContext,
  accessToken: string,
  documentId: string,
  email: string,
  role: Exclude<TestRole, 'OWNER'> = 'EDITOR'
): Promise<ApiMember> {
  const response = await request.post(
    `${API_BASE_URL}/api/documents/${documentId}/share`,
    {
      headers: authHeaders(accessToken),
      data: { email, role },
    }
  );
  await expectStatus(response, 201, 'Sharing a test document');

  const body = await response.json();
  return body.data.member as ApiMember;
}

export async function getDocument(
  request: APIRequestContext,
  accessToken: string,
  documentId: string
): Promise<ApiDocument> {
  const response = await request.get(
    `${API_BASE_URL}/api/documents/${documentId}`,
    { headers: authHeaders(accessToken) }
  );
  await expectStatus(response, 200, 'Fetching a test document');

  const body = await response.json();
  return body.data.document as ApiDocument;
}

/**
 * Wait until the server-side plain-text snapshot contains the expected text.
 * The snapshot is written by the same transaction that persists the Yjs state,
 * so this is a reliable signal that autosave completed.
 */
export async function waitForDocumentContent(
  request: APIRequestContext,
  accessToken: string,
  documentId: string,
  expectedText: string,
  timeout = 20_000
): Promise<void> {
  await expect
    .poll(
      async () => {
        const response = await request.get(
          `${API_BASE_URL}/api/documents/${documentId}`,
          { headers: authHeaders(accessToken) }
        );
        if (!response.ok()) return '';

        const body = await response.json();
        return (body.data?.document?.content ?? '') as string;
      },
      {
        message: `Expected document ${documentId} content to contain "${expectedText}"`,
        timeout,
        intervals: [500, 1000, 2000],
      }
    )
    .toContain(expectedText);
}

/**
 * Wait until the server-side snapshot no longer contains the given text.
 * Used to verify that a revision restore replaced the live content.
 */
export async function waitForDocumentContentNotToContain(
  request: APIRequestContext,
  accessToken: string,
  documentId: string,
  unexpectedText: string,
  timeout = 20_000
): Promise<void> {
  await expect
    .poll(
      async () => {
        const response = await request.get(
          `${API_BASE_URL}/api/documents/${documentId}`,
          { headers: authHeaders(accessToken) }
        );
        if (!response.ok()) return unexpectedText;

        const body = await response.json();
        return (body.data?.document?.content ?? '') as string;
      },
      {
        message: `Expected document ${documentId} content not to contain "${unexpectedText}"`,
        timeout,
        intervals: [500, 1000, 2000],
      }
    )
    .not.toContain(unexpectedText);
}

/**
 * Wait until a document's title is persisted.
 */
export async function waitForDocumentTitle(
  request: APIRequestContext,
  accessToken: string,
  documentId: string,
  expectedTitle: string,
  timeout = 20_000
): Promise<void> {
  await expect
    .poll(
      async () => {
        const response = await request.get(
          `${API_BASE_URL}/api/documents/${documentId}`,
          { headers: authHeaders(accessToken) }
        );
        if (!response.ok()) return '';

        const body = await response.json();
        return (body.data?.document?.title ?? '') as string;
      },
      {
        message: `Expected document ${documentId} title to be "${expectedTitle}"`,
        timeout,
        intervals: [250, 500, 1000],
      }
    )
    .toBe(expectedTitle);
}
