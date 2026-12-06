import { Router } from 'express';
import { optionalAuth, requireAuth } from '../../middleware/auth.js';
import { getPostVotes, voteOnPost } from './vote.controller.js';

const router = Router({ mergeParams: true });

router.get('/', optionalAuth, getPostVotes);
router.post('/', requireAuth, voteOnPost);

export default router;
