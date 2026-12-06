import {
  COMMENT_STATUSES,
  POST_STATUSES,
  USER_ROLES,
} from '../../config/constants.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/AppError.js';

const DELETED_COMMENT_PLACEHOLDER = '[Comment deleted]';

const PUBLIC_AUTHOR_SELECT = {
  id: true,
  username: true,
  displayName: true,
  avatarUrl: true,
  role: true,
};

function canModifyComment(user, comment) {
  if (!user || !comment) {
    return false;
  }
  return (
    comment.authorId === user.id ||
    user.role === USER_ROLES.ADMIN ||
    user.role === USER_ROLES.MODERATOR
  );
}

function formatComment(comment) {
  const isDeleted = comment.status === COMMENT_STATUSES.REMOVED;
  const formatted = {
    id: comment.id,
    content: isDeleted ? DELETED_COMMENT_PLACEHOLDER : comment.content,
    status: comment.status,
    isDeleted,
    postId: comment.postId,
    authorId: isDeleted ? null : comment.authorId,
    parentId: comment.parentId,
    createdAt: comment.createdAt,
    updatedAt: comment.updatedAt,
    author: isDeleted ? null : comment.author,
  };

  if (Array.isArray(comment.replies)) {
    formatted.replies = comment.replies.map(formatComment);
  }

  return formatted;
}

async function ensurePublishedPost(postId) {
  const post = await prisma.post.findFirst({
    where: {
      id: postId,
      status: POST_STATUSES.PUBLISHED,
    },
    select: { id: true },
  });

  if (!post) {
    throw new AppError('Post not found', 404);
  }

  return post;
}

export async function listCommentsForPost(postId) {
  await ensurePublishedPost(postId);

  const topLevelComments = await prisma.comment.findMany({
    where: {
      postId,
      parentId: null,
      OR: [
        { status: COMMENT_STATUSES.VISIBLE },
        {
          status: COMMENT_STATUSES.REMOVED,
          replies: {
            some: { status: COMMENT_STATUSES.VISIBLE },
          },
        },
      ],
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    include: {
      author: { select: PUBLIC_AUTHOR_SELECT },
      replies: {
        where: { status: COMMENT_STATUSES.VISIBLE },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: {
          author: { select: PUBLIC_AUTHOR_SELECT },
        },
      },
    },
  });

  return topLevelComments.map(formatComment);
}

export async function createComment(postId, authorId, { content }) {
  await ensurePublishedPost(postId);

  const created = await prisma.comment.create({
    data: {
      content,
      status: COMMENT_STATUSES.VISIBLE,
      postId,
      authorId,
      parentId: null,
    },
    include: {
      author: { select: PUBLIC_AUTHOR_SELECT },
      replies: {
        where: { status: COMMENT_STATUSES.VISIBLE },
        include: { author: { select: PUBLIC_AUTHOR_SELECT } },
      },
    },
  });

  return formatComment(created);
}

export async function createReply(postId, parentCommentId, authorId, { content }) {
  await ensurePublishedPost(postId);

  const parentComment = await prisma.comment.findUnique({
    where: { id: parentCommentId },
  });

  if (!parentComment) {
    throw new AppError('Parent comment not found', 404);
  }

  if (parentComment.postId !== postId) {
    throw new AppError(
      'Parent comment does not belong to the specified post',
      400
    );
  }

  if (parentComment.status !== COMMENT_STATUSES.VISIBLE) {
    throw new AppError('Cannot reply to a deleted or unavailable comment', 400);
  }

  if (parentComment.parentId !== null) {
    throw new AppError(
      'Replies are limited to one level deep; reply to the parent comment instead',
      400
    );
  }

  const created = await prisma.comment.create({
    data: {
      content,
      status: COMMENT_STATUSES.VISIBLE,
      postId,
      authorId,
      parentId: parentComment.id,
    },
    include: {
      author: { select: PUBLIC_AUTHOR_SELECT },
    },
  });

  return formatComment(created);
}

export async function updateComment(commentId, currentUser, { content }) {
  const existing = await prisma.comment.findUnique({
    where: { id: commentId },
  });

  if (!existing) {
    throw new AppError('Comment not found', 404);
  }

  if (existing.status !== COMMENT_STATUSES.VISIBLE) {
    throw new AppError('Cannot update a deleted or unavailable comment', 400);
  }

  if (!canModifyComment(currentUser, existing)) {
    throw new AppError('You are not authorized to update this comment', 403);
  }

  const updated = await prisma.comment.update({
    where: { id: commentId },
    data: { content },
    include: {
      author: { select: PUBLIC_AUTHOR_SELECT },
    },
  });

  return formatComment(updated);
}

export async function deleteComment(commentId, currentUser) {
  const existing = await prisma.comment.findUnique({
    where: { id: commentId },
    include: {
      _count: {
        select: {
          replies: {
            where: { status: COMMENT_STATUSES.VISIBLE },
          },
        },
      },
    },
  });

  if (!existing) {
    throw new AppError('Comment not found', 404);
  }

  if (!canModifyComment(currentUser, existing)) {
    throw new AppError('You are not authorized to delete this comment', 403);
  }

  if (existing._count.replies > 0) {
    const softDeleted = await prisma.comment.update({
      where: { id: commentId },
      data: {
        status: COMMENT_STATUSES.REMOVED,
        content: DELETED_COMMENT_PLACEHOLDER,
      },
      include: {
        author: { select: PUBLIC_AUTHOR_SELECT },
      },
    });
    return { softDeleted: true, comment: formatComment(softDeleted) };
  }

  await prisma.comment.delete({ where: { id: commentId } });
  return { softDeleted: false, comment: null };
}
