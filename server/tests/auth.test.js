/**
 * tests/auth.test.js
 * Authentication endpoint tests using supertest + jest.
 */

import request from 'supertest';
import { app } from '../src/app.js';
import { hashRefreshToken } from '../src/utils/hash.js';
import { generateRefreshToken, verifyRefreshToken } from '../src/utils/jwt.js';
import { createTestUser, prisma } from './setup.js';

/**
 * Return the raw Set-Cookie headers from a response.
 * @param {import('supertest').Response} res
 * @returns {string[]}
 */
function getSetCookies(res) {
  return res.headers['set-cookie'] ?? [];
}

/**
 * Read a cookie value from Set-Cookie headers.
 * @param {string[]} setCookies
 * @param {string} name
 * @returns {string | undefined}
 */
function getCookieValue(setCookies, name) {
  const header = setCookies.find((cookie) => cookie.startsWith(`${name}=`));
  if (!header) return undefined;
  return decodeURIComponent(header.slice(name.length + 1).split(';')[0]);
}

/**
 * Build a Cookie request header from Set-Cookie headers.
 * @param {string[]} setCookies
 * @returns {string}
 */
function toCookieHeader(setCookies) {
  return setCookies.map((cookie) => cookie.split(';')[0]).join('; ');
}

/**
 * Extract the raw JWT from a signed cookie value (`s:<jwt>.<signature>`).
 * @param {string | undefined} signedValue
 * @returns {string}
 */
function unsignCookieValue(signedValue) {
  if (!signedValue || !signedValue.startsWith('s:')) {
    throw new Error(`Expected a signed cookie, got: ${signedValue}`);
  }
  return signedValue.slice(2, signedValue.lastIndexOf('.'));
}

describe('Refresh token generation', () => {
  it('assigns a unique jti so tokens issued in the same second differ', () => {
    const payload = { id: 'user-1', email: 'refresh-jti@example.com' };
    const first = generateRefreshToken(payload);
    const second = generateRefreshToken(payload);

    expect(first).not.toBe(second);
    expect(verifyRefreshToken(first).jti).toBeDefined();
    expect(verifyRefreshToken(second).jti).not.toBe(
      verifyRefreshToken(first).jti
    );
  });
});

describe('POST /api/auth/register', () => {
  const validPayload = {
    name: 'Alice',
    email: 'alice@example.com',
    password: 'SecurePass123',
  };

  it('registers a new user successfully', async () => {
    const res = await request(app).post('/api/auth/register').send(validPayload);

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe('alice@example.com');
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
    expect(res.body.data.accessToken).toBeDefined();
    // Refresh and CSRF tokens should be set as cookies
    const cookies = getSetCookies(res);
    expect(getCookieValue(cookies, 'refreshToken')).toBeDefined();
    expect(getCookieValue(cookies, 'csrfToken')).toMatch(/^[a-f0-9]{64}$/);
  });

  it('returns 409 for duplicate email', async () => {
    await request(app).post('/api/auth/register').send(validPayload);
    const res = await request(app).post('/api/auth/register').send(validPayload);

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
  });

  it('returns 400 for missing name', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'bob@example.com', password: 'SecurePass123' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errors).toBeDefined();
  });

  it('returns 400 for invalid email', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Bob', email: 'not-an-email', password: 'SecurePass123' });

    expect(res.status).toBe(400);
    expect(res.body.errors).toHaveProperty('email');
  });

  it('returns 400 for password shorter than 8 characters', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Bob', email: 'bob@example.com', password: 'short' });

    expect(res.status).toBe(400);
    expect(res.body.errors).toHaveProperty('password');
  });
});

describe('POST /api/auth/login', () => {
  beforeEach(async () => {
    await createTestUser({ email: 'login-test@example.com', password: 'MyPassword123' });
  });

  it('logs in with correct credentials', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'login-test@example.com', password: 'MyPassword123' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.user.email).toBe('login-test@example.com');
    const cookies = getSetCookies(res);
    expect(getCookieValue(cookies, 'refreshToken')).toBeDefined();
    expect(getCookieValue(cookies, 'csrfToken')).toMatch(/^[a-f0-9]{64}$/);
  });

  it('returns 401 for wrong password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'login-test@example.com', password: 'WrongPassword' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('returns 401 for non-existent email', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'SomePassword123' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('returns 400 for missing email', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ password: 'SomePassword123' });

    expect(res.status).toBe(400);
  });
});

