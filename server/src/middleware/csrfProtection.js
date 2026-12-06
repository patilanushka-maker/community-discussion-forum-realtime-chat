import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { AUTH_COOKIE_NAME } from '../utils/cookies.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const DISALLOWED_SIMPLE_CONTENT_TYPES = [
  'application/x-www-form-urlencoded',
  'multipart/form-data',
  'text/plain',
];

function extractOrigin(headerValue) {
  try {
    return new URL(headerValue).origin;
  } catch {
    return null;
  }
}

export function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  const trustedOrigins = new Set(env.trustedOrigins);
  const originHeader = req.get('origin');
  const refererHeader = req.get('referer');
  const hasAuthCookie = Boolean(req.cookies?.[AUTH_COOKIE_NAME]);

  // 1. Primary CSRF defense: validate Origin against explicit trusted-origin allowlist
  if (originHeader) {
    if (!trustedOrigins.has(originHeader)) {
      return next(
        new AppError('Cross-site request blocked by CSRF policy', 403)
      );
    }
  } else if (refererHeader) {
    // 2. Fallback: validate Referer origin when Origin header is absent
    const refererOrigin = extractOrigin(refererHeader);
    if (!refererOrigin || !trustedOrigins.has(refererOrigin)) {
      return next(
        new AppError('Cross-site request blocked by CSRF policy', 403)
      );
    }
  } else if (hasAuthCookie) {
    // 3. Reject cookie-authenticated state-changing requests with no Origin or Referer
    return next(
      new AppError(
        'Missing Origin or Referer header on cookie-authenticated request',
        403
      )
    );
  }

  // 4. Additional safeguard: block browser simple-request form Content-Types
  const contentType = (req.get('content-type') || '').toLowerCase();
  if (
    DISALLOWED_SIMPLE_CONTENT_TYPES.some((blocked) =>
      contentType.startsWith(blocked)
    )
  ) {
    return next(
      new AppError(
        'Unsupported Content-Type for state-changing request; use application/json',
        415
      )
    );
  }

  return next();
}
