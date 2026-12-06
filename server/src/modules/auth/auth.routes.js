import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import {
  loginRateLimiter,
  registerRateLimiter,
} from '../../middleware/rateLimiters.js';
import {
  getCurrentUser,
  login,
  logout,
  register,
} from './auth.controller.js';

const router = Router();

router.post('/register', registerRateLimiter, register);
router.post('/login', loginRateLimiter, login);
router.get('/me', requireAuth, getCurrentUser);
router.post('/logout', logout);

export default router;