describe('GET /api/auth/me', () => {
  it('returns user profile with valid token', async () => {
    const { token, user } = await createTestUser();

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe(user.email);
    expect(res.body.data).not.toHaveProperty('passwordHash');
  });

  it('returns 401 without token', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('returns 401 with malformed token', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer this.is.not.valid');

    expect(res.status).toBe(401);
  });

  it('returns 401 with wrong scheme', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Basic somebase64==');

    expect(res.status).toBe(401);
  });
});

describe('POST /api/auth/refresh', () => {
  async function loginAndGetCookies(email = 'refresh-test@example.com') {
    const { password } = await createTestUser({ email, password: 'RefreshPass123' });
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email, password });

    return getSetCookies(loginRes);
  }

  it('issues new tokens with a valid refresh cookie and CSRF header', async () => {
    const cookies = await loginAndGetCookies();
    const csrfToken = getCookieValue(cookies, 'csrfToken');

    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', toCookieHeader(cookies))
      .set('X-CSRF-Token', csrfToken);

    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeDefined();
    // Refresh and CSRF tokens rotate on every refresh.
    const rotatedCookies = getSetCookies(res);
    expect(getCookieValue(rotatedCookies, 'refreshToken')).toBeDefined();
    expect(getCookieValue(rotatedCookies, 'csrfToken')).not.toBe(csrfToken);
  });

  it('rejects a refresh request without a CSRF header', async () => {
    const cookies = await loginAndGetCookies();

    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', toCookieHeader(cookies));

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it('rejects a refresh request with a mismatched CSRF token', async () => {
    const cookies = await loginAndGetCookies();

    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', toCookieHeader(cookies))
      .set('X-CSRF-Token', 'f'.repeat(64));

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it('rotates immediately after login without a token collision', async () => {
    const cookies = await loginAndGetCookies('refresh-immediate@example.com');
    const csrfToken = getCookieValue(cookies, 'csrfToken');

    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', toCookieHeader(cookies))
      .set('X-CSRF-Token', csrfToken);

    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeDefined();
  });

  it('rejects a replayed refresh token after rotation', async () => {
    const cookies = await loginAndGetCookies();
    const csrfToken = getCookieValue(cookies, 'csrfToken');

    const first = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', toCookieHeader(cookies))
      .set('X-CSRF-Token', csrfToken);
    expect(first.status).toBe(200);

    const replay = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', toCookieHeader(cookies))
      .set('X-CSRF-Token', csrfToken);

    expect(replay.status).toBe(401);
  });

  it('returns 403 without refresh cookie (CSRF check runs first)', async () => {
    const res = await request(app).post('/api/auth/refresh');
    expect(res.status).toBe(403);
  });

  it('stores only a keyed hash of the refresh token', async () => {
    const cookies = await loginAndGetCookies('refresh-hash@example.com');
    const rawToken = unsignCookieValue(getCookieValue(cookies, 'refreshToken'));

    const stored = await prisma.refreshToken.findFirst({
      where: { user: { email: 'refresh-hash@example.com' } },
    });

    expect(stored).not.toBeNull();
    expect(stored.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(stored.tokenHash).not.toBe(rawToken);
    expect(stored.tokenHash).toBe(hashRefreshToken(rawToken));
  });
});

describe('POST /api/auth/logout', () => {
  it('clears both auth cookies and revokes the refresh token', async () => {
    const { password } = await createTestUser({
      email: 'logout-test@example.com',
      password: 'LogoutPass123',
    });
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'logout-test@example.com', password });

    const cookies = getSetCookies(loginRes);
    const csrfToken = getCookieValue(cookies, 'csrfToken');

    const res = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', toCookieHeader(cookies))
      .set('X-CSRF-Token', csrfToken);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const clearedCookies = getSetCookies(res);
    expect(clearedCookies.some((cookie) => /^refreshToken=;/.test(cookie))).toBe(true);
    expect(clearedCookies.some((cookie) => /^csrfToken=;/.test(cookie))).toBe(true);

    const stored = await prisma.refreshToken.findFirst({
      where: { user: { email: 'logout-test@example.com' } },
    });
    expect(stored.revoked).toBe(true);
  });

  it('rejects logout without a CSRF header', async () => {
    const { password } = await createTestUser({
      email: 'logout-csrf@example.com',
      password: 'LogoutPass123',
    });
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'logout-csrf@example.com', password });

    const res = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', toCookieHeader(getSetCookies(loginRes)));

    expect(res.status).toBe(403);
  });
});
