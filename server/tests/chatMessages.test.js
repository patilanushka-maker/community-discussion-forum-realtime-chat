import http from 'node:http';
import { jest } from '@jest/globals';
import { io as createClient } from 'socket.io-client';
import request from 'supertest';
import app from '../src/app.js';
import {
  CHANNEL_MEMBER_ROLES,
  USER_ROLES,
  USER_STATUSES,
} from '../src/config/constants.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';
import { createSocketServer } from '../src/sockets/index.js';

describe('Real-Time Channel Messaging (REST + Socket.IO)', () => {
  let httpServer;
  let ioServer;
  let serverUrl;

  const createdUserEmails = [];
  const createdChannelIds = [];
  const activeClients = [];

  let userA;
  let userACookie;
  let userB;
  let userBCookie;
  let userC;
  let userCCookie;
  let publicChannel;
  let privateChannel;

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

    async function registerUser(tag) {
      const res = await request(app)
        .post('/api/auth/register')
        .set('Origin', env.clientOrigin)
        .send({
          username: `msg_${tag}_${suffix}`.slice(0, 30),
          email: `msg_${tag}_${suffix}@example.com`,
          password: 'Password123',
          displayName: `Msg User ${tag}`,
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

    const b = await registerUser('b');
    userB = b.user;
    userBCookie = b.cookie;

    const c = await registerUser('c');
    userC = c.user;
    userCCookie = c.cookie;

    // Create dedicated test public channel (userA + userB are members; userC is not)
    publicChannel = await prisma.chatChannel.create({
      data: {
        name: `Test Public ${suffix}`,
        slug: `test-public-${suffix}`,
        description: 'Public channel for real-time messaging tests.',
        isPublic: true,
        createdById: userA.id,
        members: {
          create: [
            { userId: userA.id, role: CHANNEL_MEMBER_ROLES.OWNER },
            { userId: userB.id, role: CHANNEL_MEMBER_ROLES.MEMBER },
          ],
        },
      },
    });
    createdChannelIds.push(publicChannel.id);

    // Create dedicated test private channel (only userA is a member)
    privateChannel = await prisma.chatChannel.create({
      data: {
        name: `Test Private ${suffix}`,
        slug: `test-private-${suffix}`,
        description: 'Private channel for real-time messaging tests.',
        isPublic: false,
        createdById: userA.id,
        members: {
          create: [{ userId: userA.id, role: CHANNEL_MEMBER_ROLES.OWNER }],
        },
      },
    });
    createdChannelIds.push(privateChannel.id);
  });

  afterEach(() => {
    while (activeClients.length > 0) {
      const client = activeClients.pop();
      client.disconnect();
    }
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    if (createdChannelIds.length > 0) {
      await prisma.chatChannel.deleteMany({
        where: { id: { in: createdChannelIds } },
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

  describe('Channel room joining and leaving', () => {
    it('allows authenticated members to join and leave, and rejects non-members and guests', async () => {
      // Guest REST rejection
      const guestHistory = await request(app).get(
        `/api/chat/channels/${publicChannel.id}/messages`
      );
      expect(guestHistory.status).toBe(401);

      const socketA = await connectAuthenticated(userACookie);
      const socketC = await connectAuthenticated(userCCookie);

      // Member A joins public channel room
      const joinAck = await emitWithAck(socketA, 'channel:join', {
        channelId: publicChannel.id,
      });
      expect(joinAck).toEqual({
        status: 'ok',
        data: {
          channelId: publicChannel.id,
          room: `channel:${publicChannel.id}`,
        },
      });

      // Non-member C cannot join public or private channel rooms
      const nonMemberPublic = await emitWithAck(socketC, 'channel:join', {
        channelId: publicChannel.id,
      });
      expect(nonMemberPublic).toEqual({
        status: 'error',
        message: 'Channel membership required',
      });

      const nonMemberPrivate = await emitWithAck(socketC, 'channel:join', {
        channelId: privateChannel.id,
      });
      expect(nonMemberPrivate).toEqual({
        status: 'error',
        message: 'Channel membership required',
      });

      // Member A leaves room cleanly
      const leaveAck = await emitWithAck(socketA, 'channel:leave', {
        channelId: publicChannel.id,
      });
      expect(leaveAck.status).toBe('ok');
    });
  });

  describe('Real-time message:send, broadcasting, and persistence', () => {
    it('persists public channel messages, prevents sender spoofing, and broadcasts only to room members', async () => {
      const socketA = await connectAuthenticated(userACookie);
      const socketB = await connectAuthenticated(userBCookie);
      const socketC = await connectAuthenticated(userCCookie);

      await emitWithAck(socketA, 'channel:join', {
        channelId: publicChannel.id,
      });
      await emitWithAck(socketB, 'channel:join', {
        channelId: publicChannel.id,
      });

      let receivedByC = false;
      socketC.on('message:new', () => {
        receivedByC = true;
      });

      const broadcastToB = new Promise((resolve) => {
        socketB.once('message:new', resolve);
      });

      const sendAck = await emitWithAck(socketA, 'message:send', {
        channelId: publicChannel.id,
        content: 'Hello from public channel!',
        senderId: userB.id,
        role: USER_ROLES.ADMIN,
        conversationId: 1,
      });

      expect(sendAck.status).toBe('ok');
      const sentMsg = sendAck.data.message;
      expect(sentMsg.content).toBe('Hello from public channel!');
      expect(sentMsg.channelId).toBe(publicChannel.id);
      expect(sentMsg.conversationId).toBeNull();
      expect(sentMsg.senderId).toBe(userA.id);
      expect(sentMsg.sender.id).toBe(userA.id);
      expect(sentMsg.sender.email).toBeUndefined();
      expect(sentMsg.sender.passwordHash).toBeUndefined();

      const received = await broadcastToB;
      expect(received.message.id).toBe(sentMsg.id);
      expect(received.message.content).toBe('Hello from public channel!');
      expect(receivedByC).toBe(false);
    });

    it('allows private channel members to send messages and rejects non-members', async () => {
      const socketA = await connectAuthenticated(userACookie);
      const socketC = await connectAuthenticated(userCCookie);

      await emitWithAck(socketA, 'channel:join', {
        channelId: privateChannel.id,
      });

      const broadcastToA = new Promise((resolve) => {
        socketA.once('message:new', resolve);
      });

      const privAck = await emitWithAck(socketA, 'message:send', {
        channelId: privateChannel.id,
        content: 'Confidential private channel message',
      });
      expect(privAck.status).toBe('ok');
      expect(privAck.data.message.channelId).toBe(privateChannel.id);
      expect(privAck.data.message.conversationId).toBeNull();

      const received = await broadcastToA;
      expect(received.message.id).toBe(privAck.data.message.id);

      // Non-member C cannot send to private or public channel
      const nonMemberSend = await emitWithAck(socketC, 'message:send', {
        channelId: privateChannel.id,
        content: 'Unauthorized message',
      });
      expect(nonMemberSend).toEqual({
        status: 'error',
        message: 'Channel membership required',
      });
    });

    it('rejects empty messages, oversized messages, and does not broadcast on DB persistence failure', async () => {
      const socketA = await connectAuthenticated(userACookie);
      await emitWithAck(socketA, 'channel:join', {
        channelId: publicChannel.id,
      });

      let broadcastCount = 0;
      socketA.on('message:new', () => {
        broadcastCount += 1;
      });

      const emptyAck = await emitWithAck(socketA, 'message:send', {
        channelId: publicChannel.id,
        content: '   ',
      });
      expect(emptyAck).toEqual({
        status: 'error',
        message: 'Message cannot be empty',
      });

      const longAck = await emitWithAck(socketA, 'message:send', {
        channelId: publicChannel.id,
        content: 'x'.repeat(2001),
      });
      expect(longAck.status).toBe('error');
      expect(longAck.message).toMatch(/maximum length/i);

      // Simulate database write failure -> must NOT broadcast
      jest
        .spyOn(prisma.message, 'create')
        .mockRejectedValueOnce(new Error('Simulated SQLite write error'));

      const dbFailAck = await emitWithAck(socketA, 'message:send', {
        channelId: publicChannel.id,
        content: 'This message should fail to persist',
      });
      expect(dbFailAck).toEqual({
        status: 'error',
        message: 'Failed to send message',
      });

      await new Promise((r) => setTimeout(r, 50));
      expect(broadcastCount).toBe(0);
    });

    it('blocks an already-connected user from sending messages if suspended mid-session', async () => {
      const socketB = await connectAuthenticated(userBCookie);

      await prisma.user.update({
        where: { id: userB.id },
        data: { status: USER_STATUSES.SUSPENDED },
      });

      try {
        const suspendedAck = await emitWithAck(socketB, 'message:send', {
          channelId: publicChannel.id,
          content: 'Message after suspension',
        });
        expect(suspendedAck).toEqual({
          status: 'error',
          message: 'Account is inactive',
        });
      } finally {
        await prisma.user.update({
          where: { id: userB.id },
          data: { status: USER_STATUSES.ACTIVE },
        });
      }
    });
  });

  describe('GET /api/chat/channels/:channelId/messages (History & Pagination)', () => {
    it('enforces membership, returns chronological paginated messages, and excludes direct messages', async () => {
      // Send a second message so we can test pagination & chronological order
      const socketB = await connectAuthenticated(userBCookie);
      await emitWithAck(socketB, 'message:send', {
        channelId: publicChannel.id,
        content: 'Second chronological message',
      });

      // Non-member C rejected with 403
      const forbiddenHistory = await request(app)
        .get(`/api/chat/channels/${publicChannel.id}/messages`)
        .set('Cookie', userCCookie);
      expect(forbiddenHistory.status).toBe(403);

      // Member A retrieves chronological history
      const historyRes = await request(app)
        .get(`/api/chat/channels/${publicChannel.id}/messages?page=1&limit=10`)
        .set('Cookie', userACookie);
      expect(historyRes.status).toBe(200);
      const msgs = historyRes.body.data.messages;
      expect(msgs.length).toBe(2);
      expect(msgs[0].content).toBe('Hello from public channel!');
      expect(msgs[1].content).toBe('Second chronological message');
      expect(msgs.every((m) => m.conversationId === null)).toBe(true);
      expect(msgs[0].sender.email).toBeUndefined();
      expect(msgs[0].sender.passwordHash).toBeUndefined();

      // Pagination limit=1 returns latest message on page 1 and older on page 2
      const page1 = await request(app)
        .get(`/api/chat/channels/${publicChannel.id}/messages?page=1&limit=1`)
        .set('Cookie', userACookie);
      expect(page1.body.data.messages).toHaveLength(1);
      expect(page1.body.data.messages[0].content).toBe(
        'Second chronological message'
      );
      expect(page1.body.data.pagination).toEqual({
        page: 1,
        limit: 1,
        total: 2,
        totalPages: 2,
      });

      // Invalid limit rejected
      const badLimit = await request(app)
        .get(`/api/chat/channels/${publicChannel.id}/messages?limit=100`)
        .set('Cookie', userACookie);
      expect(badLimit.status).toBe(400);
    });
  });
});
