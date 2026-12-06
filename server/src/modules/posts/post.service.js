import crypto from 'node:crypto';
import { POST_STATUSES, USER_ROLES } from '../../config/constants.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/AppError.js';

const POSITIVE_INT_REGEX = /^[1-9]\d*$/;

const POST_INCLUDE = {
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

function slugifyTitle(title) {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return base || 'post';
}

async function generateUniqueSlug(title) {
  const baseSlug = slugifyTitle(title);
  const existing = await prisma.post.findUnique({ where: { slug: baseSlug } });
  if (!existing) {
    return baseSlug;
  }
  return `${baseSlug}-${crypto.randomBytes(3).toString('hex')}`;
}

function canModifyPost(user, post) {
  if (!user || !post) {
    return false;
  }
  return (
    post.authorId === user.id ||
    user.role === USER_ROLES.ADMIN ||
    user.role === USER_ROLES.MODERATOR
  );
}

export async function listPublishedPosts({ page, limit, category }) {
  const where = {
    status: POST_STATUSES.PUBLISHED,
  };

  if (category) {
    if (POSITIVE_INT_REGEX.test(category)) {
      where.categoryId = Number(category);
    } else {
      where.category = { slug: category };
    }
  }

  const skip = (page - 1) * limit;

  const [posts, total] = await Promise.all([
    prisma.post.findMany({
      where,
      include: POST_INCLUDE,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip,
      take: limit,
    }),
    prisma.post.count({ where }),
  ]);

  return {
    posts,
    pagination: {
      page,
      limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    },
  };
}

export async function getPublishedPostById(postId) {
  const post = await prisma.post.findFirst({
    where: {
      id: postId,
      status: POST_STATUSES.PUBLISHED,
    },
    include: POST_INCLUDE,
  });

  if (!post) {
    throw new AppError('Post not found', 404);
  }

  return post;
}

export async function createPost(authorId, { title, content, categoryId }) {
  const category = await prisma.category.findUnique({
    where: { id: categoryId },
  });
  if (!category) {
    throw new AppError('Category not found', 404);
  }

  const slug = await generateUniqueSlug(title);

  return prisma.post.create({
    data: {
      title,
      slug,
      content,
      status: POST_STATUSES.PUBLISHED,
      authorId,
      categoryId,
    },
    include: POST_INCLUDE,
  });
}

export async function updatePost(postId, currentUser, updates) {
  const existing = await prisma.post.findUnique({ where: { id: postId } });
  if (!existing) {
    throw new AppError('Post not found', 404);
  }

  if (!canModifyPost(currentUser, existing)) {
    throw new AppError('You are not authorized to update this post', 403);
  }

  if (updates.categoryId !== undefined) {
    const category = await prisma.category.findUnique({
      where: { id: updates.categoryId },
    });
    if (!category) {
      throw new AppError('Category not found', 404);
    }
  }

  return prisma.post.update({
    where: { id: postId },
    data: updates,
    include: POST_INCLUDE,
  });
}

export async function deletePost(postId, currentUser) {
  const existing = await prisma.post.findUnique({ where: { id: postId } });
  if (!existing) {
    throw new AppError('Post not found', 404);
  }

  if (!canModifyPost(currentUser, existing)) {
    throw new AppError('You are not authorized to delete this post', 403);
  }

  await prisma.post.delete({ where: { id: postId } });
}
