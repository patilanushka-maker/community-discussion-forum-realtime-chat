import { AppError } from '../../utils/AppError.js';

const POSITIVE_INT_REGEX = /^[1-9]\d*$/;
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 50;
export const MAX_MESSAGE_LENGTH = 2000;
export const MAX_USER_SEARCH_LENGTH = 50;
export const DEFAULT_USER_SEARCH_LIMIT = 20;
export const MAX_USER_SEARCH_LIMIT = 25;

export function parseChannelId(rawId) {
  const value = typeof rawId === 'string' ? rawId.trim() : String(rawId ?? '');
  if (!POSITIVE_INT_REGEX.test(value)) {
    throw new AppError('Invalid channel ID', 400);
  }
  return Number(value);
}

export function parseConversationId(rawId) {
  const value = typeof rawId === 'string' ? rawId.trim() : String(rawId ?? '');
  if (!POSITIVE_INT_REGEX.test(value)) {
    throw new AppError('Invalid conversation ID', 400);
  }
  return Number(value);
}

export function validateStartConversationInput(body) {
  const payload = body && typeof body === 'object' ? body : {};
  const rawRecipient =
    payload.recipientId !== undefined ? String(payload.recipientId).trim() : '';

  if (!POSITIVE_INT_REGEX.test(rawRecipient)) {
    throw new AppError('Validation failed', 400, {
      recipientId: 'A valid recipientId is required',
    });
  }

  // Client-supplied senderId / userId is intentionally ignored.
  return { recipientId: Number(rawRecipient) };
}

export function validateMessageContent(rawContent) {
  const content = typeof rawContent === 'string' ? rawContent.trim() : '';

  if (!content) {
    throw new AppError('Message cannot be empty', 400);
  }

  if (content.length > MAX_MESSAGE_LENGTH) {
    throw new AppError(
      `Message exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters`,
      400
    );
  }

  return content;
}

export function validateListMessagesQuery(query = {}) {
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

export function validateUserSearchQuery(query = {}) {
  const rawSearch = typeof query.search === 'string' ? query.search.trim() : '';
  if (rawSearch.length > MAX_USER_SEARCH_LENGTH) {
    throw new AppError(
      `Search query must be ${MAX_USER_SEARCH_LENGTH} characters or fewer`,
      400
    );
  }

  let limit = DEFAULT_USER_SEARCH_LIMIT;
  if (query.limit !== undefined && query.limit !== '') {
    const parsedLimit = Number(query.limit);
    if (
      !Number.isInteger(parsedLimit) ||
      parsedLimit < 1 ||
      parsedLimit > MAX_USER_SEARCH_LIMIT
    ) {
      throw new AppError(
        `Invalid limit parameter; must be an integer between 1 and ${MAX_USER_SEARCH_LIMIT}`,
        400
      );
    }
    limit = parsedLimit;
  }

  return { search: rawSearch, limit };
}
