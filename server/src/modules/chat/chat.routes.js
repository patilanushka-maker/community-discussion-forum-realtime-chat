import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import {
  getChannel,
  getChannelMessages,
  getChannels,
  getChattableUsers,
  getConversationMessages,
  getConversations,
  getMyChannels,
  joinChannel,
  leaveChannel,
  startConversation,
} from './chat.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/channels', getChannels);
router.get('/channels/:channelId', getChannel);
router.get('/channels/:channelId/messages', getChannelMessages);
router.post('/channels/:channelId/join', joinChannel);
router.delete('/channels/:channelId/leave', leaveChannel);
router.get('/my-channels', getMyChannels);

router.post('/conversations', startConversation);
router.get('/conversations', getConversations);
router.get('/conversations/:conversationId/messages', getConversationMessages);
router.get('/users', getChattableUsers);

export default router;
