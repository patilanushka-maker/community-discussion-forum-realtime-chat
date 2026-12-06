import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);

const HASH_PREFIX = 'scrypt';
const SALT_BYTES = 16;
const KEY_LENGTH = 64;

export async function hashPassword(plainText) {
  if (typeof plainText !== 'string' || plainText.length === 0) {
    throw new Error('Password must be a non-empty string');
  }

  const salt = crypto.randomBytes(SALT_BYTES).toString('hex');
  const derivedKey = await scryptAsync(plainText, salt, KEY_LENGTH);
  return `${HASH_PREFIX}:${salt}:${derivedKey.toString('hex')}`;
}

export async function verifyPassword(plainText, storedHash) {
  if (typeof plainText !== 'string' || typeof storedHash !== 'string') {
    return false;
  }

  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== HASH_PREFIX) {
    return false;
  }

  const [, salt, hexKey] = parts;
  if (!salt || !hexKey) {
    return false;
  }

  const expectedKey = Buffer.from(hexKey, 'hex');
  if (expectedKey.length !== KEY_LENGTH) {
    return false;
  }

  const derivedKey = await scryptAsync(plainText, salt, KEY_LENGTH);
  return crypto.timingSafeEqual(expectedKey, derivedKey);
}
