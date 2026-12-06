import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../src/app.js';
import { USER_ROLES, USER_STATUSES } from '../src/config/constants.js';
import { env, loadEnv } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';
import { AUTH_COOKIE_NAME } from '../src/utils/cookies.js';
import { hashPassword, verifyPassword } from '../src/utils/password.js';

describe('Authentication module', () => {
  const createdEmails = [];

  afterAll(async () => {
    if (createdEmails.length > 0) {
      await prisma.user.deleteMany({
        where: { email: { in: createdEmails } },
      });
    }
    await prisma.$disconnect();
  });

  function uniqueUser(tag) {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const email = `auth_${tag}_${suffix}@example.com`;
    createdEmails.push(email);
    return {
      username: `auth_${tag}_${suffix}`.slice(0, 30),
      email,
      password: 'Password123',
      displayName: `Test ${tag}`,
    };
  }

  describe('Password hashing utility', () => {
    it('hashes passwords with unique random salts and verifies timing-safely', async () => {
      const hash1 = await hashPassword('SecretPass123');
      const hash2 = await hashPassword('SecretPass123');

      expect(hash1).toMatch(/^scrypt:[0-9a-f]+:[0-9a-f]+$/);
      expect(hash1).not.toBe(hash2);
      expect(hash1).not.toContain('SecretPass123');

      await expect(verifyPassword('SecretPass123', hash1)).resolves.toBe(true);
      await expect(verifyPassword('WrongPass123', hash1)).resolves.toBe(false);
    });
  });

  describe('POST /api/auth/register', () => {
    it('registers a new user, stores only hashed password, and sets HttpOnly cookie', async () => {
      const userData = uniqueUser('reg');

      const response = await request(app)
        .post('/api/auth/register')
        .send(userData);

      expect(response.status).toBe(201);
      expect(response.body.status).toBe('ok');
      expect(response.body.data.user).toMatchObject({
        username: userData.username,
        email: userData.email,
        displayName: userData.displayName,
        role: USER_ROLES.MEMBER,
        status: USER_STATUSES.ACTIVE,
      });
      expect(response.body.data.user.passwordHash).toBeUndefined();

      const setCookie = response.headers['set-cookie']?.[0] || '';
      expect(setCookie).toContain(`${AUTH_COOKIE_NAME}=`);
      expect(setCookie).toMatch(/HttpOnly/i);
      expect(setCookie).toMatch(/SameSite=Lax/i);

      const dbUser = await prisma.user.findUnique({
        where: { email: userData.email },
      });
      expect(dbUser.passwordHash).toMatch(/^scrypt:/);
      expect(dbUser.passwordHash).not.toBe(userData.password);
    });

    it('rejects duplicate email with 409', async () => {
      const userData = uniqueUser('dupemail');
      await request(app).post('/api/auth/register').send(userData);

      const second = {
        ...userData,
        username: `${userData.username.slice(0, 26)}_2`,
      };
      const response = await request(app)
        .post('/api/auth/register')
        .send(second);

      expect(response.status).toBe(409);
      expect(response.body.message).toMatch(/email/i);
    });

    it('rejects duplicate username with 409', async () => {
      const userData = uniqueUser('dupuser');
      await request(app).post('/api/auth/register').send(userData);

      const secondEmail = `other_${userData.email}`;
      createdEmails.push(secondEmail);

      const response = await request(app)
        .post('/api/auth/register')
        .send({ ...userData, email: secondEmail });

      expect(response.status).toBe(409);
      expect(response.body.message).toMatch(/username/i);
    });

    it('rejects invalid registration data with 400 and field errors', async () => {
      const response = await request(app).post('/api/auth/register').send({
        username: 'a!',
        email: 'not-an-email',
        password: 'short',
      });

      expect(response.status).toBe(400);
      expect(response.body.status).toBe('error');
      expect(response.body.errors).toHaveProperty('username');
      expect(response.body.errors).toHaveProperty('email');
      expect(response.body.errors).toHaveProperty('password');
    });

    it('prevents public role escalation even if ADMIN or MODERATOR is supplied', async () => {
      const userData = uniqueUser('escalate');

      const response = await request(app)
        .post('/api/auth/register')
        .send({
          ...userData,
          role: USER_ROLES.ADMIN,
          status: USER_STATUSES.BANNED,
        });

      expect(response.status).toBe(201);
      expect(response.body.data.user.role).toBe(USER_ROLES.MEMBER);
      expect(response.body.data.user.status).toBe(USER_STATUSES.ACTIVE);

      const dbUser = await prisma.user.findUnique({
        where: { email: userData.email },
      });
      expect(dbUser.role).toBe(USER_ROLES.MEMBER);
      expect(dbUser.status).toBe(USER_STATUSES.ACTIVE);
    });
  });

  describe('POST /api/auth/login', () => {
    it('logs in a valid active user and sets HttpOnly cookie', async () => {
      const userData = uniqueUser('login');
      await request(app).post('/api/auth/register').send(userData);

      const response = await request(app).post('/api/auth/login').send({
        email: userData.email,
        password: userData.password,
      });

      expect(response.status).toBe(200);
      expect(response.body.data.user.email).toBe(userData.email);
      expect(response.body.data.user.passwordHash).toBeUndefined();
      expect(response.headers['set-cookie']?.[0]).toContain(
        `${AUTH_COOKIE_NAME}=`
      );
    });

    it('rejects incorrect password with 401', async () => {
      const userData = uniqueUser('badpass');
      await request(app).post('/api/auth/register').send(userData);

      const response = await request(app).post('/api/auth/login').send({
        email: userData.email,
        password: 'WrongPassword999',
      });

      expect(response.status).toBe(401);
      expect(response.body.message).toMatch(/invalid email or password/i);
    });

    it('rejects unknown account with 401', async () => {
      const response = await request(app).post('/api/auth/login').send({
        email: 'nobody_here@example.com',
        password: 'Password123',
      });

      expect(response.status).toBe(401);
      expect(response.body.message).toMatch(/invalid email or password/i);
    });

    it('rejects inactive (suspended) account with 403', async () => {
      const userData = uniqueUser('inactive');
      await request(app).post('/api/auth/register').send(userData);
      await prisma.user.update({
        where: { email: userData.email },
        data: { status: USER_STATUSES.SUSPENDED },
      });

      const response = await request(app).post('/api/auth/login').send({
        email: userData.email,
        password: userData.password,
      });

      expect(response.status).toBe(403);
      expect(response.body.message).toMatch(/not active/i);
    });
  });

  describe('Protected endpoint GET /api/auth/me & logout', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const response = await request(app).get('/api/auth/me');
      expect(response.status).toBe(401);
    });

    it('rejects invalid JWT with 401', async () => {
      const response = await request(app)
        .get('/api/auth/me')
        .set('Cookie', `${AUTH_COOKIE_NAME}=invalid.jwt.token`);

      expect(response.status).toBe(401);
    });

    it('rejects expired JWT with 401', async () => {
      const expiredToken = jwt.sign({ sub: '1' }, env.jwtSecret, {
        expiresIn: '-10s',
      });

      const response = await request(app)
        .get('/api/auth/me')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${expiredToken}`);

      expect(response.status).toBe(401);
    });

    it('returns the current authenticated user for a valid JWT cookie', async () => {
      const userData = uniqueUser('me');
      const regResponse = await request(app)
        .post('/api/auth/register')
        .send(userData);
      const cookie = regResponse.headers['set-cookie'];

      const response = await request(app)
        .get('/api/auth/me')
        .set('Cookie', cookie);

      expect(response.status).toBe(200);
      expect(response.body.data.user.email).toBe(userData.email);
      expect(response.body.data.user.passwordHash).toBeUndefined();
    });

    it('clears the auth cookie on POST /api/auth/logout', async () => {
      const response = await request(app).post('/api/auth/logout');

      expect(response.status).toBe(200);
      const clearedCookie = response.headers['set-cookie']?.[0] || '';
      expect(clearedCookie).toContain(`${AUTH_COOKIE_NAME}=;`);
      expect(clearedCookie).toMatch(/Expires=Thu, 01 Jan 1970/i);
    });
  });

  describe('CSRF and JWT environment security', () => {
    it('blocks cross-site Referer on state-changing requests', async () => {
      const response = await request(app)
        .post('/api/auth/logout')
        .set('Referer', 'https://evil.example.com/attack');

      expect(response.status).toBe(403);
      expect(response.body.message).toMatch(/CSRF/i);
    });

    it('blocks simple form Content-Type on state-changing requests', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .send('email=test@example.com&password=Password123');

      expect(response.status).toBe(415);
    });

    it('requires JWT_SECRET of at least 32 characters during env validation', () => {
      expect(() =>
        loadEnv({ NODE_ENV: 'development', JWT_SECRET: '' })
      ).toThrow(/JWT_SECRET/i);

      expect(() =>
        loadEnv({ NODE_ENV: 'development', JWT_SECRET: 'too-short' })
      ).toThrow(/at least 32 characters/i);
    });
  });
});
