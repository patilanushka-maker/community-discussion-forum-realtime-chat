import request from 'supertest';
import app from '../src/app.js';
import { POST_STATUSES } from '../src/config/constants.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';

describe('Bookmarks API', () => {
  const createdUserEmails = [];
  const createdPostIds = [];

  let userA;
  let userACookie;
  let userB;
  let userBCookie;
  let post1;
  let post2;
  let draftPost;

  beforeAll(async () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;

    const regA = await request(app)
      .post('/api/auth/register')
      .set('Origin', env.clientOrigin)
      .send({
        username: `bm_a_${suffix}`.slice(0, 30),
        email: `bm_a_${suffix}@example.com`,
        password: 'Password123',
        displayName: 'Bookmarker A',
      });
    userA = regA.body.data.user;
    userACookie = regA.headers['set-cookie'];
    createdUserEmails.push(userA.email);

    const regB = await request(app)
      .post('/api/auth/register')
      .set('Origin', env.clientOrigin)
      .send({
        username: `bm_b_${suffix}`.slice(0, 30),
        email: `bm_b_${suffix}@example.com`,
        password: 'Password123',
        displayName: 'Bookmarker B',
      });
    userB = regB.body.data.user;
    userBCookie = regB.headers['set-cookie'];
    createdUserEmails.push(userB.email);

    const category = await prisma.category.findUnique({
      where: { slug: 'web-development' },
    });

    post1 = await prisma.post.create({
      data: {
        title: 'Bookmark Test Post One',
        slug: `bookmark-test-one-${suffix}`,
        content: 'First published post for testing bookmarks.',
        status: POST_STATUSES.PUBLISHED,
        authorId: userA.id,
        categoryId: category.id,
      },
    });
    createdPostIds.push(post1.id);

    post2 = await prisma.post.create({
      data: {
        title: 'Bookmark Test Post Two',
        slug: `bookmark-test-two-${suffix}`,
        content: 'Second published post for testing bookmark pagination.',
        status: POST_STATUSES.PUBLISHED,
        authorId: userA.id,
        categoryId: category.id,
      },
    });
    createdPostIds.push(post2.id);

    draftPost = await prisma.post.create({
      data: {
        title: 'Bookmark Test Draft Post',
        slug: `bookmark-test-draft-${suffix}`,
        content: 'Unpublished draft post that cannot be bookmarked.',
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

  it('rejects unauthenticated requests on all bookmark endpoints with 401', async () => {
    const getStatus = await request(app).get(`/api/posts/${post1.id}/bookmark`);
    expect(getStatus.status).toBe(401);

    const createRes = await request(app)
      .post(`/api/posts/${post1.id}/bookmark`)
      .set('Origin', env.clientOrigin);
    expect(createRes.status).toBe(401);

    const deleteRes = await request(app)
      .delete(`/api/posts/${post1.id}/bookmark`)
      .set('Origin', env.clientOrigin);
    expect(deleteRes.status).toBe(401);

    const listRes = await request(app).get('/api/bookmarks');
    expect(listRes.status).toBe(401);
  });

  it('creates bookmarks, prevents duplicates, prevents userId spoofing, and isolates ownership', async () => {
    // Initial status is false
    const beforeStatus = await request(app)
      .get(`/api/posts/${post1.id}/bookmark`)
      .set('Cookie', userACookie);
    expect(beforeStatus.status).toBe(200);
    expect(beforeStatus.body.data).toEqual({
      postId: post1.id,
      bookmarked: false,
    });

    // User A bookmarks post1 (spoofed userId ignored)
    const createRes = await request(app)
      .post(`/api/posts/${post1.id}/bookmark`)
      .set('Origin', env.clientOrigin)
      .set('Cookie', userACookie)
      .send({ userId: userB.id });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.bookmarked).toBe(true);

    // Duplicate bookmark rejected with 409
    const dupRes = await request(app)
      .post(`/api/posts/${post1.id}/bookmark`)
      .set('Origin', env.clientOrigin)
      .set('Cookie', userACookie);
    expect(dupRes.status).toBe(409);

    // Ownership isolation: User B does not see User A's bookmark and cannot delete it
    const userBStatus = await request(app)
      .get(`/api/posts/${post1.id}/bookmark`)
      .set('Cookie', userBCookie);
    expect(userBStatus.body.data.bookmarked).toBe(false);

    const userBDelete = await request(app)
      .delete(`/api/posts/${post1.id}/bookmark`)
      .set('Origin', env.clientOrigin)
      .set('Cookie', userBCookie);
    expect(userBDelete.status).toBe(200);
    expect(userBDelete.body.data.removed).toBe(false);

    // User A's bookmark is still intact
    const userAStatus = await request(app)
      .get(`/api/posts/${post1.id}/bookmark`)
      .set('Cookie', userACookie);
    expect(userAStatus.body.data.bookmarked).toBe(true);
  });

  it('lists paginated bookmarked posts with safe author/category fields and supports safe removal', async () => {
    // User A also bookmarks post2
    const create2 = await request(app)
      .post(`/api/posts/${post2.id}/bookmark`)
      .set('Origin', env.clientOrigin)
      .set('Cookie', userACookie);
    expect(create2.status).toBe(201);

    // Paginated listing
    const page1 = await request(app)
      .get('/api/bookmarks?page=1&limit=1')
      .set('Cookie', userACookie);
    expect(page1.status).toBe(200);
    expect(page1.body.data.bookmarks).toHaveLength(1);
    expect(page1.body.data.pagination).toEqual({
      page: 1,
      limit: 1,
      total: 2,
      totalPages: 2,
    });

    const listedPost = page1.body.data.bookmarks[0].post;
    expect(listedPost.author.passwordHash).toBeUndefined();
    expect(listedPost.author.email).toBeUndefined();
    expect(listedPost.category.slug).toBe('web-development');

    // Invalid limit rejected
    const badLimit = await request(app)
      .get('/api/bookmarks?limit=100')
      .set('Cookie', userACookie);
    expect(badLimit.status).toBe(400);

    // Remove bookmark on post1
    const remove1 = await request(app)
      .delete(`/api/posts/${post1.id}/bookmark`)
      .set('Origin', env.clientOrigin)
      .set('Cookie', userACookie);
    expect(remove1.status).toBe(200);
    expect(remove1.body.data).toEqual({
      postId: post1.id,
      bookmarked: false,
      removed: true,
    });

    // Removing an already-removed bookmark succeeds safely with removed: false
    const removeAgain = await request(app)
      .delete(`/api/posts/${post1.id}/bookmark`)
      .set('Origin', env.clientOrigin)
      .set('Cookie', userACookie);
    expect(removeAgain.status).toBe(200);
    expect(removeAgain.body.data).toEqual({
      postId: post1.id,
      bookmarked: false,
      removed: false,
    });
  });

  it('returns 404 for missing and unpublished draft posts', async () => {
    const missingGet = await request(app)
      .get('/api/posts/999999/bookmark')
      .set('Cookie', userACookie);
    expect(missingGet.status).toBe(404);

    const missingPost = await request(app)
      .post('/api/posts/999999/bookmark')
      .set('Origin', env.clientOrigin)
      .set('Cookie', userACookie);
    expect(missingPost.status).toBe(404);

    const draftGet = await request(app)
      .get(`/api/posts/${draftPost.id}/bookmark`)
      .set('Cookie', userACookie);
    expect(draftGet.status).toBe(404);

    const draftCreate = await request(app)
      .post(`/api/posts/${draftPost.id}/bookmark`)
      .set('Origin', env.clientOrigin)
      .set('Cookie', userACookie);
    expect(draftCreate.status).toBe(404);
  });
});
