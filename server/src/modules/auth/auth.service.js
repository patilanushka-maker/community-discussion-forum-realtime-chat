import { USER_ROLES, USER_STATUSES } from '../../config/constants.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/AppError.js';
import { signAuthToken } from '../../utils/jwt.js';
import { hashPassword, verifyPassword } from '../../utils/password.js';

export function sanitizeUser(user) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    displayName: user.displayName,
    bio: user.bio,
    avatarUrl: user.avatarUrl,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export async function registerUser({ username, email, password, displayName }) {
  const existingEmail = await prisma.user.findUnique({ where: { email } });
  if (existingEmail) {
    throw new AppError('Email is already registered', 409);
  }

  const existingUsername = await prisma.user.findUnique({
    where: { username },
  });
  if (existingUsername) {
    throw new AppError('Username is already taken', 409);
  }

  const passwordHash = await hashPassword(password);

  // Public registration always creates an ACTIVE MEMBER account.
  const user = await prisma.user.create({
    data: {
      username,
      email,
      passwordHash,
      displayName,
      role: USER_ROLES.MEMBER,
      status: USER_STATUSES.ACTIVE,
    },
  });

  const token = signAuthToken(user.id);
  return { user: sanitizeUser(user), token };
}

export async function loginUser({ email, password }) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    throw new AppError('Invalid email or password', 401);
  }

  const isPasswordValid = await verifyPassword(password, user.passwordHash);
  if (!isPasswordValid) {
    throw new AppError('Invalid email or password', 401);
  }

  if (user.status !== USER_STATUSES.ACTIVE) {
    throw new AppError('Account is not active', 403);
  }

  const token = signAuthToken(user.id);
  return { user: sanitizeUser(user), token };
}
