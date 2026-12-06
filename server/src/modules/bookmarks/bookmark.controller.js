import {
  createBookmark as createBookmarkService,
  getBookmarkStatus as getBookmarkStatusService,
  listUserBookmarks,
  removeBookmark as removeBookmarkService,
} from './bookmark.service.js';
import {
  parsePostId,
  validateListBookmarksQuery,
} from './bookmark.validator.js';

export async function getBookmarkStatus(req, res, next) {
  try {
    const postId = parsePostId(req.params.postId);
    const data = await getBookmarkStatusService(postId, req.user.id);

    return res.status(200).json({
      status: 'ok',
      message: 'Bookmark status retrieved',
      data,
    });
  } catch (error) {
    return next(error);
  }
}

export async function createBookmark(req, res, next) {
  try {
    const postId = parsePostId(req.params.postId);
    const data = await createBookmarkService(postId, req.user.id);

    return res.status(201).json({
      status: 'ok',
      message: 'Post bookmarked',
      data,
    });
  } catch (error) {
    return next(error);
  }
}

export async function removeBookmark(req, res, next) {
  try {
    const postId = parsePostId(req.params.postId);
    const data = await removeBookmarkService(postId, req.user.id);

    return res.status(200).json({
      status: 'ok',
      message: data.removed
        ? 'Bookmark removed'
        : 'Bookmark was already removed',
      data,
    });
  } catch (error) {
    return next(error);
  }
}

export async function listBookmarks(req, res, next) {
  try {
    const query = validateListBookmarksQuery(req.query);
    const data = await listUserBookmarks(req.user.id, query);

    return res.status(200).json({
      status: 'ok',
      message: 'Bookmarks retrieved',
      data,
    });
  } catch (error) {
    return next(error);
  }
}
