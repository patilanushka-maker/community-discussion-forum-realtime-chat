import request from 'supertest';
import app from '../src/app.js';
import { CHANNEL_MEMBER_ROLES } from '../src/config/constants.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';

describe('Chat Channels and Membership API', () => {
  const createdUserEmails = [];
  const createdChannelIds = [];

  let userA;
  let userACookie;
  let userB;
  let userBCookie;
  let publicChannel;
  let privateChannel;

  beforeAll(async () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;

    const regA = await request(app)
      .post('/api/auth/register')
      .set('Origin', env.clientOrigin)
      .send({
        username: `chat_a_${suffix}`.slice(0, 30),
        email: `chat_a_${suffix}@example.com`,
        password: 'Password123',
        displayName: 'Chat User A',
      });
    userA = regA.body.data.user;
    userACookie = regA.headers['set-cookie'];
    createdUserEmails.push(userA.email);

    const regB = await request(app)
      .post('/api/auth/register')
      .set('Origin', env.clientOrigin)
      .send({
        username: `chat_b_${suffix}`.slice(0, 30),
        email: `chat_b_${suffix}@example.com`,
        password: 'Password123',
        displayName: 'Chat User B',
      });
    userB = regB.body.data.user;
    userBCookie = regB.headers['set-cookie'];
    createdUserEmails.push(userB.email);

    publicChannel = await prisma.chatChannel.findUnique({
      where: { slug: 'dev-help' },
    });

    // Create a temporary private channel owned by userA for private-access & owner-leave tests
    privateChannel = await prisma.chatChannel.create({
      data: {
        name: `Private Staff ${suffix}`,
        slug: `private-staff-${suffix}`,
        description: 'Private channel for membership restriction testing.',
        isPublic: false,
        createdById: userA.id,
        members: {
          create: {
            userId: userA.id,
            role: CHANNEL_MEMBER_ROLES.OWNER,
          },
        },
      },
    });
    createdChannelIds.push(privateChannel.id);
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
    await prisma.$disconnect();
  });

  it('rejects unauthenticated requests on all chat channel endpoints with 401', async () => {
    expect((await request(app).get('/api/chat/channels')).status).toBe(401);
    expect(
      (await request(app).get(`/api/chat/channels/${publicChannel.id}`)).status
    ).toBe(401);
    expect(
      (
        await request(app)
          .post(`/api/chat/channels/${publicChannel.id}/join`)
          .set('Origin', env.clientOrigin)
      ).status
    ).toBe(401);
    expect(
      (
        await request(app)
          .delete(`/api/chat/channels/${publicChannel.id}/leave`)
          .set('Origin', env.clientOrigin)
      ).status
    ).toBe(401);
    expect((await request(app).get('/api/chat/my-channels')).status).toBe(401);
  });

  it('lists only public channels with member counts and hides private channels', async () => {
    const response = await request(app)
      .get('/api/chat/channels')
      .set('Cookie', userBCookie);

    expect(response.status).toBe(200);
    const channels = response.body.data.channels;
    expect(channels.length).toBeGreaterThanOrEqual(2);
    expect(channels.every((c) => c.isPublic === true)).toBe(true);
    expect(channels.some((c) => c.id === privateChannel.id)).toBe(false);
    expect(typeof channels[0].memberCount).toBe('number');
  });

  it('returns channel details with safe creator info and enforces private channel access', async () => {
    const publicRes = await request(app)
      .get(`/api/chat/channels/${publicChannel.id}`)
      .set('Cookie', userBCookie);
    expect(publicRes.status).toBe(200);
    expect(publicRes.body.data.channel.slug).toBe('dev-help');
    expect(publicRes.body.data.channel.createdBy.passwordHash).toBeUndefined();
    expect(publicRes.body.data.channel.createdBy.email).toBeUndefined();

    // Private channel accessible to member userA
    const privateMemberRes = await request(app)
      .get(`/api/chat/channels/${privateChannel.id}`)
      .set('Cookie', userACookie);
    expect(privateMemberRes.status).toBe(200);
    expect(privateMemberRes.body.data.channel.isMember).toBe(true);
    expect(privateMemberRes.body.data.channel.memberRole).toBe(
      CHANNEL_MEMBER_ROLES.OWNER
    );

    // Private channel forbidden for non-member userB
    const privateNonMemberRes = await request(app)
      .get(`/api/chat/channels/${privateChannel.id}`)
      .set('Cookie', userBCookie);
    expect(privateNonMemberRes.status).toBe(403);
  });

  it('allows joining a public channel, prevents duplicates, and isolates memberships', async () => {
    const joinRes = await request(app)
      .post(`/api/chat/channels/${publicChannel.id}/join`)
      .set('Origin', env.clientOrigin)
      .set('Cookie', userACookie)
      .send({ userId: userB.id, role: CHANNEL_MEMBER_ROLES.OWNER });

    expect(joinRes.status).toBe(201);
    expect(joinRes.body.data).toMatchObject({
      channelId: publicChannel.id,
      isMember: true,
      memberRole: CHANNEL_MEMBER_ROLES.MEMBER,
    });

    // Duplicate join rejected with 409
    const dupJoin = await request(app)
      .post(`/api/chat/channels/${publicChannel.id}/join`)
      .set('Origin', env.clientOrigin)
      .set('Cookie', userACookie);
    expect(dupJoin.status).toBe(409);

    // User A sees both publicChannel and privateChannel in /my-channels
    const myA = await request(app)
      .get('/api/chat/my-channels')
      .set('Cookie', userACookie);
    expect(myA.status).toBe(200);
    const idsA = myA.body.data.channels.map((c) => c.id);
    expect(idsA).toContain(publicChannel.id);
    expect(idsA).toContain(privateChannel.id);

    // User B does not see User A's memberships
    const myB = await request(app)
      .get('/api/chat/my-channels')
      .set('Cookie', userBCookie);
    expect(myB.status).toBe(200);
    expect(myB.body.data.channels).toHaveLength(0);
  });

  it('allows leaving a channel safely, handles repeated leave, and protects sole owner', async () => {
    // User B cannot remove User A's membership (User B is not a member, so left: false)
    const userBLeave = await request(app)
      .delete(`/api/chat/channels/${publicChannel.id}/leave`)
      .set('Origin', env.clientOrigin)
      .set('Cookie', userBCookie);
    expect(userBLeave.status).toBe(200);
    expect(userBLeave.body.data.left).toBe(false);

    // User A leaves publicChannel cleanly
    const leaveRes = await request(app)
      .delete(`/api/chat/channels/${publicChannel.id}/leave`)
      .set('Origin', env.clientOrigin)
      .set('Cookie', userACookie);
    expect(leaveRes.status).toBe(200);
    expect(leaveRes.body.data).toEqual({
      channelId: publicChannel.id,
      isMember: false,
      left: true,
    });

    // Repeated leave handled safely
    const leaveAgain = await request(app)
      .delete(`/api/chat/channels/${publicChannel.id}/leave`)
      .set('Origin', env.clientOrigin)
      .set('Cookie', userACookie);
    expect(leaveAgain.status).toBe(200);
    expect(leaveAgain.body.data.left).toBe(false);

    // Sole owner userA cannot leave privateChannel
    const ownerLeave = await request(app)
      .delete(`/api/chat/channels/${privateChannel.id}/leave`)
      .set('Origin', env.clientOrigin)
      .set('Cookie', userACookie);
    expect(ownerLeave.status).toBe(400);
    expect(ownerLeave.body.message).toMatch(/owner/i);
  });

  it('rejects private channel join/leave for non-members and handles invalid/missing IDs', async () => {
    const privateJoin = await request(app)
      .post(`/api/chat/channels/${privateChannel.id}/join`)
      .set('Origin', env.clientOrigin)
      .set('Cookie', userBCookie);
    expect(privateJoin.status).toBe(403);

    const privateLeave = await request(app)
      .delete(`/api/chat/channels/${privateChannel.id}/leave`)
      .set('Origin', env.clientOrigin)
      .set('Cookie', userBCookie);
    expect(privateLeave.status).toBe(403);

    const invalidId = await request(app)
      .get('/api/chat/channels/not-a-number')
      .set('Cookie', userACookie);
    expect(invalidId.status).toBe(400);

    const missingId = await request(app)
      .get('/api/chat/channels/999999')
      .set('Cookie', userACookie);
    expect(missingId.status).toBe(404);
  });
});
