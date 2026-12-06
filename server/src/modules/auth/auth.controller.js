import { clearAuthCookie, setAuthCookie } from '../../utils/cookies.js';
import { loginUser, registerUser } from './auth.service.js';
import { validateLoginInput, validateRegisterInput } from './auth.validator.js';

export async function register(req, res, next) {
  try {
    const input = validateRegisterInput(req.body);
    const { user, token } = await registerUser(input);
    setAuthCookie(res, token);

    return res.status(201).json({
      status: 'ok',
      message: 'Registration successful',
      data: { user },
    });
  } catch (error) {
    return next(error);
  }
}

export async function login(req, res, next) {
  try {
    const input = validateLoginInput(req.body);
    const { user, token } = await loginUser(input);
    setAuthCookie(res, token);

    return res.status(200).json({
      status: 'ok',
      message: 'Login successful',
      data: { user },
    });
  } catch (error) {
    return next(error);
  }
}

export function getCurrentUser(req, res) {
  return res.status(200).json({
    status: 'ok',
    message: 'Authenticated user retrieved',
    data: { user: req.user },
  });
}

export function logout(req, res) {
  clearAuthCookie(res);
  return res.status(200).json({
    status: 'ok',
    message: 'Logout successful',
  });
}
