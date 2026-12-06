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

export async function fetchCategories() {
  const payload = await requestJson('/categories', { method: 'GET' });
  return payload.data.categories;
}

export async function fetchPosts({ page = 1, limit = 10, category = '' } = {}) {
  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('limit', String(limit));
  if (category) {
    params.set('category', category);
  }

  const payload = await requestJson(`/posts?${params.toString()}`, {
    method: 'GET',
  });
  return payload.data;
}

export async function fetchPostById(id) {
  const payload = await requestJson(`/posts/${id}`, { method: 'GET' });
  return payload.data.post;
}

export async function createPostRequest({ title, content, categoryId }) {
  const payload = await requestJson('/posts', {
    method: 'POST',
    body: JSON.stringify({
      title,
      content,
      categoryId: Number(categoryId),
    }),
  });
  return payload.data.post;
}

export async function updatePostRequest(id, { title, content, categoryId }) {
  const payload = await requestJson(`/posts/${id}`, {
    method: 'PUT',
    body: JSON.stringify({
      title,
      content,
      categoryId: Number(categoryId),
    }),
  });
  return payload.data.post;
}

export async function deletePostRequest(id) {
  await requestJson(`/posts/${id}`, {
    method: 'DELETE',
  });
}
