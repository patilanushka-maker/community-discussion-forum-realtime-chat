import http from 'node:http';
import jwt from 'jsonwebtoken';
import { io as createClient } from 'socket.io-client';
import request from 'supertest';
import app from '../src/app.js';
import { USER_ROLES, USER_STATUSES } from '../src/config/constants.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';
import { createSocketServer } from '../src/sockets/index.js';
import { AUTH_COOKIE_NAME } from '../src/utils/cookies.js';
import { signAuthToken } from '../src/utils/jwt.js';

describe('Socket.IO Backend Foundation', () => {
  let httpServer;
  let ioServer;
  let serverUrl;

  const createdUserEmails = [];
  const activeClients = [];

  let activeUser;
  let activeCookie;
  let inactiveUser;
  let inactiveToken;

  beforeAll(async () => {
    httpServer = http.createServer(app);
    ioServer = createSocketServer(httpServer);

    await new Promise((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        const { port } = httpServer.address();
        serverUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });

    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;

    const regActive = await request(app)
      .post('/api/auth/register')
      .set('Origin', env.clientOrigin)
      .send({
        username: `sock_act_${suffix}`.slice(0, 30),
        email: `sock_act_${suffix}@example.com`,
        password: 'Password123',
        displayName: 'Socket Active',
      });
    activeUser = regActive.body.data.user;
    activeCookie = regActive.headers['set-cookie'][0].split(';')[0];
    createdUserEmails.push(activeUser.email);

    const regInactive = await request(app)
      .post('/api/auth/register')
      .set('Origin', env.clientOrigin)
      .send({
        username: `sock_inact_${suffix}`.slice(0, 30),
        email: `sock_inact_${suffix}@example.com`,
        password: 'Password123',
        displayName: 'Socket Inactive',
      });
    inactiveUser = regInactive.body.data.user;
    createdUserEmails.push(inactiveUser.email);

    await prisma.user.update({
      where: { id: inactiveUser.id },
      data: { status: USER_STATUSES.SUSPENDED },
    });
    inactiveToken = signAuthToken(inactiveUser.id);
  });

  afterEach(() => {
    while (activeClients.length > 0) {
      const client = activeClients.pop();
      client.disconnect();
    }
  });

  afterAll(async () => {
    if (createdUserEmails.length > 0) {
      await prisma.user.deleteMany({
        where: { email: { in: createdUserEmails } },
      });
    }

    await new Promise((resolve) => {
      ioServer.close(() => {
        httpServer.close(() => resolve());
      });
    });

    await prisma.$disconnect();
  });

  function connectSocket({ cookie, origin = env.clientOrigin, auth } = {}) {
    const extraHeaders = {};
    if (cookie) {
      extraHeaders.Cookie = cookie;
    }
    if (origin) {
      extraHeaders.Origin = origin;
    }

    const client = createClient(serverUrl, {
      transports: ['websocket'],
      reconnection: false,
      extraHeaders,
      auth,
    });
    activeClients.push(client);
    return client;
  }

  it('accepts a valid authenticated connection, ignores client-supplied identity, and supports status ack', async () => {
    const client = connectSocket({
      cookie: activeCookie,
      auth: { userId: 999999, role: USER_ROLES.ADMIN },
    });

    const readyPayload = await new Promise((resolve, reject) => {
      client.once('connection:ready', resolve);
      client.once('connect_error', reject);
    });

    expect(readyPayload).toEqual({
      status: 'connected',
      user: {
        id: activeUser.id,
        username: activeUser.username,
        displayName: activeUser.displayName,
        avatarUrl: null,
        role: USER_ROLES.MEMBER,
      },
    });
    expect(readyPayload.user.passwordHash).toBeUndefined();
    expect(readyPayload.user.email).toBeUndefined();

    const ackPayload = await new Promise((resolve) => {
      client.emit('connection:status', resolve);
    });
    expect(ackPayload.status).toBe('connected');
    expect(ackPayload.user.id).toBe(activeUser.id);
  });

  it('rejects connections with a missing authentication cookie', async () => {
    const client = connectSocket();

    const error = await new Promise((resolve) => {
      client.once('connect_error', resolve);
    });
    expect(error.message).toMatch(/authentication required/i);
  });

  it('rejects connections with an invalid token', async () => {
    const client = connectSocket({
      cookie: `${AUTH_COOKIE_NAME}=not-a-valid-jwt`,
    });

    const error = await new Promise((resolve) => {
      client.once('connect_error', resolve);
    });
    expect(error.message).toMatch(/invalid or expired/i);
  });

  it('rejects connections with an expired token', async () => {
    const expiredToken = jwt.sign({ sub: String(activeUser.id) }, env.jwtSecret, {
      expiresIn: '-10s',
    });

    const client = connectSocket({
      cookie: `${AUTH_COOKIE_NAME}=${expiredToken}`,
    });

    const error = await new Promise((resolve) => {
      client.once('connect_error', resolve);
    });
    expect(error.message).toMatch(/invalid or expired/i);
  });

  it('rejects connections for an inactive (suspended) user', async () => {
    const client = connectSocket({
      cookie: `${AUTH_COOKIE_NAME}=${inactiveToken}`,
    });

    const error = await new Promise((resolve) => {
      client.once('connect_error', resolve);
    });
    expect(error.message).toMatch(/not active/i);
  });

  it('rejects connections for a non-existent user ID in a signed token', async () => {
    const ghostToken = signAuthToken(999999);
    const client = connectSocket({
      cookie: `${AUTH_COOKIE_NAME}=${ghostToken}`,
    });

    const error = await new Promise((resolve) => {
      client.once('connect_error', resolve);
    });
    expect(error.message).toMatch(/authentication required/i);
  });

  it('handles clean client disconnection on the server', async () => {
    const serverDisconnectPromise = new Promise((resolve) => {
      ioServer.once('connection', (serverSocket) => {
        serverSocket.once('disconnect', (reason) => resolve(reason));
      });
    });

    const client = connectSocket({ cookie: activeCookie });
    await new Promise((resolve, reject) => {
      client.once('connect', resolve);
      client.once('connect_error', reject);
    });

    client.disconnect();
    const reason = await serverDisconnectPromise;
    expect(typeof reason).toBe('string');
    expect(reason.length).toBeGreaterThan(0);
  });

  it('rejects connections from an untrusted origin', async () => {
    const client = connectSocket({
      cookie: activeCookie,
      origin: 'https://untrusted.example.com',
    });

    const error = await new Promise((resolve) => {
      client.once('connect_error', resolve);
    });
    expect(error).toBeDefined();
    expect(client.connected).toBe(false);
  });
});
