import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import {
  createBookmark,
  getBookmarkStatus,
  listBookmarks,
  removeBookmark,
} from './bookmark.controller.js';

export const postBookmarkRoutes = Router({ mergeParams: true });

postBookmarkRoutes.get('/', requireAuth, getBookmarkStatus);
postBookmarkRoutes.post('/', requireAuth, createBookmark);
postBookmarkRoutes.delete('/', requireAuth, removeBookmark);

export const bookmarkRoutes = Router();

bookmarkRoutes.get('/', requireAuth, listBookmarks);

export default bookmarkRoutes;
