import { USER_STATUSES } from '../config/constants.js';
import { prisma } from '../config/prisma.js';

export function getChannelRoomName(channelId) {
  return `channel:${channelId}`;
}

export function getConversationRoomName(conversationId) {
  return `conversation:${conversationId}`;
}

export function getUserRoomName(userId) {
  return `user:${userId}`;
}

export function evictUserFromChannelRoom(io, userId, channelId) {
  if (!io || !userId || !channelId) {
    return;
  }
  io.in(getUserRoomName(userId)).socketsLeave(getChannelRoomName(channelId));
}

export function evictUserFromConversationRoom(io, userId, conversationId) {
  if (!io || !userId || !conversationId) {
    return;
  }
  io.in(getUserRoomName(userId)).socketsLeave(
    getConversationRoomName(conversationId)
  );
}

export function disconnectUserSockets(io, userId) {
  if (!io || !userId) {
    return;
  }
  io.in(getUserRoomName(userId)).disconnectSockets(true);
}

/**
 * Verifies every connected socket in `channel:<channelId>` still belongs to an
 * ACTIVE user who is currently a ChannelMember before emitting `message:new`.
 * Any suspended/inactive or removed sockets are evicted before delivery.
 */
export async function broadcastChannelMessage(io, channelId, message) {
  const room = getChannelRoomName(channelId);
  const socketsInRoom = await io.in(room).fetchSockets();

  if (socketsInRoom.length === 0) {
    return;
  }

  const connectedUserIds = [
    ...new Set(socketsInRoom.map((s) => s.user?.id).filter(Boolean)),
  ];

  if (connectedUserIds.length === 0) {
    return;
  }

  const [activeUsers, memberships] = await Promise.all([
    prisma.user.findMany({
      where: {
        id: { in: connectedUserIds },
        status: USER_STATUSES.ACTIVE,
      },
      select: { id: true },
    }),
    prisma.channelMember.findMany({
      where: {
        channelId,
        userId: { in: connectedUserIds },
      },
      select: { userId: true },
    }),
  ]);

  const activeUserIds = new Set(activeUsers.map((u) => u.id));
  const memberUserIds = new Set(memberships.map((m) => m.userId));

  for (const userId of connectedUserIds) {
    if (!activeUserIds.has(userId)) {
      disconnectUserSockets(io, userId);
    } else if (!memberUserIds.has(userId)) {
      evictUserFromChannelRoom(io, userId, channelId);
    }
  }

  for (const socket of socketsInRoom) {
    const uid = socket.user?.id;
    if (uid && activeUserIds.has(uid) && memberUserIds.has(uid)) {
      socket.emit('message:new', { message });
    }
  }
}

/**
 * Verifies every connected socket in `conversation:<conversationId>` still belongs
 * to an ACTIVE user who is a ConversationMember before emitting `direct-message:new`.
 */
export async function broadcastDirectMessage(io, conversationId, message) {
  const room = getConversationRoomName(conversationId);
  const socketsInRoom = await io.in(room).fetchSockets();

  if (socketsInRoom.length === 0) {
    return;
  }

  const connectedUserIds = [
    ...new Set(socketsInRoom.map((s) => s.user?.id).filter(Boolean)),
  ];

  if (connectedUserIds.length === 0) {
    return;
  }

  const [activeUsers, memberships] = await Promise.all([
    prisma.user.findMany({
      where: {
        id: { in: connectedUserIds },
        status: USER_STATUSES.ACTIVE,
      },
      select: { id: true },
    }),
    prisma.conversationMember.findMany({
      where: {
        conversationId,
        userId: { in: connectedUserIds },
      },
      select: { userId: true },
    }),
  ]);

  const activeUserIds = new Set(activeUsers.map((u) => u.id));
  const memberUserIds = new Set(memberships.map((m) => m.userId));

  for (const userId of connectedUserIds) {
    if (!activeUserIds.has(userId)) {
      disconnectUserSockets(io, userId);
    } else if (!memberUserIds.has(userId)) {
      evictUserFromConversationRoom(io, userId, conversationId);
    }
  }

  for (const socket of socketsInRoom) {
    const uid = socket.user?.id;
    if (uid && activeUserIds.has(uid) && memberUserIds.has(uid)) {
      socket.emit('direct-message:new', { message });
    }
  }
}
