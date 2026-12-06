import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import {
  createComment,
  createReply,
  deleteComment,
  listComments,
  updateComment,
} from './comment.controller.js';

export const postCommentRoutes = Router({ mergeParams: true });

postCommentRoutes.get('/', listComments);
postCommentRoutes.post('/', requireAuth, createComment);
postCommentRoutes.post('/:commentId/replies', requireAuth, createReply);

export const commentRoutes = Router();

commentRoutes.put('/:id', requireAuth, updateComment);
commentRoutes.delete('/:id', requireAuth, deleteComment);

export default commentRoutes;
