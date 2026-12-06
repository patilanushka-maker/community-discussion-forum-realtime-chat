import request from 'supertest';
import app from '../src/app.js';
import { env, loadEnv } from '../src/config/env.js';

describe('GET /api/health', () => {
  it('returns 200 with a consistent JSON health payload', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.body).toEqual({
      status: 'ok',
      message: 'Server is healthy',
      data: {
        service: 'community-forum-server',
        environment: env.nodeEnv,
        timestamp: expect.any(String),
        uptime: expect.any(Number),
      },
    });
  });

  it('allows requests from the configured CLIENT_ORIGIN', async () => {
    const response = await request(app)
      .get('/api/health')
      .set('Origin', env.clientOrigin);

    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBe(
      env.clientOrigin
    );
  });

  it('blocks requests from an unauthorized origin with 403', async () => {
    const response = await request(app)
      .get('/api/health')
      .set('Origin', 'https://untrusted.example.com');

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      status: 'error',
      message: expect.stringMatching(/CORS policy blocked origin/i),
    });
  });
});

describe('Error and 404 middleware', () => {
  it('returns 404 JSON for unknown routes', async () => {
    const response = await request(app).get('/api/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      status: 'error',
      message: 'Route not found: GET /api/does-not-exist',
    });
  });

  it('returns 400 JSON for malformed JSON payloads', async () => {
    const response = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      status: 'error',
      message: 'Invalid JSON payload in request body',
    });
  });
});

describe('Environment validation', () => {
  it('rejects invalid PORT values', () => {
    expect(() => loadEnv({ NODE_ENV: 'development', PORT: 'abc' })).toThrow(
      /Invalid PORT/i
    );
  });

  it('requires CLIENT_ORIGIN in production', () => {
    expect(() => loadEnv({ NODE_ENV: 'production', PORT: '5000' })).toThrow(
      /CLIENT_ORIGIN/i
    );
  });
});
