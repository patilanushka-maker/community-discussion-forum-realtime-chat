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

export function validateListBookmarksQuery(query = {}) {
  let page = DEFAULT_PAGE;
  if (query.page !== undefined && query.page !== '') {
    const parsedPage = Number(query.page);
    if (!Number.isInteger(parsedPage) || parsedPage < 1) {
      throw new AppError(
        'Invalid page parameter; must be a positive integer',
        400
      );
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

  return { page, limit };
}
