import { USER_STATUSES } from '../config/constants.js';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { AUTH_COOKIE_NAME } from '../utils/cookies.js';
import { verifyAuthToken } from '../utils/jwt.js';

export function parseCookieHeader(cookieHeader) {
  const cookies = {};
  if (typeof cookieHeader !== 'string' || !cookieHeader.trim()) {
    return cookies;
  }

  for (const part of cookieHeader.split(';')) {
    const separatorIndex = part.indexOf('=');
    if (separatorIndex <= 0) {
      continue;
    }

    const name = part.slice(0, separatorIndex).trim();
    const rawValue = part.slice(separatorIndex + 1).trim();
    if (!name) {
      continue;
    }

    try {
      cookies[name] = decodeURIComponent(rawValue);
    } catch {
      cookies[name] = rawValue;
    }
  }

  return cookies;
}

export async function authenticateSocket(socket, next) {
  try {
    const originHeader = socket.handshake.headers?.origin;
    if (originHeader && !env.trustedOrigins.includes(originHeader)) {
      return next(new Error('Untrusted origin'));
    }

    const cookies = parseCookieHeader(socket.handshake.headers?.cookie);
    const token = cookies[AUTH_COOKIE_NAME];
    if (!token) {
      return next(new Error('Authentication required'));
    }

    let payload;
    try {
      payload = verifyAuthToken(token);
    } catch {
      return next(new Error('Invalid or expired authentication token'));
    }

    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      return next(new Error('Invalid authentication token payload'));
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        displayName: true,
        avatarUrl: true,
        role: true,
        status: true,
      },
    });

    if (!user) {
      return next(new Error('Authentication required'));
    }

    if (user.status !== USER_STATUSES.ACTIVE) {
      return next(new Error('Account is not active'));
    }

    // Attach only safe, DB-verified user fields (never trust client-supplied identity/role).
    socket.user = {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      role: user.role,
    };

    return next();
  } catch {
    return next(new Error('Authentication failed'));
  }
}
