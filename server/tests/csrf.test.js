/**
 * tests/csrf.test.js
 * Unit tests for the double-submit CSRF middleware.
 */

import { jest } from '@jest/globals';
import {
  generateCsrfToken,
  requireCsrf,
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
} from '../src/middleware/csrf.js';

function createResponse() {
  const res = {
    statusCode: 200,
    body: null,
  };

  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };

  return res;
}

function createRequest(cookieToken, headerToken) {
  return {
    cookies: cookieToken === undefined ? {} : { [CSRF_COOKIE_NAME]: cookieToken },
    get: (name) =>
      name.toLowerCase() === CSRF_HEADER_NAME ? headerToken : undefined,
  };
}

describe('CSRF double-submit middleware', () => {
  it('generates 64-character hex tokens', () => {
    const token = generateCsrfToken();
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(generateCsrfToken()).not.toBe(token);
  });

  it('allows a matching cookie and header', () => {
    const token = generateCsrfToken();
    const req = createRequest(token, token);
    const res = createResponse();
    const next = jest.fn();

    requireCsrf(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(200);
    expect(res.body).toBeNull();
  });

  it('rejects a missing cookie', () => {
    const token = generateCsrfToken();
    const res = createResponse();
    const next = jest.fn();

    requireCsrf(createRequest(undefined, token), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it('rejects a missing header', () => {
    const token = generateCsrfToken();
    const res = createResponse();
    const next = jest.fn();

    requireCsrf(createRequest(token, undefined), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(403);
  });

  it('rejects mismatched tokens of equal length', () => {
    const res = createResponse();
    const next = jest.fn();

    requireCsrf(createRequest('a'.repeat(64), 'b'.repeat(64)), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(403);
  });

  it('rejects mismatched tokens of different length', () => {
    const res = createResponse();
    const next = jest.fn();

    requireCsrf(createRequest('short', 'a'.repeat(64)), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(403);
  });
});
