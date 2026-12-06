import { prisma } from '../src/config/prisma.js';

describe('Database schema, relationships, and constraints', () => {
  const createdIds = {
    userIds: [],
    categoryIds: [],
    channelIds: [],
    conversationIds: [],
  };

  afterAll(async () => {
    // Clean up any temporary records created during constraint/FK tests
    if (createdIds.conversationIds.length > 0) {
      await prisma.conversation.deleteMany({
        where: { id: { in: createdIds.conversationIds } },
      });
    }
    if (createdIds.channelIds.length > 0) {
      await prisma.chatChannel.deleteMany({
        where: { id: { in: createdIds.channelIds } },
      });
    }
    if (createdIds.userIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdIds.userIds } },
      });
    }
    if (createdIds.categoryIds.length > 0) {
      await prisma.category.deleteMany({
        where: { id: { in: createdIds.categoryIds } },
      });
    }
    await prisma.$disconnect();
  });

  it('has seeded users with hashed passwords and distinct roles', async () => {
    const users = await prisma.user.findMany();
    expect(users.length).toBeGreaterThanOrEqual(4);

    const roles = new Set(users.map((u) => u.role));
    expect(roles.has('ADMIN')).toBe(true);
    expect(roles.has('MODERATOR')).toBe(true);
    expect(roles.has('MEMBER')).toBe(true);

    for (const user of users) {
      expect(user.passwordHash).toMatch(/^scrypt:/);
      expect(user.passwordHash).not.toContain('DevPass123!');
    }
  });

  it('loads forum relationships including tags, nested comments, votes, and bookmarks', async () => {
    const post = await prisma.post.findUnique({
      where: { slug: 'organizing-react-features-cleanly' },
      include: {
        author: true,
        category: true,
        tags: true,
        comments: { include: { replies: true } },
        votes: true,
      },
    });

    expect(post).not.toBeNull();
    expect(post.author.username).toBe('liam_dev');
    expect(post.category.slug).toBe('web-development');
    expect(post.tags.length).toBeGreaterThanOrEqual(2);
    expect(post.votes.length).toBeGreaterThanOrEqual(2);

    const parentComment = post.comments.find((c) => c.parentId === null);
    expect(parentComment).toBeDefined();
    expect(parentComment.replies.length).toBeGreaterThanOrEqual(1);
  });

  it('loads public chat channels, direct conversations, notifications, and reports', async () => {
    const channel = await prisma.chatChannel.findUnique({
      where: { slug: 'general-lobby' },
      include: { members: true, messages: true },
    });
    expect(channel).not.toBeNull();
    expect(channel.members.length).toBeGreaterThanOrEqual(4);
    expect(channel.messages.length).toBeGreaterThanOrEqual(2);

    const conversation = await prisma.conversation.findFirst({
      include: { members: true, messages: true },
    });
    expect(conversation).not.toBeNull();
    expect(conversation.members.length).toBe(2);
    expect(conversation.messages.length).toBeGreaterThanOrEqual(1);

    const [notificationCount, reportCount] = await Promise.all([
      prisma.notification.count(),
      prisma.report.count(),
    ]);
    expect(notificationCount).toBeGreaterThanOrEqual(2);
    expect(reportCount).toBeGreaterThanOrEqual(1);
  });

  it('enforces unique constraints on votes, bookmarks, channel memberships, and conversation memberships', async () => {
    const suffix = Date.now();
    const user = await prisma.user.create({
      data: {
        username: `test_user_${suffix}`,
        email: `test_user_${suffix}@example.com`,
        passwordHash: 'scrypt:test:hash',
        displayName: 'Test User',
      },
    });
    createdIds.userIds.push(user.id);

    const category = await prisma.category.create({
      data: {
        name: `Test Cat ${suffix}`,
        slug: `test-cat-${suffix}`,
      },
    });
    createdIds.categoryIds.push(category.id);

    const post = await prisma.post.create({
      data: {
        title: 'Constraint Test Post',
        slug: `constraint-test-post-${suffix}`,
        content: 'Testing unique constraints.',
        authorId: user.id,
        categoryId: category.id,
      },
    });

    // Duplicate vote should fail with P2002
    await prisma.vote.create({
      data: { userId: user.id, postId: post.id, value: 1 },
    });
    await expect(
      prisma.vote.create({
        data: { userId: user.id, postId: post.id, value: -1 },
      })
    ).rejects.toMatchObject({ code: 'P2002' });

    // Duplicate bookmark should fail with P2002
    await prisma.bookmark.create({
      data: { userId: user.id, postId: post.id },
    });
    await expect(
      prisma.bookmark.create({
        data: { userId: user.id, postId: post.id },
      })
    ).rejects.toMatchObject({ code: 'P2002' });

    // Duplicate channel membership should fail with P2002
    const channel = await prisma.chatChannel.create({
      data: {
        name: `Test Channel ${suffix}`,
        slug: `test-channel-${suffix}`,
        createdById: user.id,
      },
    });
    createdIds.channelIds.push(channel.id);

    await prisma.channelMember.create({
      data: { channelId: channel.id, userId: user.id },
    });
    await expect(
      prisma.channelMember.create({
        data: { channelId: channel.id, userId: user.id },
      })
    ).rejects.toMatchObject({ code: 'P2002' });

    // Duplicate conversation membership should fail with P2002
    const conversation = await prisma.conversation.create({ data: {} });
    createdIds.conversationIds.push(conversation.id);

    await prisma.conversationMember.create({
      data: { conversationId: conversation.id, userId: user.id },
    });
    await expect(
      prisma.conversationMember.create({
        data: { conversationId: conversation.id, userId: user.id },
      })
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('enforces safe foreign-key deletion behavior (Restrict, SetNull, Cascade)', async () => {
    const suffix = Date.now() + 1;
    const user = await prisma.user.create({
      data: {
        username: `fk_user_${suffix}`,
        email: `fk_user_${suffix}@example.com`,
        passwordHash: 'scrypt:test:hash',
        displayName: 'FK User',
      },
    });
    createdIds.userIds.push(user.id);

    const category = await prisma.category.create({
      data: {
        name: `FK Cat ${suffix}`,
        slug: `fk-cat-${suffix}`,
      },
    });
    createdIds.categoryIds.push(category.id);

    const post = await prisma.post.create({
      data: {
        title: 'FK Test Post',
        slug: `fk-test-post-${suffix}`,
        content: 'Testing FK delete rules.',
        authorId: user.id,
        categoryId: category.id,
      },
    });

    // Restrict: deleting a category with posts must fail with P2003
    await expect(
      prisma.category.delete({ where: { id: category.id } })
    ).rejects.toMatchObject({ code: 'P2003' });

    // SetNull: deleting parent comment sets child's parentId to null
    const parent = await prisma.comment.create({
      data: { content: 'Parent', postId: post.id, authorId: user.id },
    });
    const child = await prisma.comment.create({
      data: {
        content: 'Child reply',
        postId: post.id,
        authorId: user.id,
        parentId: parent.id,
      },
    });

    await prisma.comment.delete({ where: { id: parent.id } });
    const updatedChild = await prisma.comment.findUnique({
      where: { id: child.id },
    });
    expect(updatedChild).not.toBeNull();
    expect(updatedChild.parentId).toBeNull();

    // Cascade: deleting the post removes its remaining comments
    await prisma.post.delete({ where: { id: post.id } });
    const deletedChild = await prisma.comment.findUnique({
      where: { id: child.id },
    });
    expect(deletedChild).toBeNull();
  });
});
