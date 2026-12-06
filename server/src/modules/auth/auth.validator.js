import { AppError } from '../../utils/AppError.js';

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,30}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateRegisterInput(body) {
  const errors = {};
  const payload = body && typeof body === 'object' ? body : {};

  const username =
    typeof payload.username === 'string' ? payload.username.trim() : '';
  const email =
    typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const password = typeof payload.password === 'string' ? payload.password : '';
  const rawDisplayName =
    typeof payload.displayName === 'string' ? payload.displayName.trim() : '';
  const displayName = rawDisplayName || username;

  if (!username) {
    errors.username = 'Username is required';
  } else if (!USERNAME_REGEX.test(username)) {
    errors.username =
      'Username must be 3-30 characters and contain only letters, numbers, and underscores';
  }

  if (!email) {
    errors.email = 'Email is required';
  } else if (!EMAIL_REGEX.test(email) || email.length > 254) {
    errors.email = 'Please provide a valid email address';
  }

  if (!password) {
    errors.password = 'Password is required';
  } else if (password.length < 8 || password.length > 128) {
    errors.password = 'Password must be between 8 and 128 characters';
  } else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    errors.password = 'Password must contain at least one letter and one number';
  }

  if (displayName.length > 60) {
    errors.displayName = 'Display name must be 60 characters or fewer';
  }

  if (Object.keys(errors).length > 0) {
    throw new AppError('Validation failed', 400, errors);
  }

  // Note: Any client-supplied role or status is intentionally ignored.
  return { username, email, password, displayName };
}

export function validateLoginInput(body) {
  const errors = {};
  const payload = body && typeof body === 'object' ? body : {};

  const email =
    typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const password = typeof payload.password === 'string' ? payload.password : '';

  if (!email) {
    errors.email = 'Email is required';
  } else if (!EMAIL_REGEX.test(email)) {
    errors.email = 'Please provide a valid email address';
  }

  if (!password) {
    errors.password = 'Password is required';
  }

  if (Object.keys(errors).length > 0) {
    throw new AppError('Validation failed', 400, errors);
  }

  return { email, password };
}
