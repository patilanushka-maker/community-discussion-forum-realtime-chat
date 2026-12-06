import request from 'supertest';
import app from '../src/app.js';
import {
  COMMENT_STATUSES,
  POST_STATUSES,
  USER_ROLES,
} from '../src/config/constants.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';
import { AUTH_COOKIE_NAME } from '../src/utils/cookies.js';
import { signAuthToken } from '../src/utils/jwt.js';

describe('Comments and Nested Replies API', () => {
  const createdUserEmails = [];
  const createdPostIds = [];

  let memberA;
  let memberACookie;
  let memberB;
  let memberBCookie;
  let moderator;
  let moderatorCookie;
  let publishedPost;
  let otherPublishedPost;
  let draftPost;

  beforeAll(async () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;

    const regA = await request(app)
      .post('/api/auth/register')
      .set('Origin', env.clientOrigin)
      .send({
        username: `cmt_a_${suffix}`.slice(0, 30),
        email: `cmt_a_${suffix}@example.com`,
        password: 'Password123',
        displayName: 'Commenter A',
      });
    memberA = regA.body.data.user;
    memberACookie = regA.headers['set-cookie'];
    createdUserEmails.push(memberA.email);

    const regB = await request(app)
      .post('/api/auth/register')
      .set('Origin', env.clientOrigin)
      .send({
        username: `cmt_b_${suffix}`.slice(0, 30),
        email: `cmt_b_${suffix}@example.com`,
        password: 'Password123',
        displayName: 'Commenter B',
      });
    memberB = regB.body.data.user;
    memberBCookie = regB.headers['set-cookie'];
    createdUserEmails.push(memberB.email);

    moderator = await prisma.user.findUnique({
      where: { username: 'maya_mod' },
    });
    moderatorCookie = `${AUTH_COOKIE_NAME}=${signAuthToken(moderator.id)}`;

    const category = await prisma.category.findUnique({
      where: { slug: 'web-development' },
    });

    publishedPost = await prisma.post.create({
      data: {
        title: 'Comment Test Published Post',
        slug: `comment-test-pub-${suffix}`,
        content: 'Published post for testing comments and nested replies.',
        status: POST_STATUSES.PUBLISHED,
        authorId: memberA.id,
        categoryId: category.id,
      },
    });
    createdPostIds.push(publishedPost.id);

    otherPublishedPost = await prisma.post.create({
      data: {
        title: 'Other Published Post',
        slug: `comment-test-other-${suffix}`,
        content: 'Second published post for cross-post reply validation.',
        status: POST_STATUSES.PUBLISHED,
        authorId: memberA.id,
        categoryId: category.id,
      },
    });
    createdPostIds.push(otherPublishedPost.id);

    draftPost = await prisma.post.create({
      data: {
        title: 'Draft Post For Comment Tests',
        slug: `comment-test-draft-${suffix}`,
        content: 'Unpublished draft post that should reject comment access.',
        status: POST_STATUSES.DRAFT,
        authorId: memberA.id,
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

  describe('Reading and creating comments', () => {
    it('allows public reading of seeded comments and nested replies without exposing private fields', async () => {
      const seededPost = await prisma.post.findUnique({
        where: { slug: 'organizing-react-features-cleanly' },
      });

      const response = await request(app).get(
        `/api/posts/${seededPost.id}/comments`
      );

      expect(response.status).toBe(200);
      expect(response.body.data.comments.length).toBeGreaterThanOrEqual(1);
      const top = response.body.data.comments[0];
      expect(top.author.passwordHash).toBeUndefined();
      expect(top.author.email).toBeUndefined();
      expect(top.replies.length).toBeGreaterThanOrEqual(1);
      expect(top.replies[0].parentId).toBe(top.id);
    });

    it('rejects reading or creating comments on draft or missing posts', async () => {
      const draftGet = await request(app).get(
        `/api/posts/${draftPost.id}/comments`
      );
      expect(draftGet.status).toBe(404);

      const missingGet = await request(app).get('/api/posts/999999/comments');
      expect(missingGet.status).toBe(404);

      const draftPostRes = await request(app)
        .post(`/api/posts/${draftPost.id}/comments`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberACookie)
        .send({ content: 'Should fail on draft post' });
      expect(draftPostRes.status).toBe(404);
    });

    it('rejects unauthenticated comment creation with 401', async () => {
      const response = await request(app)
        .post(`/api/posts/${publishedPost.id}/comments`)
        .set('Origin', env.clientOrigin)
        .send({ content: 'Guest comment attempt' });

      expect(response.status).toBe(401);
    });

    it('creates a top-level comment while preventing authorId and status spoofing', async () => {
      const response = await request(app)
        .post(`/api/posts/${publishedPost.id}/comments`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberACookie)
        .send({
          content: 'First top-level comment on test post',
          authorId: memberB.id,
          status: COMMENT_STATUSES.HIDDEN,
        });

      expect(response.status).toBe(201);
      const created = response.body.data.comment;
      expect(created.author.id).toBe(memberA.id);
      expect(created.status).toBe(COMMENT_STATUSES.VISIBLE);
      expect(created.parentId).toBeNull();
    });

    it('validates comment content and rejects empty input with 400', async () => {
      const response = await request(app)
        .post(`/api/posts/${publishedPost.id}/comments`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberACookie)
        .send({ content: '   ' });

      expect(response.status).toBe(400);
      expect(response.body.errors).toHaveProperty('content');
    });
  });

  describe('Nested replies (one level deep)', () => {
    it('creates a reply and enforces same-post and one-level-deep rules', async () => {
      const parentRes = await request(app)
        .post(`/api/posts/${publishedPost.id}/comments`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberACookie)
        .send({ content: 'Parent comment for reply rules' });
      const parentId = parentRes.body.data.comment.id;

      // Cross-post reply must be rejected
      const wrongPostRes = await request(app)
        .post(`/api/posts/${otherPublishedPost.id}/comments/${parentId}/replies`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberBCookie)
        .send({ content: 'Wrong post reply' });
      expect(wrongPostRes.status).toBe(400);

      // Valid one-level reply succeeds
      const replyRes = await request(app)
        .post(`/api/posts/${publishedPost.id}/comments/${parentId}/replies`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberBCookie)
        .send({ content: 'Valid nested reply', authorId: memberA.id });
      expect(replyRes.status).toBe(201);
      const replyId = replyRes.body.data.comment.id;
      expect(replyRes.body.data.comment.parentId).toBe(parentId);
      expect(replyRes.body.data.comment.author.id).toBe(memberB.id);

      // Second-level nested reply (reply to a reply) must be rejected
      const tooDeepRes = await request(app)
        .post(`/api/posts/${publishedPost.id}/comments/${replyId}/replies`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberACookie)
        .send({ content: 'Too deep reply' });
      expect(tooDeepRes.status).toBe(400);
      expect(tooDeepRes.body.message).toMatch(/one level deep/i);
    });
  });

  describe('Updating and deleting comments with authorization', () => {
    it('allows author and moderator to update, and rejects unauthorized members', async () => {
      const createRes = await request(app)
        .post(`/api/posts/${publishedPost.id}/comments`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberACookie)
        .send({ content: 'Original comment text' });
      const commentId = createRes.body.data.comment.id;

      // Member B cannot update
      const forbiddenRes = await request(app)
        .put(`/api/comments/${commentId}`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberBCookie)
        .send({ content: 'Unauthorized edit' });
      expect(forbiddenRes.status).toBe(403);

      // Author A updates
      const authorEditRes = await request(app)
        .put(`/api/comments/${commentId}`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberACookie)
        .send({
          content: 'Edited by author',
          authorId: memberB.id,
          postId: otherPublishedPost.id,
        });
      expect(authorEditRes.status).toBe(200);
      expect(authorEditRes.body.data.comment.content).toBe('Edited by author');
      expect(authorEditRes.body.data.comment.author.id).toBe(memberA.id);
      expect(authorEditRes.body.data.comment.postId).toBe(publishedPost.id);

      // Moderator updates
      expect(moderator.role).toBe(USER_ROLES.MODERATOR);
      const modEditRes = await request(app)
        .put(`/api/comments/${commentId}`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', moderatorCookie)
        .send({ content: 'Edited by moderator' });
      expect(modEditRes.status).toBe(200);
      expect(modEditRes.body.data.comment.content).toBe('Edited by moderator');
    });

    it('preserves replies via placeholder when deleting a parent comment, and rejects unauthorized deletes', async () => {
      const parentRes = await request(app)
        .post(`/api/posts/${publishedPost.id}/comments`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberACookie)
        .send({ content: 'Parent with a reply' });
      const parentId = parentRes.body.data.comment.id;

      const replyRes = await request(app)
        .post(`/api/posts/${publishedPost.id}/comments/${parentId}/replies`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberBCookie)
        .send({ content: 'Reply that should remain visible' });
      const replyId = replyRes.body.data.comment.id;

      // Member B cannot delete Member A's parent comment
      const forbiddenDel = await request(app)
        .delete(`/api/comments/${parentId}`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberBCookie);
      expect(forbiddenDel.status).toBe(403);

      // Author A deletes parent comment -> soft-deleted placeholder preserves reply
      const softDelRes = await request(app)
        .delete(`/api/comments/${parentId}`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberACookie);
      expect(softDelRes.status).toBe(200);
      expect(softDelRes.body.data.softDeleted).toBe(true);
      expect(softDelRes.body.data.comment.content).toBe('[Comment deleted]');

      // Replying to the deleted parent must now be rejected
      const replyToDeleted = await request(app)
        .post(`/api/posts/${publishedPost.id}/comments/${parentId}/replies`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', memberACookie)
        .send({ content: 'Cannot reply to deleted parent' });
      expect(replyToDeleted.status).toBe(400);

      // Listing comments still shows placeholder + preserved reply
      const listRes = await request(app).get(
        `/api/posts/${publishedPost.id}/comments`
      );
      const placeholder = listRes.body.data.comments.find(
        (c) => c.id === parentId
      );
      expect(placeholder).toBeDefined();
      expect(placeholder.isDeleted).toBe(true);
      expect(placeholder.replies.some((r) => r.id === replyId)).toBe(true);

      // Moderator can delete the leaf reply
      const modDelRes = await request(app)
        .delete(`/api/comments/${replyId}`)
        .set('Origin', env.clientOrigin)
        .set('Cookie', moderatorCookie);
      expect(modDelRes.status).toBe(200);
      expect(modDelRes.body.data.softDeleted).toBe(false);

      // Missing comment returns 404
      const missingDel = await request(app)
        .delete('/api/comments/999999')
        .set('Origin', env.clientOrigin)
        .set('Cookie', moderatorCookie);
      expect(missingDel.status).toBe(404);
    });
  });
});
