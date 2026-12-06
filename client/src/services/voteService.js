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

export async function fetchPostVotes(postId) {
  const payload = await requestJson(`/posts/${postId}/votes`, {
    method: 'GET',
  });
  return payload.data;
}

export async function castVoteRequest(postId, value) {
  const payload = await requestJson(`/posts/${postId}/votes`, {
    method: 'POST',
    body: JSON.stringify({ value }),
  });
  return payload.data;
}
