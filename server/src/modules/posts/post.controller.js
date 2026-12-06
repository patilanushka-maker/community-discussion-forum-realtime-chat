import {
  createPost as createPostService,
  deletePost as deletePostService,
  getPublishedPostById,
  listPublishedPosts,
  updatePost as updatePostService,
} from './post.service.js';
import {
  parsePostId,
  validateCreatePostInput,
  validateListPostsQuery,
  validateUpdatePostInput,
} from './post.validator.js';

export async function listPosts(req, res, next) {
  try {
    const query = validateListPostsQuery(req.query);
    const result = await listPublishedPosts(query);

    return res.status(200).json({
      status: 'ok',
      message: 'Posts retrieved',
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getPost(req, res, next) {
  try {
    const postId = parsePostId(req.params.id);
    const post = await getPublishedPostById(postId);

    return res.status(200).json({
      status: 'ok',
      message: 'Post retrieved',
      data: { post },
    });
  } catch (error) {
    return next(error);
  }
}

export async function createPost(req, res, next) {
  try {
    const input = validateCreatePostInput(req.body);
    const post = await createPostService(req.user.id, input);

    return res.status(201).json({
      status: 'ok',
      message: 'Post created',
      data: { post },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updatePost(req, res, next) {
  try {
    const postId = parsePostId(req.params.id);
    const updates = validateUpdatePostInput(req.body);
    const post = await updatePostService(postId, req.user, updates);

    return res.status(200).json({
      status: 'ok',
      message: 'Post updated',
      data: { post },
    });
  } catch (error) {
    return next(error);
  }
}

export async function deletePost(req, res, next) {
  try {
    const postId = parsePostId(req.params.id);
    await deletePostService(postId, req.user);

    return res.status(200).json({
      status: 'ok',
      message: 'Post deleted',
    });
  } catch (error) {
    return next(error);
  }
}
