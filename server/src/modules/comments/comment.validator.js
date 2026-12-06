import { AppError } from '../../utils/AppError.js';

const POSITIVE_INT_REGEX = /^[1-9]\d*$/;
const MAX_COMMENT_LENGTH = 3000;

export function parsePositiveId(rawId, label = 'ID') {
  const value = typeof rawId === 'string' ? rawId.trim() : String(rawId ?? '');
  if (!POSITIVE_INT_REGEX.test(value)) {
    throw new AppError(`Invalid ${label}`, 400);
  }
  return Number(value);
}

export function validateCommentInput(body) {
  const errors = {};
  const payload = body && typeof body === 'object' ? body : {};
  const content =
    typeof payload.content === 'string' ? payload.content.trim() : '';

  if (!content) {
    errors.content = 'Comment content is required';
  } else if (content.length > MAX_COMMENT_LENGTH) {
    errors.content = `Comment content must be ${MAX_COMMENT_LENGTH} characters or fewer`;
  }

  if (Object.keys(errors).length > 0) {
    throw new AppError('Validation failed', 400, errors);
  }

  // Client-supplied authorId, postId, parentId, and status are intentionally ignored.
  return { content };
}
