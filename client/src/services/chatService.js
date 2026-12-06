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

export async function fetchPublicChannels() {
  const payload = await requestJson('/chat/channels', { method: 'GET' });
  return payload.data.channels;
}

export async function fetchMyChannels() {
  const payload = await requestJson('/chat/my-channels', { method: 'GET' });
  return payload.data.channels;
}

export async function joinChannelRequest(channelId) {
  const payload = await requestJson(`/chat/channels/${channelId}/join`, {
    method: 'POST',
  });
  return payload.data;
}

export async function leaveChannelRequest(channelId) {
  const payload = await requestJson(`/chat/channels/${channelId}/leave`, {
    method: 'DELETE',
  });
  return payload.data;
}

export async function fetchChannelMessages(
  channelId,
  { page = 1, limit = 25 } = {}
) {
  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('limit', String(limit));

  const payload = await requestJson(
    `/chat/channels/${channelId}/messages?${params.toString()}`,
    { method: 'GET' }
  );
  return payload.data;
}

export async function fetchConversations() {
  const payload = await requestJson('/chat/conversations', { method: 'GET' });
  return payload.data.conversations;
}

export async function startConversationRequest(recipientId) {
  const payload = await requestJson('/chat/conversations', {
    method: 'POST',
    body: JSON.stringify({ recipientId: Number(recipientId) }),
  });
  return payload.data.conversation;
}

export async function fetchConversationMessages(
  conversationId,
  { page = 1, limit = 25 } = {}
) {
  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('limit', String(limit));

  const payload = await requestJson(
    `/chat/conversations/${conversationId}/messages?${params.toString()}`,
    { method: 'GET' }
  );
  return payload.data;
}

export async function fetchChattableUsers(search = '') {
  const params = new URLSearchParams();
  if (search.trim()) {
    params.set('search', search.trim());
  }
  const suffix = params.toString() ? `?${params.toString()}` : '';
  const payload = await requestJson(`/chat/users${suffix}`, { method: 'GET' });
  return payload.data.users;
}
