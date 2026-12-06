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

export async function fetchBookmarkStatus(postId) {
  const payload = await requestJson(`/posts/${postId}/bookmark`, {
    method: 'GET',
  });
  return payload.data;
}

export async function createBookmarkRequest(postId) {
  const payload = await requestJson(`/posts/${postId}/bookmark`, {
    method: 'POST',
  });
  return payload.data;
}

export async function removeBookmarkRequest(postId) {
  const payload = await requestJson(`/posts/${postId}/bookmark`, {
    method: 'DELETE',
  });
  return payload.data;
}

export async function fetchUserBookmarks({ page = 1, limit = 10 } = {}) {
  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('limit', String(limit));

  const payload = await requestJson(`/bookmarks?${params.toString()}`, {
    method: 'GET',
  });
  return payload.data;
}
