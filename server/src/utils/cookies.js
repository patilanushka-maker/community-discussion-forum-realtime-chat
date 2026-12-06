import { env } from '../config/env.js';

export const AUTH_COOKIE_NAME = 'auth_token';

const DEFAULT_COOKIE_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours

export function getAuthCookieOptions() {
  return {
    httpOnly: true,
    secure: env.nodeEnv === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: DEFAULT_COOKIE_MAX_AGE_MS,
  };
}

export function setAuthCookie(res, token) {
  res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());
}

export function clearAuthCookie(res) {
  const { maxAge: _maxAge, ...clearOptions } = getAuthCookieOptions();
  res.clearCookie(AUTH_COOKIE_NAME, clearOptions);
}
