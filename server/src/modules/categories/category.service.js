import { POST_STATUSES } from '../../config/constants.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/AppError.js';

function formatCategory(category) {
  return {
    id: category.id,
    name: category.name,
    slug: category.slug,
    description: category.description,
    postCount: category._count?.posts ?? 0,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
  };
}

const publishedPostCountInclude = {
  _count: {
    select: {
      posts: {
        where: { status: POST_STATUSES.PUBLISHED },
      },
    },
  },
};

export async function listCategories() {
  const categories = await prisma.category.findMany({
    orderBy: { name: 'asc' },
    include: publishedPostCountInclude,
  });

  return categories.map(formatCategory);
}

export async function getCategoryByIdentifier({ type, value }) {
  const where = type === 'id' ? { id: value } : { slug: value };

  const category = await prisma.category.findUnique({
    where,
    include: publishedPostCountInclude,
  });

  if (!category) {
    throw new AppError('Category not found', 404);
  }

  return formatCategory(category);
}
