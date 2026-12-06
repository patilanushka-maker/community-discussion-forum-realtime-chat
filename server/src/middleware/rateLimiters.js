import rateLimit from 'express-rate-limit';

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

// In-memory rate limiters are suitable for local and single-instance setups.
// For multi-instance production deployments, a shared store would be required.
export function createAuthRateLimiter({ windowMs, limit, message }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler(req, res) {
      res.status(429).json({
        status: 'error',
        message,
      });
    },
  });
}

export const loginRateLimiter = createAuthRateLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  limit: 10,
  message: 'Too many login attempts. Please try again in 15 minutes.',
});

export const registerRateLimiter = createAuthRateLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  limit: 15,
  message: 'Too many registration attempts. Please try again in 15 minutes.',
});
