import { AppError } from '../../utils/AppError.js';

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const POSITIVE_INT_REGEX = /^[1-9]\d*$/;

export function parseCategoryIdentifier(rawIdentifier) {
  const value = typeof rawIdentifier === 'string' ? rawIdentifier.trim() : '';

  if (!value) {
    throw new AppError('Category identifier is required', 400);
  }

  if (POSITIVE_INT_REGEX.test(value)) {
    return { type: 'id', value: Number(value) };
  }

  if (SLUG_REGEX.test(value)) {
    return { type: 'slug', value };
  }

  throw new AppError('Invalid category identifier', 400);
}
