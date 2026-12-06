import { env } from '../config/env.js';

export function errorHandler(err, req, res, _next) {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({
      status: 'error',
      message: 'Invalid JSON payload in request body',
    });
  }

  const statusCode = err.statusCode || err.status || 500;
  const isServerError = statusCode >= 500;
  const message =
    isServerError && env.nodeEnv === 'production'
      ? 'Internal server error'
      : err.message || 'Internal server error';

  const payload = {
    status: 'error',
    message,
  };

  if (err.errors) {
    payload.errors = err.errors;
  }

  return res.status(statusCode).json(payload);
}
