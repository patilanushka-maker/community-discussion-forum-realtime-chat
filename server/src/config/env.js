import dotenv from 'dotenv';

dotenv.config();

const ALLOWED_NODE_ENVS = ['development', 'test', 'production'];

function parsePort(rawPort, nodeEnv) {
  if (!rawPort) {
    if (nodeEnv === 'production') {
      throw new Error('Missing required environment variable: PORT');
    }
    return 5000;
  }

  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(
      `Invalid PORT "${rawPort}". Expected an integer between 1 and 65535.`
    );
  }
  return port;
}

function parseClientOrigin(rawOrigin, nodeEnv) {
  const origin = rawOrigin?.trim();

  if (!origin) {
    if (nodeEnv === 'production') {
      throw new Error('Missing required environment variable: CLIENT_ORIGIN');
    }
    return 'http://localhost:5173';
  }

  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Protocol must be http or https');
    }
    return parsed.origin;
  } catch {
    throw new Error(
      `Invalid CLIENT_ORIGIN "${origin}". Expected a valid http(s) origin such as http://localhost:5173.`
    );
  }
}

function parseDatabaseUrl(rawUrl, nodeEnv) {
  const url = rawUrl?.trim();

  if (!url) {
    if (nodeEnv === 'production') {
      throw new Error('Missing required environment variable: DATABASE_URL');
    }
    return 'file:./dev.db';
  }

  if (!url.startsWith('file:')) {
    throw new Error(
      `Invalid DATABASE_URL "${url}". SQLite requires a "file:" URL such as file:./dev.db.`
    );
  }

  return url;
}

function parseJwtSecret(rawSecret) {
  const secret = rawSecret?.trim();
  if (!secret) {
    throw new Error(
      'Missing required environment variable: JWT_SECRET (minimum 32 characters).'
    );
  }
  if (secret.length < 32) {
    throw new Error(
      'Invalid JWT_SECRET: must be at least 32 characters long.'
    );
  }
  return secret;
}

function parseJwtExpiresIn(rawExpiresIn) {
  const value = (rawExpiresIn || '1d').trim();
  if (!/^\d+[smhd]$/.test(value)) {
    throw new Error(
      `Invalid JWT_EXPIRES_IN "${value}". Expected format like 15m, 1h, or 1d.`
    );
  }
  return value;
}

export function loadEnv(source = process.env) {
  const nodeEnv = source.NODE_ENV || 'development';
  if (!ALLOWED_NODE_ENVS.includes(nodeEnv)) {
    throw new Error(
      `Invalid NODE_ENV "${nodeEnv}". Expected one of: ${ALLOWED_NODE_ENVS.join(', ')}.`
    );
  }

  const clientOrigin = parseClientOrigin(source.CLIENT_ORIGIN, nodeEnv);

  return Object.freeze({
    nodeEnv,
    port: parsePort(source.PORT, nodeEnv),
    clientOrigin,
    trustedOrigins: Object.freeze([clientOrigin]),
    databaseUrl: parseDatabaseUrl(source.DATABASE_URL, nodeEnv),
    jwtSecret: parseJwtSecret(source.JWT_SECRET),
    jwtExpiresIn: parseJwtExpiresIn(source.JWT_EXPIRES_IN),
  });
}

export const env = loadEnv();
