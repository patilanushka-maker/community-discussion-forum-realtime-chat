import { USER_STATUSES } from '../../config/constants.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/AppError.js';

const SAFE_USER_SELECT = {
  id: true,
  username: true,
  displayName: true,
  avatarUrl: true,
  role: true,
};

function formatDirectMessage(msg) {
  return {
    id: msg.id,
    content: msg.content,
    channelId: msg.channelId,
    conversationId: msg.conversationId,
    senderId: msg.senderId,
    sender: msg.sender,
    createdAt: msg.createdAt,
    updatedAt: msg.updatedAt,
  };
}

function formatConversation(conversation, currentUserId) {
  const otherMember = (conversation.members || []).find(
    (m) => m.userId !== currentUserId
  );
  const latestMsg =
    Array.isArray(conversation.messages) && conversation.messages.length > 0
      ? formatDirectMessage(conversation.messages[0])
      : null;

  return {
    id: conversation.id,
    otherParticipant: otherMember ? otherMember.user : null,
    lastMessage: latestMsg,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
  };
}

export async function assertActiveUserAndConversationMembership(
  userId,
  conversationId
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, status: true },
  });

  if (!user) {
    throw new AppError('Authentication required', 401);
  }

  if (user.status !== USER_STATUSES.ACTIVE) {
    throw new AppError('Account is inactive', 403);
  }

  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    select: { id: true },
  });

  if (!conversation) {
    throw new AppError('Conversation not found', 404);
  }

  const membership = await prisma.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId, userId } },
    select: { id: true },
  });

  if (!membership) {
    throw new AppError('Conversation membership required', 403);
  }

  return { user, conversation, membership };
}

export async function startOrGetConversation(currentUserId, recipientId) {
  if (currentUserId === recipientId) {
    throw new AppError('Cannot start a conversation with yourself', 400);
  }

  const recipient = await prisma.user.findUnique({
    where: { id: recipientId },
    select: { id: true, status: true },
  });

  if (!recipient) {
    throw new AppError('Recipient user not found', 404);
  }

  if (recipient.status !== USER_STATUSES.ACTIVE) {
    throw new AppError('Recipient user is not active', 400);
  }

  const conversationInclude = {
    members: {
      include: { user: { select: SAFE_USER_SELECT } },
    },
    messages: {
      where: { channelId: null },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 1,
      include: { sender: { select: SAFE_USER_SELECT } },
    },
  };

  // Find existing 1-on-1 conversation between these exact two users
  const existingCandidates = await prisma.conversation.findMany({
    where: {
      AND: [
        { members: { some: { userId: currentUserId } } },
        { members: { some: { userId: recipientId } } },
      ],
    },
    include: conversationInclude,
  });

  const existing = existingCandidates.find((c) => c.members.length === 2);
  if (existing) {
    return {
      conversation: formatConversation(existing, currentUserId),
      created: false,
    };
  }

  const created = await prisma.conversation.create({
    data: {
      members: {
        create: [{ userId: currentUserId }, { userId: recipientId }],
      },
    },
    include: conversationInclude,
  });

  return {
    conversation: formatConversation(created, currentUserId),
    created: true,
  };
}

export async function listUserConversations(userId) {
  const conversations = await prisma.conversation.findMany({
    where: {
      members: {
        some: { userId },
      },
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    include: {
      members: {
        include: { user: { select: SAFE_USER_SELECT } },
      },
      messages: {
        where: { channelId: null },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 1,
        include: { sender: { select: SAFE_USER_SELECT } },
      },
    },
  });

  return conversations.map((c) => formatConversation(c, userId));
}

export async function listConversationMessages(
  conversationId,
  userId,
  { page, limit }
) {
  await assertActiveUserAndConversationMembership(userId, conversationId);

  const where = {
    conversationId,
    channelId: null,
  };

  const skip = (page - 1) * limit;

  const [rows, total] = await Promise.all([
    prisma.message.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip,
      take: limit,
      include: {
        sender: { select: SAFE_USER_SELECT },
      },
    }),
    prisma.message.count({ where }),
  ]);

  const messages = rows.reverse().map(formatDirectMessage);

  return {
    messages,
    pagination: {
      page,
      limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    },
  };
}

export async function createDirectMessage(conversationId, userId, content) {
  await assertActiveUserAndConversationMembership(userId, conversationId);

  const created = await prisma.$transaction(async (tx) => {
    const msg = await tx.message.create({
      data: {
        content,
        senderId: userId,
        channelId: null,
        conversationId,
      },
      include: {
        sender: { select: SAFE_USER_SELECT },
      },
    });

    await tx.conversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });

    return msg;
  });

  return formatDirectMessage(created);
}

export async function listChattableUsers(
  currentUserId,
  { search = '', limit = 20 } = {}
) {
  const query = typeof search === 'string' ? search.trim().toLowerCase() : '';
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 25);

  const users = await prisma.user.findMany({
    where: {
      status: USER_STATUSES.ACTIVE,
      NOT: { id: currentUserId },
    },
    orderBy: [{ displayName: 'asc' }, { id: 'asc' }],
    take: 100,
    select: SAFE_USER_SELECT,
  });

  if (!query) {
    return users.slice(0, safeLimit);
  }

  return users
    .filter(
      (u) =>
        u.displayName.toLowerCase().includes(query) ||
        u.username.toLowerCase().includes(query)
    )
    .slice(0, safeLimit);
}
