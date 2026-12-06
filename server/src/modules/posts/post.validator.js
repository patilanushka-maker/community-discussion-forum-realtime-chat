import { AppError } from '../../utils/AppError.js';

const POSITIVE_INT_REGEX = /^[1-9]\d*$/;
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

export function parsePostId(rawId) {
  const value = typeof rawId === 'string' ? rawId.trim() : String(rawId ?? '');
  if (!POSITIVE_INT_REGEX.test(value)) {
    throw new AppError('Invalid post ID', 400);
  }
  return Number(value);
}

export function validateListPostsQuery(query = {}) {
  let page = DEFAULT_PAGE;
  if (query.page !== undefined && query.page !== '') {
    const parsedPage = Number(query.page);
    if (!Number.isInteger(parsedPage) || parsedPage < 1) {
      throw new AppError('Invalid page parameter; must be a positive integer', 400);
    }
    page = parsedPage;
  }

  let limit = DEFAULT_LIMIT;
  if (query.limit !== undefined && query.limit !== '') {
    const parsedLimit = Number(query.limit);
    if (
      !Number.isInteger(parsedLimit) ||
      parsedLimit < 1 ||
      parsedLimit > MAX_LIMIT
    ) {
      throw new AppError(
        `Invalid limit parameter; must be an integer between 1 and ${MAX_LIMIT}`,
        400
      );
    }
    limit = parsedLimit;
  }

  const category =
    typeof query.category === 'string' && query.category.trim() !== ''
      ? query.category.trim()
      : null;

  return { page, limit, category };
}

export function validateCreatePostInput(body) {
  const errors = {};
  const payload = body && typeof body === 'object' ? body : {};

  const title = typeof payload.title === 'string' ? payload.title.trim() : '';
  const content =
    typeof payload.content === 'string' ? payload.content.trim() : '';
  const categoryId = Number(payload.categoryId);

  if (!title) {
    errors.title = 'Title is required';
  } else if (title.length < 3 || title.length > 150) {
    errors.title = 'Title must be between 3 and 150 characters';
  }

  if (!content) {
    errors.content = 'Content is required';
  } else if (content.length < 10 || content.length > 10000) {
    errors.content = 'Content must be between 10 and 10000 characters';
  }

  if (!Number.isInteger(categoryId) || categoryId < 1) {
    errors.categoryId = 'A valid category is required';
  }

  if (Object.keys(errors).length > 0) {
    throw new AppError('Validation failed', 400, errors);
  }

  // Client-supplied authorId, status, slug, and isPinned are intentionally ignored.
  return { title, content, categoryId };
}

export function validateUpdatePostInput(body) {
  const errors = {};
  const payload = body && typeof body === 'object' ? body : {};
  const updates = {};

  if (payload.title !== undefined) {
    const title = typeof payload.title === 'string' ? payload.title.trim() : '';
    if (!title) {
      errors.title = 'Title cannot be empty';
    } else if (title.length < 3 || title.length > 150) {
      errors.title = 'Title must be between 3 and 150 characters';
    } else {
      updates.title = title;
    }
  }

  if (payload.content !== undefined) {
    const content =
      typeof payload.content === 'string' ? payload.content.trim() : '';
    if (!content) {
      errors.content = 'Content cannot be empty';
    } else if (content.length < 10 || content.length > 10000) {
      errors.content = 'Content must be between 10 and 10000 characters';
    } else {
      updates.content = content;
    }
  }

  if (payload.categoryId !== undefined) {
    const categoryId = Number(payload.categoryId);
    if (!Number.isInteger(categoryId) || categoryId < 1) {
      errors.categoryId = 'A valid category is required';
    } else {
      updates.categoryId = categoryId;
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new AppError('Validation failed', 400, errors);
  }

  if (Object.keys(updates).length === 0) {
    throw new AppError(
      'At least one updatable field (title, content, or categoryId) is required',
      400
    );
  }

  // Client-supplied authorId, status, slug, and isPinned are intentionally ignored.
  return updates;
}
