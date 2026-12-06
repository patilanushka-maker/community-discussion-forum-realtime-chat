import http from 'node:http';
import { io as createClient } from 'socket.io-client';
import request from 'supertest';
import app from '../src/app.js';
import {
  CHANNEL_MEMBER_ROLES,
  USER_STATUSES,
} from '../src/config/constants.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';
import { createSocketServer } from '../src/sockets/index.js';
import {
  disconnectUserSockets,
  getChannelRoomName,
} from '../src/sockets/roomManager.js';

describe('Socket Room Access Hardening (Phase 9.3.1)', () => {
  let httpServer;
  let ioServer;
  let serverUrl;

  const createdUserEmails = [];
  const createdChannelIds = [];
  const activeClients = [];

  let ownerA;
  let ownerACookie;
  let memberB;
  let memberBCookie;
  let memberBRawCookies;
  let memberC;
  let memberCCookie;
  let testChannel;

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
          username: `hrd_${tag}_${suffix}`.slice(0, 30),
          email: `hrd_${tag}_${suffix}@example.com`,
          password: 'Password123',
          displayName: `Hardening ${tag}`,
        });
      createdUserEmails.push(res.body.data.user.email);
      return {
        user: res.body.data.user,
        cookie: res.headers['set-cookie'][0].split(';')[0],
        rawCookies: res.headers['set-cookie'],
      };
    }

    const a = await registerUser('a');
    ownerA = a.user;
    ownerACookie = a.cookie;

    const b = await registerUser('b');
    memberB = b.user;
    memberBCookie = b.cookie;
    memberBRawCookies = b.rawCookies;

    const c = await registerUser('c');
    memberC = c.user;
    memberCCookie = c.cookie;

    testChannel = await prisma.chatChannel.create({
      data: {
        name: `Hardening Room ${suffix}`,
        slug: `hardening-room-${suffix}`,
        description: 'Channel for socket room eviction and suspension tests.',
        isPublic: true,
        createdById: ownerA.id,
        members: {
          create: [
            { userId: ownerA.id, role: CHANNEL_MEMBER_ROLES.OWNER },
            { userId: memberB.id, role: CHANNEL_MEMBER_ROLES.MEMBER },
            { userId: memberC.id, role: CHANNEL_MEMBER_ROLES.MEMBER },
          ],
        },
      },
    });
    createdChannelIds.push(testChannel.id);
  });

  afterEach(() => {
    while (activeClients.length > 0) {
      const client = activeClients.pop();
      client.disconnect();
    }
  });

  afterAll(async () => {
    app.set('io', null);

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

  it('evicts all active sockets of a user from the channel room on REST leave while authorized members still receive messages', async () => {
    const socketA = await connectAuthenticated(ownerACookie);
    // User B connects with TWO simultaneous sockets
    const socketB1 = await connectAuthenticated(memberBCookie);
    const socketB2 = await connectAuthenticated(memberBCookie);
    const socketC = await connectAuthenticated(memberCCookie);

    for (const sock of [socketA, socketB1, socketB2, socketC]) {
      const ack = await emitWithAck(sock, 'channel:join', {
        channelId: testChannel.id,
      });
      expect(ack.status).toBe('ok');
    }

    // User B leaves via REST API
    const leaveRes = await request(app)
      .delete(`/api/chat/channels/${testChannel.id}/leave`)
      .set('Origin', env.clientOrigin)
      .set('Cookie', memberBRawCookies);
    expect(leaveRes.status).toBe(200);
    expect(leaveRes.body.data.left).toBe(true);

    // Verify neither of User B's sockets remains in channel:<id>
    const roomSockets = await ioServer
      .in(getChannelRoomName(testChannel.id))
      .fetchSockets();
    const roomUserIds = roomSockets.map((s) => s.user?.id);
    expect(roomUserIds).not.toContain(memberB.id);
    expect(roomUserIds).toContain(ownerA.id);
    expect(roomUserIds).toContain(memberC.id);

    // Track whether User B receives subsequent messages on either socket
    let b1Received = false;
    let b2Received = false;
    socketB1.on('message:new', () => {
      b1Received = true;
    });
    socketB2.on('message:new', () => {
      b2Received = true;
    });

    const cReceivedPromise = new Promise((resolve) => {
      socketC.once('message:new', resolve);
    });

    const sendAck = await emitWithAck(socketA, 'message:send', {
      channelId: testChannel.id,
      content: 'Message sent after User B left via REST',
    });
    expect(sendAck.status).toBe('ok');

    const cReceived = await cReceivedPromise;
    expect(cReceived.message.content).toBe(
      'Message sent after User B left via REST'
    );

    await new Promise((r) => setTimeout(r, 50));
    expect(b1Received).toBe(false);
    expect(b2Received).toBe(false);
  });

  it('prevents a suspended user from receiving subsequent channel messages and disconnects their socket', async () => {
    const socketA = await connectAuthenticated(ownerACookie);
    const socketC = await connectAuthenticated(memberCCookie);

    await emitWithAck(socketA, 'channel:join', { channelId: testChannel.id });
    await emitWithAck(socketC, 'channel:join', { channelId: testChannel.id });

    let cReceivedAfterSuspension = false;
    socketC.on('message:new', () => {
      cReceivedAfterSuspension = true;
    });

    const cDisconnectedPromise = new Promise((resolve) => {
      socketC.once('disconnect', resolve);
    });

    // Suspend User C in the database while their socket is already in the room
    await prisma.user.update({
      where: { id: memberC.id },
      data: { status: USER_STATUSES.SUSPENDED },
    });

    try {
      const aReceivedPromise = new Promise((resolve) => {
        socketA.once('message:new', resolve);
      });

      const sendAck = await emitWithAck(socketA, 'message:send', {
        channelId: testChannel.id,
        content: 'Protected message after User C suspension',
      });
      expect(sendAck.status).toBe('ok');

      // Active owner A still receives the broadcast
      const aReceived = await aReceivedPromise;
      expect(aReceived.message.content).toBe(
        'Protected message after User C suspension'
      );

      // Suspended User C is disconnected and does NOT receive the message
      await cDisconnectedPromise;
      expect(cReceivedAfterSuspension).toBe(false);
      expect(socketC.connected).toBe(false);
    } finally {
      await prisma.user.update({
        where: { id: memberC.id },
        data: { status: USER_STATUSES.ACTIVE },
      });
    }
  });

  it('disconnects all active sockets of a user via disconnectUserSockets helper', async () => {
    const sock1 = await connectAuthenticated(memberCCookie);
    const sock2 = await connectAuthenticated(memberCCookie);

    const disc1 = new Promise((resolve) => sock1.once('disconnect', resolve));
    const disc2 = new Promise((resolve) => sock2.once('disconnect', resolve));

    disconnectUserSockets(ioServer, memberC.id);

    await Promise.all([disc1, disc2]);
    expect(sock1.connected).toBe(false);
    expect(sock2.connected).toBe(false);
  });
});
