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

export async function fetchComments(postId) {
  const payload = await requestJson(`/posts/${postId}/comments`, {
    method: 'GET',
  });
  return payload.data.comments;
}

export async function createCommentRequest(postId, { content }) {
  const payload = await requestJson(`/posts/${postId}/comments`, {
    method: 'POST',
    body: JSON.stringify({ content }),
  });
  return payload.data.comment;
}

export async function createReplyRequest(postId, commentId, { content }) {
  const payload = await requestJson(
    `/posts/${postId}/comments/${commentId}/replies`,
    {
      method: 'POST',
      body: JSON.stringify({ content }),
    }
  );
  return payload.data.comment;
}

export async function updateCommentRequest(commentId, { content }) {
  const payload = await requestJson(`/comments/${commentId}`, {
    method: 'PUT',
    body: JSON.stringify({ content }),
  });
  return payload.data.comment;
}

export async function deleteCommentRequest(commentId) {
  const payload = await requestJson(`/comments/${commentId}`, {
    method: 'DELETE',
  });
  return payload.data;
}
