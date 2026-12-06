import {
  assertActiveUserAndChannelMembership,
  createChannelMessage,
} from '../modules/chat/chat.service.js';
import {
  parseChannelId,
  validateMessageContent,
} from '../modules/chat/chat.validator.js';
import { AppError } from '../utils/AppError.js';
import {
  broadcastChannelMessage,
  getChannelRoomName,
} from './roomManager.js';

export { getChannelRoomName };

function sendAck(ack, payload) {
  if (typeof ack === 'function') {
    ack(payload);
  }
}

function toSafeErrorResponse(error, fallbackMessage) {
  if (error instanceof AppError) {
    return {
      status: 'error',
      message: error.message,
    };
  }
  return {
    status: 'error',
    message: fallbackMessage,
  };
}

export function registerChannelHandlers(io, socket) {
  socket.on('channel:join', async (payload, ack) => {
    try {
      if (!socket.user?.id) {
        throw new AppError('Authentication required', 401);
      }

      const channelId = parseChannelId(payload?.channelId);
      await assertActiveUserAndChannelMembership(socket.user.id, channelId);

      const room = getChannelRoomName(channelId);
      await socket.join(room);

      sendAck(ack, {
        status: 'ok',
        data: { channelId, room },
      });
    } catch (error) {
      sendAck(ack, toSafeErrorResponse(error, 'Failed to join channel room'));
    }
  });

  socket.on('channel:leave', async (payload, ack) => {
    try {
      if (!socket.user?.id) {
        throw new AppError('Authentication required', 401);
      }

      const channelId = parseChannelId(payload?.channelId);
      const room = getChannelRoomName(channelId);
      await socket.leave(room);

      sendAck(ack, {
        status: 'ok',
        data: { channelId, room },
      });
    } catch (error) {
      sendAck(ack, toSafeErrorResponse(error, 'Failed to leave channel room'));
    }
  });

  socket.on('message:send', async (payload, ack) => {
    try {
      if (!socket.user?.id) {
        throw new AppError('Authentication required', 401);
      }

      const channelId = parseChannelId(payload?.channelId);
      const content = validateMessageContent(payload?.content);

      const message = await createChannelMessage(
        channelId,
        socket.user.id,
        content
      );

      // Broadcast only after persistence, verifying every recipient in the room
      // still has an ACTIVE account and active ChannelMember row.
      await broadcastChannelMessage(io, channelId, message);

      sendAck(ack, {
        status: 'ok',
        data: { message },
      });
    } catch (error) {
      sendAck(ack, toSafeErrorResponse(error, 'Failed to send message'));
    }
  });
}

