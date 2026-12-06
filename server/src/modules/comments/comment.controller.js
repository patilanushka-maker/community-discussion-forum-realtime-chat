import {
  createComment as createCommentService,
  createReply as createReplyService,
  deleteComment as deleteCommentService,
  listCommentsForPost,
  updateComment as updateCommentService,
} from './comment.service.js';
import {
  parsePositiveId,
  validateCommentInput,
} from './comment.validator.js';

export async function listComments(req, res, next) {
  try {
    const postId = parsePositiveId(req.params.postId, 'post ID');
    const comments = await listCommentsForPost(postId);

    return res.status(200).json({
      status: 'ok',
      message: 'Comments retrieved',
      data: { comments },
    });
  } catch (error) {
    return next(error);
  }
}

export async function createComment(req, res, next) {
  try {
    const postId = parsePositiveId(req.params.postId, 'post ID');
    const input = validateCommentInput(req.body);
    const comment = await createCommentService(postId, req.user.id, input);

    return res.status(201).json({
      status: 'ok',
      message: 'Comment created',
      data: { comment },
    });
  } catch (error) {
    return next(error);
  }
}

export async function createReply(req, res, next) {
  try {
    const postId = parsePositiveId(req.params.postId, 'post ID');
    const commentId = parsePositiveId(req.params.commentId, 'comment ID');
    const input = validateCommentInput(req.body);
    const reply = await createReplyService(
      postId,
      commentId,
      req.user.id,
      input
    );

    return res.status(201).json({
      status: 'ok',
      message: 'Reply created',
      data: { comment: reply },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateComment(req, res, next) {
  try {
    const commentId = parsePositiveId(req.params.id, 'comment ID');
    const input = validateCommentInput(req.body);
    const comment = await updateCommentService(commentId, req.user, input);

    return res.status(200).json({
      status: 'ok',
      message: 'Comment updated',
      data: { comment },
    });
  } catch (error) {
    return next(error);
  }
}

export async function deleteComment(req, res, next) {
  try {
    const commentId = parsePositiveId(req.params.id, 'comment ID');
    const result = await deleteCommentService(commentId, req.user);

    return res.status(200).json({
      status: 'ok',
      message: result.softDeleted
        ? 'Comment removed and replies preserved'
        : 'Comment deleted',
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}
