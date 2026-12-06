import { PrismaClient } from '@prisma/client';
import {
  CHANNEL_MEMBER_ROLES,
  COMMENT_STATUSES,
  NOTIFICATION_TYPES,
  POST_STATUSES,
  REPORT_STATUSES,
  REPORT_TARGET_TYPES,
  USER_ROLES,
  USER_STATUSES,
  VOTE_VALUES,
} from '../src/config/constants.js';
import { hashPassword } from '../src/utils/password.js';

const prisma = new PrismaClient();

// Development-only fictional password used only for local seed accounts.
const DEV_SEED_PASSWORD = 'DevPass123!';

async function seed() {
  // 1. Fictional sample users with different roles
  const userDefinitions = [
    {
      username: 'alice_admin',
      email: 'alice.admin@example.com',
      passwordHash: await hashPassword(DEV_SEED_PASSWORD),
      displayName: 'Alice Mercer',
      bio: 'Community administrator and platform maintainer.',
      role: USER_ROLES.ADMIN,
      status: USER_STATUSES.ACTIVE,
    },
    {
      username: 'maya_mod',
      email: 'maya.mod@example.com',
      passwordHash: await hashPassword(DEV_SEED_PASSWORD),
      displayName: 'Maya Patel',
      bio: 'Forum moderator focused on constructive technical discussions.',
      role: USER_ROLES.MODERATOR,
      status: USER_STATUSES.ACTIVE,
    },
    {
      username: 'liam_dev',
      email: 'liam.dev@example.com',
      passwordHash: await hashPassword(DEV_SEED_PASSWORD),
      displayName: 'Liam Chen',
      bio: 'Full-stack learner exploring React and Node.js.',
      role: USER_ROLES.MEMBER,
      status: USER_STATUSES.ACTIVE,
    },
    {
      username: 'priya_ui',
      email: 'priya.ui@example.com',
      passwordHash: await hashPassword(DEV_SEED_PASSWORD),
      displayName: 'Priya Nair',
      bio: 'Frontend developer interested in accessible CSS layouts.',
      role: USER_ROLES.MEMBER,
      status: USER_STATUSES.ACTIVE,
    },
  ];

  const users = {};
  for (const data of userDefinitions) {
    users[data.username] = await prisma.user.upsert({
      where: { username: data.username },
      update: {
        displayName: data.displayName,
        bio: data.bio,
        role: data.role,
        status: data.status,
      },
      create: data,
    });
  }

  // 2. Sample categories
  const categoryDefinitions = [
    {
      name: 'General Discussion',
      slug: 'general-discussion',
      description: 'Community announcements, introductions, and open topics.',
    },
    {
      name: 'Web Development',
      slug: 'web-development',
      description: 'Questions and guides on React, Node.js, CSS, and databases.',
    },
    {
      name: 'Project Showcase',
      slug: 'project-showcase',
      description: 'Share portfolio builds and receive constructive feedback.',
    },
  ];

  const categories = {};
  for (const data of categoryDefinitions) {
    categories[data.slug] = await prisma.category.upsert({
      where: { slug: data.slug },
      update: { name: data.name, description: data.description },
      create: data,
    });
  }

  // 3. Sample tags
  const tagDefinitions = [
    { name: 'JavaScript', slug: 'javascript' },
    { name: 'React', slug: 'react' },
    { name: 'Node.js', slug: 'nodejs' },
    { name: 'Architecture', slug: 'architecture' },
  ];

  const tags = {};
  for (const data of tagDefinitions) {
    tags[data.slug] = await prisma.tag.upsert({
      where: { slug: data.slug },
      update: { name: data.name },
      create: data,
    });
  }

  // 4. Sample posts
  const welcomePost = await prisma.post.upsert({
    where: { slug: 'welcome-to-the-community-forum' },
    update: {},
    create: {
      title: 'Welcome to the Community Discussion Forum',
      slug: 'welcome-to-the-community-forum',
      content:
        'Introduce yourself, ask technical questions, and jump into our real-time chat channels.',
      status: POST_STATUSES.PUBLISHED,
      isPinned: true,
      authorId: users.alice_admin.id,
      categoryId: categories['general-discussion'].id,
      tags: {
        connect: [{ id: tags.architecture.id }],
      },
    },
  });

  const reactPost = await prisma.post.upsert({
    where: { slug: 'organizing-react-features-cleanly' },
    update: {},
    create: {
      title: 'Organizing React Features Cleanly in Student Projects',
      slug: 'organizing-react-features-cleanly',
      content:
        'Grouping domain UI under src/features keeps components easy to locate as your app grows.',
      status: POST_STATUSES.PUBLISHED,
      isPinned: false,
      authorId: users.liam_dev.id,
      categoryId: categories['web-development'].id,
      tags: {
        connect: [{ id: tags.react.id }, { id: tags.javascript.id }],
      },
    },
  });

  const expressPost = await prisma.post.upsert({
    where: { slug: 'modular-express-and-prisma-patterns' },
    update: {},
    create: {
      title: 'Modular Express and Prisma Patterns for SQLite',
      slug: 'modular-express-and-prisma-patterns',
      content:
        'Keeping routes, controllers, and services separate makes API testing with Supertest straightforward.',
      status: POST_STATUSES.PUBLISHED,
      isPinned: false,
      authorId: users.priya_ui.id,
      categoryId: categories['project-showcase'].id,
      tags: {
        connect: [{ id: tags.nodejs.id }, { id: tags.architecture.id }],
      },
    },
  });

  // 5. Sample comments (including nested reply)
  let rootComment = await prisma.comment.findFirst({
    where: {
      postId: reactPost.id,
      authorId: users.priya_ui.id,
      parentId: null,
    },
  });
  if (!rootComment) {
    rootComment = await prisma.comment.create({
      data: {
        content:
          'Great breakdown! Feature folders also make writing Vitest suites much cleaner.',
        status: COMMENT_STATUSES.VISIBLE,
        postId: reactPost.id,
        authorId: users.priya_ui.id,
      },
    });
  }

  const nestedReply = await prisma.comment.findFirst({
    where: {
      postId: reactPost.id,
      authorId: users.liam_dev.id,
      parentId: rootComment.id,
    },
  });
  if (!nestedReply) {
    await prisma.comment.create({
      data: {
        content: 'Agreed! Co-locating feature logic keeps imports predictable.',
        status: COMMENT_STATUSES.VISIBLE,
        postId: reactPost.id,
        authorId: users.liam_dev.id,
        parentId: rootComment.id,
      },
    });
  }

  // 6. Sample votes
  const votePairs = [
    { userId: users.priya_ui.id, postId: reactPost.id, value: VOTE_VALUES.UPVOTE },
    { userId: users.maya_mod.id, postId: reactPost.id, value: VOTE_VALUES.UPVOTE },
    { userId: users.liam_dev.id, postId: expressPost.id, value: VOTE_VALUES.UPVOTE },
    { userId: users.liam_dev.id, postId: welcomePost.id, value: VOTE_VALUES.UPVOTE },
  ];
  for (const vote of votePairs) {
    await prisma.vote.upsert({
      where: {
        userId_postId: { userId: vote.userId, postId: vote.postId },
      },
      update: { value: vote.value },
      create: vote,
    });
  }

  // 7. Sample bookmarks
  const bookmarkPairs = [
    { userId: users.liam_dev.id, postId: expressPost.id },
    { userId: users.priya_ui.id, postId: welcomePost.id },
  ];
  for (const bookmark of bookmarkPairs) {
    await prisma.bookmark.upsert({
      where: {
        userId_postId: { userId: bookmark.userId, postId: bookmark.postId },
      },
      update: {},
      create: bookmark,
    });
  }

  // 8. Sample public chat channels, memberships, and messages
  const generalChannel = await prisma.chatChannel.upsert({
    where: { slug: 'general-lobby' },
    update: {},
    create: {
      name: 'General Lobby',
      slug: 'general-lobby',
      description: 'Main community chat room for everyday conversations.',
      isPublic: true,
      createdById: users.alice_admin.id,
    },
  });

  const devHelpChannel = await prisma.chatChannel.upsert({
    where: { slug: 'dev-help' },
    update: {},
    create: {
      name: 'Dev Help',
      slug: 'dev-help',
      description: 'Live troubleshooting for frontend, backend, and database topics.',
      isPublic: true,
      createdById: users.maya_mod.id,
    },
  });

  const channelMemberships = [
    {
      channelId: generalChannel.id,
      userId: users.alice_admin.id,
      role: CHANNEL_MEMBER_ROLES.OWNER,
    },
    {
      channelId: generalChannel.id,
      userId: users.maya_mod.id,
      role: CHANNEL_MEMBER_ROLES.MODERATOR,
    },
    {
      channelId: generalChannel.id,
      userId: users.liam_dev.id,
      role: CHANNEL_MEMBER_ROLES.MEMBER,
    },
    {
      channelId: generalChannel.id,
      userId: users.priya_ui.id,
      role: CHANNEL_MEMBER_ROLES.MEMBER,
    },
    {
      channelId: devHelpChannel.id,
      userId: users.maya_mod.id,
      role: CHANNEL_MEMBER_ROLES.OWNER,
    },
    {
      channelId: devHelpChannel.id,
      userId: users.liam_dev.id,
      role: CHANNEL_MEMBER_ROLES.MEMBER,
    },
  ];
  for (const membership of channelMemberships) {
    await prisma.channelMember.upsert({
      where: {
        channelId_userId: {
          channelId: membership.channelId,
          userId: membership.userId,
        },
      },
      update: { role: membership.role },
      create: membership,
    });
  }

  const existingChannelMsg = await prisma.message.findFirst({
    where: {
      channelId: generalChannel.id,
      senderId: users.alice_admin.id,
    },
  });
  if (!existingChannelMsg) {
    await prisma.message.createMany({
      data: [
        {
          content: 'Welcome to #general-lobby! Feel free to say hello.',
          senderId: users.alice_admin.id,
          channelId: generalChannel.id,
        },
        {
          content: 'Hi everyone! Excited to collaborate on full-stack topics.',
          senderId: users.liam_dev.id,
          channelId: generalChannel.id,
        },
        {
          content: 'Drop your Prisma or Express questions here anytime.',
          senderId: users.maya_mod.id,
          channelId: devHelpChannel.id,
        },
      ],
    });
  }

  // 9. Sample direct conversation between Liam and Priya
  let directConversation = await prisma.conversation.findFirst({
    where: {
      AND: [
        { members: { some: { userId: users.liam_dev.id } } },
        { members: { some: { userId: users.priya_ui.id } } },
      ],
    },
  });
  if (!directConversation) {
    directConversation = await prisma.conversation.create({
      data: {
        members: {
          create: [
            { userId: users.liam_dev.id },
            { userId: users.priya_ui.id },
          ],
        },
      },
    });
  }

  const existingDm = await prisma.message.findFirst({
    where: {
      conversationId: directConversation.id,
      senderId: users.priya_ui.id,
    },
  });
  if (!existingDm) {
    await prisma.message.create({
      data: {
        content: 'Hey Liam, thanks for the feedback on my Express post!',
        senderId: users.priya_ui.id,
        conversationId: directConversation.id,
      },
    });
  }

  // 10. Sample notifications
  const existingNotif = await prisma.notification.findFirst({
    where: {
      userId: users.liam_dev.id,
      actorId: users.priya_ui.id,
      type: NOTIFICATION_TYPES.POST_COMMENT,
    },
  });
  if (!existingNotif) {
    await prisma.notification.createMany({
      data: [
        {
          userId: users.liam_dev.id,
          actorId: users.priya_ui.id,
          type: NOTIFICATION_TYPES.POST_COMMENT,
          message: 'Priya Nair commented on your post.',
          link: `/posts/${reactPost.slug}`,
          isRead: false,
        },
        {
          userId: users.liam_dev.id,
          actorId: users.priya_ui.id,
          type: NOTIFICATION_TYPES.DIRECT_MESSAGE,
          message: 'Priya Nair sent you a direct message.',
          link: `/chat/conversations/${directConversation.id}`,
          isRead: false,
        },
      ],
    });
  }

  // 11. Sample moderation reports
  const existingReport = await prisma.report.findFirst({
    where: {
      reporterId: users.liam_dev.id,
      postId: expressPost.id,
      targetType: REPORT_TARGET_TYPES.POST,
    },
  });
  if (!existingReport) {
    await prisma.report.create({
      data: {
        reporterId: users.liam_dev.id,
        targetType: REPORT_TARGET_TYPES.POST,
        postId: expressPost.id,
        reason: 'Sample resolved moderation report for testing workflows.',
        status: REPORT_STATUSES.RESOLVED,
        reviewedById: users.maya_mod.id,
        resolutionNote: 'Reviewed and confirmed post follows community guidelines.',
      },
    });
  }

  console.log('Seed completed successfully.');
}

seed()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
