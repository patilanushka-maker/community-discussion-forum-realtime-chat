import { apiConfig } from './apiConfig';

async function requestJson(path, options = {}) {
  const response = await fetch(`${apiConfig.baseUrl}${path}`, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new Error(payload?.message || 'Request failed');
    error.status = response.status;
    error.errors = payload?.errors || null;
    throw error;
  }

  return payload;
}

export async function registerRequest({ username, email, password, displayName }) {
  const payload = await requestJson('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, email, password, displayName }),
  });
  return payload.data.user;
}

export async function loginRequest({ email, password }) {
  const payload = await requestJson('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  return payload.data.user;
}

export async function getCurrentUserRequest() {
  const payload = await requestJson('/auth/me', {
    method: 'GET',
  });
  return payload.data.user;
}

export async function logoutRequest() {
  await requestJson('/auth/logout', {
    method: 'POST',
  });
}
