import { VOTE_VALUES } from '../../config/constants.js';
import { AppError } from '../../utils/AppError.js';

const POSITIVE_INT_REGEX = /^[1-9]\d*$/;
const ALLOWED_VOTE_VALUES = new Set([
  VOTE_VALUES.UPVOTE,
  VOTE_VALUES.DOWNVOTE,
]);

export function parsePostId(rawId) {
  const value = typeof rawId === 'string' ? rawId.trim() : String(rawId ?? '');
  if (!POSITIVE_INT_REGEX.test(value)) {
    throw new AppError('Invalid post ID', 400);
  }
  return Number(value);
}

export function validateVoteInput(body) {
  const payload = body && typeof body === 'object' ? body : {};
  const { value } = payload;

  if (typeof value !== 'number' || !ALLOWED_VOTE_VALUES.has(value)) {
    throw new AppError('Validation failed', 400, {
      value: 'Vote value must be 1 (upvote) or -1 (downvote)',
    });
  }

  // Client-supplied userId is intentionally ignored.
  return { value };
}
