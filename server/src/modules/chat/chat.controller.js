import { evictUserFromChannelRoom } from '../../sockets/roomManager.js';
import {
  getChannelById,
  joinChannel as joinChannelService,
  leaveChannel as leaveChannelService,
  listChannelMessages,
  listPublicChannels,
  listUserChannels,
} from './chat.service.js';
import {
  parseChannelId,
  parseConversationId,
  validateListMessagesQuery,
  validateStartConversationInput,
  validateUserSearchQuery,
} from './chat.validator.js';
import {
  listChattableUsers,
  listConversationMessages,
  listUserConversations,
  startOrGetConversation,
} from './directMessage.service.js';

export async function getChannels(req, res, next) {
  try {
    const channels = await listPublicChannels(req.user.id);
    return res.status(200).json({
      status: 'ok',
      message: 'Public channels retrieved',
      data: { channels },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getChannel(req, res, next) {
  try {
    const channelId = parseChannelId(req.params.channelId);
    const channel = await getChannelById(channelId, req.user.id);
    return res.status(200).json({
      status: 'ok',
      message: 'Channel retrieved',
      data: { channel },
    });
  } catch (error) {
    return next(error);
  }
}

export async function joinChannel(req, res, next) {
  try {
    const channelId = parseChannelId(req.params.channelId);
    const data = await joinChannelService(channelId, req.user.id);
    return res.status(201).json({
      status: 'ok',
      message: 'Joined channel',
      data,
    });
  } catch (error) {
    return next(error);
  }
}

export async function leaveChannel(req, res, next) {
  try {
    const channelId = parseChannelId(req.params.channelId);
    const data = await leaveChannelService(channelId, req.user.id);

    if (data.left) {
      evictUserFromChannelRoom(req.app.get('io'), req.user.id, channelId);
    }

    return res.status(200).json({
      status: 'ok',
      message: data.left ? 'Left channel' : 'You are not a member of this channel',
      data,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getMyChannels(req, res, next) {
  try {
    const channels = await listUserChannels(req.user.id);
    return res.status(200).json({
      status: 'ok',
      message: 'User channels retrieved',
      data: { channels },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getChannelMessages(req, res, next) {
  try {
    const channelId = parseChannelId(req.params.channelId);
    const query = validateListMessagesQuery(req.query);
    const data = await listChannelMessages(channelId, req.user.id, query);

    return res.status(200).json({
      status: 'ok',
      message: 'Channel messages retrieved',
      data,
    });
  } catch (error) {
    return next(error);
  }
}

export async function startConversation(req, res, next) {
  try {
    const { recipientId } = validateStartConversationInput(req.body);
    const result = await startOrGetConversation(req.user.id, recipientId);

    return res.status(result.created ? 201 : 200).json({
      status: 'ok',
      message: result.created
        ? 'Conversation started'
        : 'Existing conversation retrieved',
      data: { conversation: result.conversation },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getConversations(req, res, next) {
  try {
    const conversations = await listUserConversations(req.user.id);
    return res.status(200).json({
      status: 'ok',
      message: 'Conversations retrieved',
      data: { conversations },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getConversationMessages(req, res, next) {
  try {
    const conversationId = parseConversationId(req.params.conversationId);
    const query = validateListMessagesQuery(req.query);
    const data = await listConversationMessages(
      conversationId,
      req.user.id,
      query
    );

    return res.status(200).json({
      status: 'ok',
      message: 'Conversation messages retrieved',
      data,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getChattableUsers(req, res, next) {
  try {
    const query = validateUserSearchQuery(req.query);
    const users = await listChattableUsers(req.user.id, query);

    return res.status(200).json({
      status: 'ok',
      message: 'Users retrieved',
      data: { users },
    });
  } catch (error) {
    return next(error);
  }
}
