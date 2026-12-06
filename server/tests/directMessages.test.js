import http from 'node:http';
import { jest } from '@jest/globals';
import { io as createClient } from 'socket.io-client';
import request from 'supertest';
import app from '../src/app.js';
import { USER_ROLES, USER_STATUSES } from '../src/config/constants.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';
import { createSocketServer } from '../src/sockets/index.js';

describe('Direct Messaging Backend (REST + Socket.IO)', () => {
  let httpServer;
  let ioServer;
  let serverUrl;

  const createdUserEmails = [];
  const createdConversationIds = [];
  const activeClients = [];

  let userA;
  let userACookie;
  let userARawCookies;
  let userB;
  let userBCookie;
  let userBRawCookies;
  let userC;
  let userCCookie;
  let userCRawCookies;

  beforeAll(async () => {
    httpServer = http.createServer(app);
    ioServer = createSocketServer(httpServer, app);

    await new Promise((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        const { port } = httpServer.address();
        serverUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });

    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;

    async function registerUser(tag) {
      const res = await request(app)
        .post('/api/auth/register')
        .set('Origin', env.clientOrigin)
        .send({
          username: `dm_${tag}_${suffix}`.slice(0, 30),
          email: `dm_${tag}_${suffix}@example.com`,
          password: 'Password123',
          displayName: `DM User ${tag}`,
        });
      createdUserEmails.push(res.body.data.user.email);
      return {
        user: res.body.data.user,
        cookie: res.headers['set-cookie'][0].split(';')[0],
        rawCookies: res.headers['set-cookie'],
      };
    }

    const a = await registerUser('a');
    userA = a.user;
    userACookie = a.cookie;
    userARawCookies = a.rawCookies;

    const b = await registerUser('b');
    userB = b.user;
    userBCookie = b.cookie;
    userBRawCookies = b.rawCookies;

    const c = await registerUser('c');
    userC = c.user;
    userCCookie = c.cookie;
    userCRawCookies = c.rawCookies;
  });

  afterEach(() => {
    while (activeClients.length > 0) {
      const client = activeClients.pop();
      client.disconnect();
    }
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    app.set('io', null);

    if (createdConversationIds.length > 0) {
      await prisma.conversation.deleteMany({
        where: { id: { in: createdConversationIds } },
      });
    }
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

  async function connectAuthenticated(cookie) {
    const client = createClient(serverUrl, {
      transports: ['websocket'],
      reconnection: false,
      extraHeaders: {
        Cookie: cookie,
        Origin: env.clientOrigin,
      },
    });
    activeClients.push(client);

    await new Promise((resolve, reject) => {
      client.once('connect', resolve);
      client.once('connect_error', reject);
    });

    return client;
  }

  function emitWithAck(socket, event, payload) {
    return new Promise((resolve) => {
      socket.emit(event, payload, resolve);
    });
  }

  describe('Conversation REST APIs', () => {
    it('rejects unauthenticated requests on all conversation endpoints with 401', async () => {
      expect(
        (
          await request(app)
            .post('/api/chat/conversations')
            .set('Origin', env.clientOrigin)
            .send({ recipientId: userB.id })
        ).status
      ).toBe(401);
      expect((await request(app).get('/api/chat/conversations')).status).toBe(
        401
      );
      expect(
        (await request(app).get('/api/chat/conversations/1/messages')).status
      ).toBe(401);
      expect((await request(app).get('/api/chat/users')).status).toBe(401);
    });

    it('rejects self-conversations and invalid or missing recipients', async () => {
      const selfRes = await request(app)
        .post('/api/chat/conversations')
        .set('Origin', env.clientOrigin)
        .set('Cookie', userARawCookies)
        .send({ recipientId: userA.id });
      expect(selfRes.status).toBe(400);
      expect(selfRes.body.message).toMatch(/yourself/i);

      const invalidRes = await request(app)
        .post('/api/chat/conversations')
        .set('Origin', env.clientOrigin)
        .set('Cookie', userARawCookies)
        .send({ recipientId: 'bad-id' });
      expect(invalidRes.status).toBe(400);

      const missingRes = await request(app)
        .post('/api/chat/conversations')
        .set('Origin', env.clientOrigin)
        .set('Cookie', userARawCookies)
        .send({ recipientId: 999999 });
      expect(missingRes.status).toBe(404);
    });

    it('starts a conversation, prevents duplicates across both directions, and isolates listings', async () => {
      const createRes = await request(app)
        .post('/api/chat/conversations')
        .set('Origin', env.clientOrigin)
        .set('Cookie', userARawCookies)
        .send({ recipientId: userB.id, senderId: userC.id });

      expect(createRes.status).toBe(201);
      const conv = createRes.body.data.conversation;
      createdConversationIds.push(conv.id);

      expect(conv.otherParticipant).toMatchObject({
        id: userB.id,
        username: userB.username,
        displayName: userB.displayName,
      });
      expect(conv.otherParticipant.email).toBeUndefined();
      expect(conv.otherParticipant.passwordHash).toBeUndefined();

      // Calling again in reverse (B -> A) returns the exact same conversation (no duplicate)
      const existingRes = await request(app)
        .post('/api/chat/conversations')
        .set('Origin', env.clientOrigin)
        .set('Cookie', userBRawCookies)
        .send({ recipientId: userA.id });

      expect(existingRes.status).toBe(200);
      expect(existingRes.body.data.conversation.id).toBe(conv.id);
      expect(existingRes.body.data.conversation.otherParticipant.id).toBe(
        userA.id
      );

      // User A sees the conversation; unrelated User C does not
      const listA = await request(app)
        .get('/api/chat/conversations')
        .set('Cookie', userARawCookies);
      expect(listA.body.data.conversations.some((c) => c.id === conv.id)).toBe(
        true
      );

      const listC = await request(app)
        .get('/api/chat/conversations')
        .set('Cookie', userCRawCookies);
      expect(listC.body.data.conversations.some((c) => c.id === conv.id)).toBe(
        false
      );

      // GET /api/chat/users excludes current user and private fields, and supports search
      const usersRes = await request(app)
        .get(`/api/chat/users?search=${encodeURIComponent(userB.username)}`)
        .set('Cookie', userARawCookies);
      expect(usersRes.status).toBe(200);
      expect(usersRes.body.data.users.some((u) => u.id === userB.id)).toBe(
        true
      );
      expect(usersRes.body.data.users.some((u) => u.id === userA.id)).toBe(
        false
      );
      expect(usersRes.body.data.users[0].email).toBeUndefined();
      expect(usersRes.body.data.users[0].passwordHash).toBeUndefined();

      // Empty/whitespace search handled safely; oversized search & limit rejected
      const emptySearch = await request(app)
        .get('/api/chat/users?search=%20%20%20&limit=2')
        .set('Cookie', userARawCookies);
      expect(emptySearch.status).toBe(200);
      expect(emptySearch.body.data.users.length).toBeLessThanOrEqual(2);

      const longSearch = await request(app)
        .get(`/api/chat/users?search=${'a'.repeat(51)}`)
        .set('Cookie', userARawCookies);
      expect(longSearch.status).toBe(400);

      const badUserLimit = await request(app)
        .get('/api/chat/users?limit=26')
        .set('Cookie', userARawCookies);
      expect(badUserLimit.status).toBe(400);
    });
  });

  describe('Real-time direct messaging, privacy, multi-socket, and history', () => {
    it('enforces room membership, prevents spoofing/leakage, supports multi-socket delivery, and paginates history', async () => {
      const convRes = await request(app)
        .post('/api/chat/conversations')
        .set('Origin', env.clientOrigin)
        .set('Cookie', userARawCookies)
        .send({ recipientId: userB.id });
      const convId = convRes.body.data.conversation.id;

      const socketA = await connectAuthenticated(userACookie);
      const socketB1 = await connectAuthenticated(userBCookie);
      const socketB2 = await connectAuthenticated(userBCookie);
      const socketC = await connectAuthenticated(userCCookie);

      // Non-member C cannot join conversation room or send messages
      const cJoin = await emitWithAck(socketC, 'conversation:join', {
        conversationId: convId,
      });
      expect(cJoin).toEqual({
        status: 'error',
        message: 'Conversation membership required',
      });

      const cSend = await emitWithAck(socketC, 'direct-message:send', {
        conversationId: convId,
        content: 'Intruder DM',
      });
      expect(cSend).toEqual({
        status: 'error',
        message: 'Conversation membership required',
      });

      // Authorized members A and B (2 sockets) join room
      expect(
        (
          await emitWithAck(socketA, 'conversation:join', {
            conversationId: convId,
          })
        ).status
      ).toBe('ok');
      expect(
        (
          await emitWithAck(socketB1, 'conversation:join', {
            conversationId: convId,
          })
        ).status
      ).toBe('ok');
      expect(
        (
          await emitWithAck(socketB2, 'conversation:join', {
            conversationId: convId,
          })
        ).status
      ).toBe('ok');

      let cReceived = false;
      socketC.on('direct-message:new', () => {
        cReceived = true;
      });

      const b1Promise = new Promise((r) =>
        socketB1.once('direct-message:new', r)
      );
      const b2Promise = new Promise((r) =>
        socketB2.once('direct-message:new', r)
      );

      // User A sends DM (spoofed senderId/role/channelId ignored)
      const sendAck = await emitWithAck(socketA, 'direct-message:send', {
        conversationId: convId,
        content: 'Private hello from A to B',
        senderId: userC.id,
        role: USER_ROLES.ADMIN,
        channelId: 1,
      });

      expect(sendAck.status).toBe('ok');
      const sentMsg = sendAck.data.message;
      expect(sentMsg.senderId).toBe(userA.id);
      expect(sentMsg.channelId).toBeNull();
      expect(sentMsg.conversationId).toBe(convId);
      expect(sentMsg.sender.email).toBeUndefined();
      expect(sentMsg.sender.passwordHash).toBeUndefined();

      const [rB1, rB2] = await Promise.all([b1Promise, b2Promise]);
      expect(rB1.message.id).toBe(sentMsg.id);
      expect(rB2.message.id).toBe(sentMsg.id);
      expect(cReceived).toBe(false);

      // Socket B2 leaves conversation room -> only B1 receives next message
      await emitWithAck(socketB2, 'conversation:leave', {
        conversationId: convId,
      });

      let b2ReceivedSecond = false;
      socketB2.on('direct-message:new', () => {
        b2ReceivedSecond = true;
      });
      const b1SecondPromise = new Promise((r) =>
        socketB1.once('direct-message:new', r)
      );

      const secondAck = await emitWithAck(socketA, 'direct-message:send', {
        conversationId: convId,
        content: 'Second chronological DM',
      });
      expect(secondAck.status).toBe('ok');
      await b1SecondPromise;
      await new Promise((r) => setTimeout(r, 40));
      expect(b2ReceivedSecond).toBe(false);

      // Non-member C cannot read message history
      const cHistory = await request(app)
        .get(`/api/chat/conversations/${convId}/messages`)
        .set('Cookie', userCRawCookies);
      expect(cHistory.status).toBe(403);

      // Member A reads paginated chronological history (no channel messages)
      const histRes = await request(app)
        .get(`/api/chat/conversations/${convId}/messages?page=1&limit=10`)
        .set('Cookie', userARawCookies);
      expect(histRes.status).toBe(200);
      expect(histRes.body.data.messages.map((m) => m.content)).toEqual([
        'Private hello from A to B',
        'Second chronological DM',
      ]);
      expect(
        histRes.body.data.messages.every((m) => m.channelId === null)
      ).toBe(true);

      // Latest message appears on GET /api/chat/conversations
      const convList = await request(app)
        .get('/api/chat/conversations')
        .set('Cookie', userARawCookies);
      const found = convList.body.data.conversations.find(
        (c) => c.id === convId
      );
      expect(found.lastMessage.content).toBe('Second chronological DM');

      // Limit > 50 rejected
      const badLimit = await request(app)
        .get(`/api/chat/conversations/${convId}/messages?limit=51`)
        .set('Cookie', userARawCookies);
      expect(badLimit.status).toBe(400);
    });

    it('rejects empty/oversized DMs, does not broadcast on DB failure, and blocks suspended accounts', async () => {
      const convRes = await request(app)
        .post('/api/chat/conversations')
        .set('Origin', env.clientOrigin)
        .set('Cookie', userARawCookies)
        .send({ recipientId: userB.id });
      const convId = convRes.body.data.conversation.id;

      const socketA = await connectAuthenticated(userACookie);
      const socketB = await connectAuthenticated(userBCookie);
      await emitWithAck(socketA, 'conversation:join', {
        conversationId: convId,
      });
      await emitWithAck(socketB, 'conversation:join', {
        conversationId: convId,
      });

      expect(
        await emitWithAck(socketA, 'direct-message:send', {
          conversationId: convId,
          content: '   ',
        })
      ).toEqual({ status: 'error', message: 'Message cannot be empty' });

      const oversized = await emitWithAck(socketA, 'direct-message:send', {
        conversationId: convId,
        content: 'z'.repeat(2001),
      });
      expect(oversized.status).toBe('error');
      expect(oversized.message).toMatch(/maximum length/i);

      // Simulated DB write failure must NOT broadcast
      let broadcastCount = 0;
      socketB.on('direct-message:new', () => {
        broadcastCount += 1;
      });
      jest
        .spyOn(prisma, '$transaction')
        .mockRejectedValueOnce(new Error('Simulated SQLite failure'));

      const dbFail = await emitWithAck(socketA, 'direct-message:send', {
        conversationId: convId,
        content: 'Should not broadcast',
      });
      expect(dbFail).toEqual({
        status: 'error',
        message: 'Failed to send direct message',
      });
      await new Promise((r) => setTimeout(r, 40));
      expect(broadcastCount).toBe(0);

      // Suspend User B mid-session -> cannot send AND does not receive broadcast
      const bDisconnectPromise = new Promise((r) =>
        socketB.once('disconnect', r)
      );
      await prisma.user.update({
        where: { id: userB.id },
        data: { status: USER_STATUSES.SUSPENDED },
      });

      try {
        const suspendedSend = await emitWithAck(socketB, 'direct-message:send', {
          conversationId: convId,
          content: 'Message while suspended',
        });
        expect(suspendedSend).toEqual({
          status: 'error',
          message: 'Account is inactive',
        });

        const aSendAfterB = await emitWithAck(socketA, 'direct-message:send', {
          conversationId: convId,
          content: 'Message after B suspended',
        });
        expect(aSendAfterB.status).toBe('ok');

        await bDisconnectPromise;
        expect(broadcastCount).toBe(0);
      } finally {
        await prisma.user.update({
          where: { id: userB.id },
          data: { status: USER_STATUSES.ACTIVE },
        });
      }
    });
  });
});
