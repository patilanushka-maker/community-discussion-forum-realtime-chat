import {
  parseConversationId,
  validateMessageContent,
} from '../modules/chat/chat.validator.js';
import {
  assertActiveUserAndConversationMembership,
  createDirectMessage,
} from '../modules/chat/directMessage.service.js';
import { AppError } from '../utils/AppError.js';
import {
  broadcastDirectMessage,
  getConversationRoomName,
} from './roomManager.js';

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

export function registerDirectMessageHandlers(io, socket) {
  socket.on('conversation:join', async (payload, ack) => {
    try {
      if (!socket.user?.id) {
        throw new AppError('Authentication required', 401);
      }

      const conversationId = parseConversationId(payload?.conversationId);
      await assertActiveUserAndConversationMembership(
        socket.user.id,
        conversationId
      );

      const room = getConversationRoomName(conversationId);
      await socket.join(room);

      sendAck(ack, {
        status: 'ok',
        data: { conversationId, room },
      });
    } catch (error) {
      sendAck(
        ack,
        toSafeErrorResponse(error, 'Failed to join conversation room')
      );
    }
  });

  socket.on('conversation:leave', async (payload, ack) => {
    try {
      if (!socket.user?.id) {
        throw new AppError('Authentication required', 401);
      }

      const conversationId = parseConversationId(payload?.conversationId);
      const room = getConversationRoomName(conversationId);
      await socket.leave(room);

      sendAck(ack, {
        status: 'ok',
        data: { conversationId, room },
      });
    } catch (error) {
      sendAck(
        ack,
        toSafeErrorResponse(error, 'Failed to leave conversation room')
      );
    }
  });

  socket.on('direct-message:send', async (payload, ack) => {
    try {
      if (!socket.user?.id) {
        throw new AppError('Authentication required', 401);
      }

      const conversationId = parseConversationId(payload?.conversationId);
      const content = validateMessageContent(payload?.content);

      const message = await createDirectMessage(
        conversationId,
        socket.user.id,
        content
      );

      await broadcastDirectMessage(io, conversationId, message);

      sendAck(ack, {
        status: 'ok',
        data: { message },
      });
    } catch (error) {
      sendAck(
        ack,
        toSafeErrorResponse(error, 'Failed to send direct message')
      );
    }
  });
}
