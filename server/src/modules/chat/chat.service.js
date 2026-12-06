import {
  CHANNEL_MEMBER_ROLES,
  USER_STATUSES,
} from '../../config/constants.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/AppError.js';

const SAFE_CREATOR_SELECT = {
  id: true,
  username: true,
  displayName: true,
  avatarUrl: true,
  role: true,
};

const SAFE_SENDER_SELECT = SAFE_CREATOR_SELECT;

function formatChannelSummary(channel, membership = null) {
  return {
    id: channel.id,
    name: channel.name,
    slug: channel.slug,
    description: channel.description,
    isPublic: channel.isPublic,
    memberCount: channel._count?.members ?? 0,
    isMember: Boolean(membership),
    memberRole: membership ? membership.role : null,
    createdAt: channel.createdAt,
    updatedAt: channel.updatedAt,
    ...(channel.createdBy ? { createdBy: channel.createdBy } : {}),
  };
}

export async function listPublicChannels(userId) {
  const channels = await prisma.chatChannel.findMany({
    where: { isPublic: true },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    include: {
      _count: { select: { members: true } },
      members: {
        where: { userId },
        select: { role: true },
      },
    },
  });

  return channels.map((channel) =>
    formatChannelSummary(channel, channel.members[0] || null)
  );
}

export async function getChannelById(channelId, userId) {
  const channel = await prisma.chatChannel.findUnique({
    where: { id: channelId },
    include: {
      createdBy: { select: SAFE_CREATOR_SELECT },
      _count: { select: { members: true } },
      members: {
        where: { userId },
        select: { role: true, joinedAt: true },
      },
    },
  });

  if (!channel) {
    throw new AppError('Channel not found', 404);
  }

  const membership = channel.members[0] || null;

  if (!channel.isPublic && !membership) {
    throw new AppError('You do not have access to this private channel', 403);
  }

  return formatChannelSummary(channel, membership);
}

export async function joinChannel(channelId, userId) {
  const channel = await prisma.chatChannel.findUnique({
    where: { id: channelId },
    select: { id: true, isPublic: true },
  });

  if (!channel) {
    throw new AppError('Channel not found', 404);
  }

  const existing = await prisma.channelMember.findUnique({
    where: { channelId_userId: { channelId, userId } },
    select: { id: true, role: true },
  });

  if (existing) {
    throw new AppError('You are already a member of this channel', 409);
  }

  if (!channel.isPublic) {
    throw new AppError(
      'Cannot join a private channel without authorization',
      403
    );
  }

  try {
    const membership = await prisma.channelMember.create({
      data: {
        channelId,
        userId,
        role: CHANNEL_MEMBER_ROLES.MEMBER,
      },
      select: {
        id: true,
        channelId: true,
        role: true,
        joinedAt: true,
      },
    });

    return {
      channelId: membership.channelId,
      isMember: true,
      memberRole: membership.role,
      joinedAt: membership.joinedAt,
    };
  } catch (error) {
    if (error?.code === 'P2002') {
      throw new AppError('You are already a member of this channel', 409);
    }
    throw error;
  }
}

export async function leaveChannel(channelId, userId) {
  const channel = await prisma.chatChannel.findUnique({
    where: { id: channelId },
    select: { id: true, isPublic: true },
  });

  if (!channel) {
    throw new AppError('Channel not found', 404);
  }

  const membership = await prisma.channelMember.findUnique({
    where: { channelId_userId: { channelId, userId } },
    select: { id: true, role: true },
  });

  if (!membership) {
    if (!channel.isPublic) {
      throw new AppError('You do not have access to this private channel', 403);
    }
    return {
      channelId,
      isMember: false,
      left: false,
    };
  }

  if (membership.role === CHANNEL_MEMBER_ROLES.OWNER) {
    const otherOwners = await prisma.channelMember.count({
      where: {
        channelId,
        role: CHANNEL_MEMBER_ROLES.OWNER,
        NOT: { userId },
      },
    });

    if (otherOwners === 0) {
      throw new AppError(
        'Channel owner cannot leave without another owner assigned',
        400
      );
    }
  }

  await prisma.channelMember.deleteMany({
    where: { channelId, userId },
  });

  return {
    channelId,
    isMember: false,
    left: true,
  };
}

export async function listUserChannels(userId) {
  const memberships = await prisma.channelMember.findMany({
    where: { userId },
    orderBy: [{ joinedAt: 'desc' }, { id: 'desc' }],
    include: {
      channel: {
        include: {
          _count: { select: { members: true } },
        },
      },
    },
  });

  return memberships.map((membership) => ({
    ...formatChannelSummary(membership.channel, membership),
    joinedAt: membership.joinedAt,
  }));
}

export async function assertActiveUserAndChannelMembership(userId, channelId) {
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

  const channel = await prisma.chatChannel.findUnique({
    where: { id: channelId },
    select: { id: true },
  });

  if (!channel) {
    throw new AppError('Channel not found', 404);
  }

  const membership = await prisma.channelMember.findUnique({
    where: { channelId_userId: { channelId, userId } },
    select: { id: true, role: true },
  });

  if (!membership) {
    throw new AppError('Channel membership required', 403);
  }

  return { user, channel, membership };
}

export async function listChannelMessages(channelId, userId, { page, limit }) {
  await assertActiveUserAndChannelMembership(userId, channelId);

  const where = {
    channelId,
    conversationId: null,
  };

  const skip = (page - 1) * limit;

  const [rows, total] = await Promise.all([
    prisma.message.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip,
      take: limit,
      include: {
        sender: { select: SAFE_SENDER_SELECT },
      },
    }),
    prisma.message.count({ where }),
  ]);

  const messages = rows.reverse().map((msg) => ({
    id: msg.id,
    content: msg.content,
    channelId: msg.channelId,
    conversationId: msg.conversationId,
    senderId: msg.senderId,
    sender: msg.sender,
    createdAt: msg.createdAt,
    updatedAt: msg.updatedAt,
  }));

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

export async function createChannelMessage(channelId, userId, content) {
  await assertActiveUserAndChannelMembership(userId, channelId);

  const created = await prisma.message.create({
    data: {
      content,
      senderId: userId,
      channelId,
      conversationId: null,
    },
    include: {
      sender: { select: SAFE_SENDER_SELECT },
    },
  });

  return {
    id: created.id,
    content: created.content,
    channelId: created.channelId,
    conversationId: created.conversationId,
    senderId: created.senderId,
    sender: created.sender,
    createdAt: created.createdAt,
    updatedAt: created.updatedAt,
  };
}
