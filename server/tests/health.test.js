/**
 * tests/health.test.js
 * Liveness and readiness endpoint tests.
 */

import request from 'supertest';
import { app } from '../src/app.js';
import './setup.js';

describe('GET /health', () => {
  it('reports process liveness without requiring the database', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.uptimeSeconds).toBeGreaterThanOrEqual(0);
  });
});

describe('GET /health/ready', () => {
  it('reports readiness when the database responds', async () => {
    const res = await request(app).get('/health/ready');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.checks.database).toBe('up');
  });
});
