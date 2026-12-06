import request from 'supertest';
import app from '../src/app.js';
import { POST_STATUSES, USER_ROLES } from '../src/config/constants.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';
import { AUTH_COOKIE_NAME } from '../src/utils/cookies.js';
import { signAuthToken } from '../src/utils/jwt.js';

describe('Forum Categories and Posts API', () => {
  const createdUserEmails = [];
  const createdPostIds = [];

  let memberA;
  let memberACookie;
  let memberB;
  let memberBCookie;
  let moderator;
  let moderatorCookie;
  let webDevCategory;
  let generalCategory;

  beforeAll(async () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;

    const regA = await request(app)
      .post('/api/auth/register')
      .set('Origin', env.clientOrigin)
      .send({
        username: `forum_a_${suffix}`.slice(0, 30),
        email: `forum_a_${suffix}@example.com`,
        password: 'Password123',
        displayName: 'Forum Author A',
      });
    memberA = regA.body.data.user;
    memberACookie = regA.headers['set-cookie'];
    createdUserEmails.push(memberA.email);

    const regB = await request(app)
      .post('/api/auth/register')
      .set('Origin', env.clientOrigin)
      .send({
        username: `forum_b_${suffix}`.slice(0, 30),
        email: `forum_b_${suffix}@example.com`,
        password: 'Password123',
        displayName: 'Forum Member B',
      });
    memberB = regB.body.data.user;
    memberBCookie = regB.headers['set-cookie'];
    createdUserEmails.push(memberB.email);

    moderator = await prisma.user.findUnique({
      where: { username: 'maya_mod' },
    });
    moderatorCookie = `${AUTH_COOKIE_NAME}=${signAuthToken(moderator.id)}`;

    webDevCategory = await prisma.category.findUnique({
      where: { slug: 'web-development' },
    });
    generalCategory = await prisma.category.findUnique({
      where: { slug: 'general-discussion' },
    });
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

  describe('Categories endpoints', () => {
    it('lists all categories with published post counts without authentication', async () => {
      const response = await request(app).get('/api/categories');

      expect(response.status).toBe(200);
      expect(response.body.status).toBe('ok');
      expect(response.body.data.categories.length).toBeGreaterThanOrEqual(3);
      for (const cat of response.body.data.categories) {
        expect(typeof cat.postCount).toBe('number');
        expect(cat.slug).toBeTruthy();
      }
    });

    it('retrieves a category by slug and by ID, and returns 404/400 appropriately', async () => {
      const bySlug = await request(app).get('/api/categories/web-development');
      expect(bySlug.status).toBe(200);
      expect(bySlug.body.data.category.id).toBe(webDevCategory.id);
      expect(bySlug.body.data.category.postCount).toBeGreaterThanOrEqual(1);

      const byId = await request(app).get(`/api/categories/${webDevCategory.id}`);
      expect(byId.status).toBe(200);
      expect(byId.body.data.category.slug).toBe('web-development');

      const missing = await request(app).get('/api/categories/does-not-exist');
      expect(missing.status).toBe(404);

      const invalid = await request(app).get('/api/categories/INVALID_SLUG!');
      expect(invalid.status).toBe(400);
    });
  });

  describe('Reading posts (listing, pagination, category filter, detail)', () => {
    it('lists published posts newest-first with safe author info and category info', async () => {
      const response = await request(app).get('/api/posts');

      expect(response.status).toBe(200);
      expect(response.body.data.posts.length).toBeGreaterThanOrEqual(3);
      expect(response.body.data.pagination).toMatchObject({
        page: 1,
        limit: 10,
      });

      const first = response.body.data.posts[0];
      expect(first.author).toBeDefined();
      expect(first.author.passwordHash).toBeUndefined();
      expect(first.author.email).toBeUndefined();
      expect(first.category).toMatchObject({
        id: expect.any(Number),
        name: expect.any(String),
        slug: expect.any(String),
      });
    });

    it('supports pagination and rejects limits above maximum', async () => {
      const page1 = await request(app).get('/api/posts?page=1&limit=2');
      expect(page1.status).toBe(200);
      expect(page1.body.data.posts.length).toBe(2);
      expect(page1.body.data.pagination.limit).toBe(2);
      expect(page1.body.data.pagination.totalPages).toBeGreaterThanOrEqual(2);

      const tooHigh = await request(app).get('/api/posts?limit=100');
      expect(tooHigh.status).toBe(400);
    });

    it('filters posts by category slug and category ID', async () => {
      const bySlug = await request(app).get(
        '/api/posts?category=web-development'
      );
      expect(bySlug.status).toBe(200);
      expect(bySlug.body.data.posts.length).toBeGreaterThanOrEqual(1);
      for (const post of bySlug.body.data.posts) {
        expect(post.category.slug).toBe('web-development');
      }

      const byId = await request(app).get(
        `/api/posts?category=${generalCategory.id}`
      );
      expect(byId.status).toBe(200);
      for (const post of byId.body.data.posts) {
        expect(post.category.id).toBe(generalCategory.id);
      }
    });

    it('retrieves a single published post and hides draft/missing posts', async () => {
      const listRes = await request(app).get('/api/posts');
      const existingId = listRes.body.data.posts[0].id;

      const detailRes = await request(app).get(`/api/posts/${existingId}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data.post.id).toBe(existingId);
      expect(detailRes.body.data.post.author.passwordHash).toBeUndefined();

      const draftPost = await prisma.post.create({
        data: {
          title: 'Hidden Draft Post',
          slug: `hidden-draft-${Date.now()}`,
          content: 'This draft post must not be publicly readable.',
          status: POST_STATUSES.DRAFT,
          authorId: memberA.id,
          categoryId: webDevCategory.id,
        },
      });
      createdPostIds.push(draftPost.id);

      const draftRes = await request(app).get(`/api/posts/${draftPost.id}`);
      expect(draftRes.status).toBe(404);

      const missingRes = await request(app).get('/api/posts/999999');
      expect(missingRes.status).toBe(404);
    });
  });

  describe('Creating, updating, and deleting posts with authorization', () => {
    it('rejects unauthenticated post creation with 401', async () => {
      const response = await request(app)
        .post('/api/posts')
        .set('Origin', env.clientOrigin)
        .send({
          title: 'Unauthenticated Post',
          content: 'Should not be allowed without login.',
          categoryId: webDevCategory.id,
        });

      expect(response.status).toBe(401);
    });

    it('creates a post while authenticated and prevents authorId and status spoofing', async () => {
      const response = await request(app)
        .post('/api/posts')
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberACookie)
        .send({
          title: 'Testing Post Creation Security',
          content:
            'This post verifies that authorId and status cannot be spoofed by clients.',
          categoryId: webDevCategory.id,
          authorId: memberB.id,
          status: POST_STATUSES.DRAFT,
        });

      expect(response.status).toBe(201);
      const created = response.body.data.post;
      createdPostIds.push(created.id);

      expect(created.author.id).toBe(memberA.id);
      expect(created.status).toBe(POST_STATUSES.PUBLISHED);
      expect(created.category.id).toBe(webDevCategory.id);
    });

    it('rejects invalid input and nonexistent categories on create', async () => {
      const invalidRes = await request(app)
        .post('/api/posts')
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberACookie)
        .send({ title: 'Hi', content: 'short', categoryId: 'bad' });
      expect(invalidRes.status).toBe(400);
      expect(invalidRes.body.errors).toHaveProperty('title');
      expect(invalidRes.body.errors).toHaveProperty('content');
      expect(invalidRes.body.errors).toHaveProperty('categoryId');

      const missingCatRes = await request(app)
        .post('/api/posts')
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberACookie)
        .send({
          title: 'Valid Title Here',
          content: 'Valid content with enough length to pass validation.',
          categoryId: 999999,
        });
      expect(missingCatRes.status).toBe(404);
    });

    it('allows author and moderator to update, and rejects unauthorized members', async () => {
      const createRes = await request(app)
        .post('/api/posts')
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberACookie)
        .send({
          title: 'Original Post Title',
          content: 'Original content before updates are performed.',
          categoryId: webDevCategory.id,
        });
      const postId = createRes.body.data.post.id;
      createdPostIds.push(postId);

      // Unauthorized member B cannot update
      const forbiddenRes = await request(app)
        .put(`/api/posts/${postId}`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberBCookie)
        .send({ title: 'Hijacked Title' });
      expect(forbiddenRes.status).toBe(403);

      // Author A can update (and authorId/status spoof is ignored)
      const authorUpdateRes = await request(app)
        .put(`/api/posts/${postId}`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberACookie)
        .send({
          title: 'Updated By Author',
          categoryId: generalCategory.id,
          authorId: memberB.id,
          status: POST_STATUSES.REMOVED,
        });
      expect(authorUpdateRes.status).toBe(200);
      expect(authorUpdateRes.body.data.post.title).toBe('Updated By Author');
      expect(authorUpdateRes.body.data.post.author.id).toBe(memberA.id);
      expect(authorUpdateRes.body.data.post.status).toBe(
        POST_STATUSES.PUBLISHED
      );

      // Moderator can also update
      expect(moderator.role).toBe(USER_ROLES.MODERATOR);
      const modUpdateRes = await request(app)
        .put(`/api/posts/${postId}`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', moderatorCookie)
        .send({ title: 'Moderated Title' });
      expect(modUpdateRes.status).toBe(200);
      expect(modUpdateRes.body.data.post.title).toBe('Moderated Title');
    });

    it('allows author and moderator to delete, and rejects unauthorized members', async () => {
      const createRes1 = await request(app)
        .post('/api/posts')
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberACookie)
        .send({
          title: 'Post For Author Delete',
          content: 'This post will be deleted by its own author.',
          categoryId: webDevCategory.id,
        });
      const postId1 = createRes1.body.data.post.id;

      // Member B cannot delete
      const forbiddenRes = await request(app)
        .delete(`/api/posts/${postId1}`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberBCookie);
      expect(forbiddenRes.status).toBe(403);

      // Author A deletes
      const authorDeleteRes = await request(app)
        .delete(`/api/posts/${postId1}`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberACookie);
      expect(authorDeleteRes.status).toBe(200);

      // Confirm deleted
      const checkRes = await request(app).get(`/api/posts/${postId1}`);
      expect(checkRes.status).toBe(404);

      // Moderator deletes another user's post
      const createRes2 = await request(app)
        .post('/api/posts')
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberACookie)
        .send({
          title: 'Post For Moderator Delete',
          content: 'This post will be deleted by a moderator.',
          categoryId: webDevCategory.id,
        });
      const postId2 = createRes2.body.data.post.id;

      const modDeleteRes = await request(app)
        .delete(`/api/posts/${postId2}`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', moderatorCookie);
      expect(modDeleteRes.status).toBe(200);
    });
  });
});
