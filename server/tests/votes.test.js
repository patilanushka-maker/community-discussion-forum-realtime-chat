import request from 'supertest';
import app from '../src/app.js';
import { POST_STATUSES, VOTE_VALUES } from '../src/config/constants.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';

describe('Post Voting API', () => {
  const createdUserEmails = [];
  const createdPostIds = [];

  let userA;
  let userACookie;
  let userB;
  let userBCookie;
  let publishedPost;
  let draftPost;

  beforeAll(async () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;

    const regA = await request(app)
      .post('/api/auth/register')
      .set('Origin', env.clientOrigin)
      .send({
        username: `vote_a_${suffix}`.slice(0, 30),
        email: `vote_a_${suffix}@example.com`,
        password: 'Password123',
        displayName: 'Voter A',
      });
    userA = regA.body.data.user;
    userACookie = regA.headers['set-cookie'];
    createdUserEmails.push(userA.email);

    const regB = await request(app)
      .post('/api/auth/register')
      .set('Origin', env.clientOrigin)
      .send({
        username: `vote_b_${suffix}`.slice(0, 30),
        email: `vote_b_${suffix}@example.com`,
        password: 'Password123',
        displayName: 'Voter B',
      });
    userB = regB.body.data.user;
    userBCookie = regB.headers['set-cookie'];
    createdUserEmails.push(userB.email);

    const category = await prisma.category.findUnique({
      where: { slug: 'web-development' },
    });

    publishedPost = await prisma.post.create({
      data: {
        title: 'Voting Test Published Post',
        slug: `voting-test-pub-${suffix}`,
        content: 'Published post used for testing voting behavior.',
        status: POST_STATUSES.PUBLISHED,
        authorId: userA.id,
        categoryId: category.id,
      },
    });
    createdPostIds.push(publishedPost.id);

    draftPost = await prisma.post.create({
      data: {
        title: 'Voting Test Draft Post',
        slug: `voting-test-draft-${suffix}`,
        content: 'Draft post that must reject votes.',
        status: POST_STATUSES.DRAFT,
        authorId: userA.id,
        categoryId: category.id,
      },
    });
    createdPostIds.push(draftPost.id);
  });

  afterAll(async () => {
    if (createdPostIds.length > 0) {
      await prisma.post.deleteMany({ where: { id: { in: createdPostIds } } });
    }
    if (createdUserEmails.length > 0) {
      await prisma.user.deleteMany({
        where: { email: { in: createdUserEmails } },
      });
    }
    await prisma.$disconnect();
  });

  it('returns public vote counts with userVote: null for unauthenticated requests', async () => {
    const response = await request(app).get(
      `/api/posts/${publishedPost.id}/votes`
    );

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({
      postId: publishedPost.id,
      upvotes: 0,
      downvotes: 0,
      score: 0,
      userVote: null,
    });
  });

  it('rejects unauthenticated vote submissions with 401', async () => {
    const response = await request(app)
      .post(`/api/posts/${publishedPost.id}/votes`)
      .set('Origin', env.clientOrigin)
      .send({ value: VOTE_VALUES.UPVOTE });

    expect(response.status).toBe(401);
  });

  it('creates upvote, changes to downvote, removes on repeat, and prevents duplicates', async () => {
    // 1. User A upvotes (also attempts userId spoofing -> ignored)
    const upRes = await request(app)
      .post(`/api/posts/${publishedPost.id}/votes`)
      .set('Origin', env.clientOrigin)
      .set('Cookie', userACookie)
      .send({ value: VOTE_VALUES.UPVOTE, userId: userB.id });

    expect(upRes.status).toBe(200);
    expect(upRes.body.data).toEqual({
      postId: publishedPost.id,
      upvotes: 1,
      downvotes: 0,
      score: 1,
      userVote: 1,
      action: 'created',
    });

    // Verify GET returns authenticated user's vote and no spoofed vote for userB
    const getARes = await request(app)
      .get(`/api/posts/${publishedPost.id}/votes`)
      .set('Cookie', userACookie);
    expect(getARes.body.data.userVote).toBe(1);

    const getBRes = await request(app)
      .get(`/api/posts/${publishedPost.id}/votes`)
      .set('Cookie', userBCookie);
    expect(getBRes.body.data.userVote).toBeNull();

    // 2. User A changes vote from upvote to downvote
    const changeRes = await request(app)
      .post(`/api/posts/${publishedPost.id}/votes`)
      .set('Origin', env.clientOrigin)
      .set('Cookie', userACookie)
      .send({ value: VOTE_VALUES.DOWNVOTE });

    expect(changeRes.status).toBe(200);
    expect(changeRes.body.data).toEqual({
      postId: publishedPost.id,
      upvotes: 0,
      downvotes: 1,
      score: -1,
      userVote: -1,
      action: 'updated',
    });

    // Verify only 1 vote row exists for userA on this post
    const dbVotes = await prisma.vote.findMany({
      where: { postId: publishedPost.id, userId: userA.id },
    });
    expect(dbVotes).toHaveLength(1);

    // 3. User B also upvotes -> counts are 1 upvote, 1 downvote
    const userBUp = await request(app)
      .post(`/api/posts/${publishedPost.id}/votes`)
      .set('Origin', env.clientOrigin)
      .set('Cookie', userBCookie)
      .send({ value: VOTE_VALUES.UPVOTE });

    expect(userBUp.status).toBe(200);
    expect(userBUp.body.data).toEqual({
      postId: publishedPost.id,
      upvotes: 1,
      downvotes: 1,
      score: 0,
      userVote: 1,
      action: 'created',
    });

    // 4. User A clicks downvote again -> removes User A's vote
    const removeRes = await request(app)
      .post(`/api/posts/${publishedPost.id}/votes`)
      .set('Origin', env.clientOrigin)
      .set('Cookie', userACookie)
      .send({ value: VOTE_VALUES.DOWNVOTE });

    expect(removeRes.status).toBe(200);
    expect(removeRes.body.data).toEqual({
      postId: publishedPost.id,
      upvotes: 1,
      downvotes: 0,
      score: 1,
      userVote: null,
      action: 'removed',
    });
  });

  it('rejects invalid vote values with 400', async () => {
    for (const badValue of [0, 2, -2, '1', null]) {
      const res = await request(app)
        .post(`/api/posts/${publishedPost.id}/votes`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', userACookie)
        .send({ value: badValue });
      expect(res.status).toBe(400);
      expect(res.body.errors).toHaveProperty('value');
    }
  });

  it('rejects voting or reading votes on missing and draft posts with 404', async () => {
    const draftGet = await request(app).get(`/api/posts/${draftPost.id}/votes`);
    expect(draftGet.status).toBe(404);

    const draftPostVote = await request(app)
      .post(`/api/posts/${draftPost.id}/votes`)
      .set('Origin', env.clientOrigin)
      .set('Cookie', userACookie)
      .send({ value: VOTE_VALUES.UPVOTE });
    expect(draftPostVote.status).toBe(404);

    const missingPostVote = await request(app)
      .post('/api/posts/999999/votes')
      .set('Origin', env.clientOrigin)
      .set('Cookie', userACookie)
      .send({ value: VOTE_VALUES.UPVOTE });
    expect(missingPostVote.status).toBe(404);
  });
});
