import { POST_STATUSES } from '../../config/constants.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/AppError.js';

const SAFE_POST_INCLUDE = {
  author: {
    select: {
      id: true,
      username: true,
      displayName: true,
      avatarUrl: true,
      role: true,
    },
  },
  category: {
    select: {
      id: true,
      name: true,
      slug: true,
    },
  },
};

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
}

export async function getBookmarkStatus(postId, userId) {
  await ensurePublishedPost(postId);

  const existing = await prisma.bookmark.findUnique({
    where: { userId_postId: { userId, postId } },
    select: { id: true },
  });

  return {
    postId,
    bookmarked: Boolean(existing),
  };
}

export async function createBookmark(postId, userId) {
  await ensurePublishedPost(postId);

  const existing = await prisma.bookmark.findUnique({
    where: { userId_postId: { userId, postId } },
    select: { id: true },
  });

  if (existing) {
    throw new AppError('Post is already bookmarked', 409);
  }

  try {
    const created = await prisma.bookmark.create({
      data: { userId, postId },
      select: { id: true, postId: true, createdAt: true },
    });

    return {
      id: created.id,
      postId: created.postId,
      bookmarked: true,
      createdAt: created.createdAt,
    };
  } catch (error) {
    if (error?.code === 'P2002') {
      throw new AppError('Post is already bookmarked', 409);
    }
    throw error;
  }
}

export async function removeBookmark(postId, userId) {
  const result = await prisma.bookmark.deleteMany({
    where: { userId, postId },
  });

  return {
    postId,
    bookmarked: false,
    removed: result.count > 0,
  };
}

export async function listUserBookmarks(userId, { page, limit }) {
  const where = {
    userId,
    post: {
      status: POST_STATUSES.PUBLISHED,
    },
  };

  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    prisma.bookmark.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip,
      take: limit,
      include: {
        post: {
          include: SAFE_POST_INCLUDE,
        },
      },
    }),
    prisma.bookmark.count({ where }),
  ]);

  return {
    bookmarks: items.map((item) => ({
      id: item.id,
      bookmarkedAt: item.createdAt,
      post: item.post,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    },
  };
}
