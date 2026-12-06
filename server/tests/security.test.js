import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';
import { AUTH_COOKIE_NAME } from '../src/utils/cookies.js';

describe('Security Hardening: CSRF Protection and Auth Rate Limiting', () => {
  const createdEmails = [];

  afterAll(async () => {
    if (createdEmails.length > 0) {
      await prisma.user.deleteMany({
        where: { email: { in: createdEmails } },
      });
    }
    await prisma.$disconnect();
  });

  async function registerTempUser(tag) {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const email = `sec_${tag}_${suffix}@example.com`;
    createdEmails.push(email);

    const response = await request(app)
      .post('/api/auth/register')
      .set('Origin', env.clientOrigin)
      .send({
        username: `sec_${tag}_${suffix}`.slice(0, 30),
        email,
        password: 'Password123',
        displayName: `Sec ${tag}`,
      });

    return {
      email,
      cookie: response.headers['set-cookie'],
      response,
    };
  }

  describe('CSRF Protection', () => {
    it('accepts cookie-authenticated state-changing requests from a trusted Origin', async () => {
      const { cookie } = await registerTempUser('trusted');

      const response = await request(app)
        .post('/api/auth/logout')
        .set('Origin', env.clientOrigin)
        .set('Cookie', cookie);

      expect(response.status).toBe(200);
      expect(response.body.status).toBe('ok');
    });

    it('rejects state-changing requests from an untrusted Origin with 403', async () => {
      const response = await request(app)
        .post('/api/auth/logout')
        .set('Origin', 'https://untrusted.example.com')
        .set('Cookie', `${AUTH_COOKIE_NAME}=dummy-token`);

      expect(response.status).toBe(403);
      expect(response.body.status).toBe('error');
    });

    it('accepts trusted Referer as fallback when Origin is absent and rejects untrusted Referer', async () => {
      const { cookie } = await registerTempUser('referer');

      const trustedRes = await request(app)
        .post('/api/auth/logout')
        .set('Referer', `${env.clientOrigin}/account`)
        .set('Cookie', cookie);
      expect(trustedRes.status).toBe(200);

      const untrustedRes = await request(app)
        .post('/api/auth/logout')
        .set('Referer', 'https://evil.example.com/phish')
        .set('Cookie', cookie);
      expect(untrustedRes.status).toBe(403);
      expect(untrustedRes.body.message).toMatch(/CSRF/i);
    });

    it('rejects cookie-authenticated state-changing requests with missing Origin and Referer', async () => {
      const response = await request(app)
        .post('/api/auth/logout')
        .set('Cookie', `${AUTH_COOKIE_NAME}=some-session-token`);

      expect(response.status).toBe(403);
      expect(response.body.message).toMatch(/Missing Origin or Referer/i);
    });

    it('blocks simple form Content-Types as an additional safeguard', async () => {
      const response = await request(app)
        .post('/api/auth/logout')
        .set('Origin', env.clientOrigin)
        .set('Content-Type', 'multipart/form-data; boundary=---test')
        .send('-----test--');

      expect(response.status).toBe(415);
      expect(response.body.message).toMatch(/Unsupported Content-Type/i);
    });

    it('does not block safe GET requests even without Origin or Referer', async () => {
      const { cookie, email } = await registerTempUser('safeget');

      const healthRes = await request(app).get('/api/health');
      expect(healthRes.status).toBe(200);

      const meRes = await request(app)
        .get('/api/auth/me')
        .set('Cookie', cookie);
      expect(meRes.status).toBe(200);
      expect(meRes.body.data.user.email).toBe(email);
    });
  });

  describe('Authentication Rate Limiting', () => {
    it('returns HTTP 429 when POST /api/auth/login exceeds the rate limit', async () => {
      for (let i = 0; i < 10; i += 1) {
        const res = await request(app)
          .post('/api/auth/login')
          .set('Origin', env.clientOrigin)
          .send({
            email: 'rate_limit_test@example.com',
            password: 'WrongPassword123',
          });
        expect(res.status).toBe(401);
      }

      const blocked = await request(app)
        .post('/api/auth/login')
        .set('Origin', env.clientOrigin)
        .send({
          email: 'rate_limit_test@example.com',
          password: 'WrongPassword123',
        });

      expect(blocked.status).toBe(429);
      expect(blocked.body).toEqual({
        status: 'error',
        message: expect.stringMatching(/too many login attempts/i),
      });
    });

    it('returns HTTP 429 when POST /api/auth/register exceeds the rate limit', async () => {
      // 3 registrations were already made in the CSRF tests above, so send enough
      // invalid requests (no DB writes) to cross the 15-request window limit.
      let lastStatus = 400;
      let blockedBody = null;

      for (let i = 0; i < 16; i += 1) {
        const res = await request(app)
          .post('/api/auth/register')
          .set('Origin', env.clientOrigin)
          .send({ username: 'x', email: 'bad', password: '123' });

        lastStatus = res.status;
        if (res.status === 429) {
          blockedBody = res.body;
          break;
        }
      }

      expect(lastStatus).toBe(429);
      expect(blockedBody).toEqual({
        status: 'error',
        message: expect.stringMatching(/too many registration attempts/i),
      });
    });
  });
});
