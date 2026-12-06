import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchChattableUsers,
  fetchConversationMessages,
  fetchConversations,
  startConversationRequest,
} from '../../services/chatService';
import {
  appendUniqueMessage,
  formatMessageTime,
  MAX_MESSAGE_LENGTH,
} from './chatUtils';

function ParticipantAvatar({ participant }) {
  if (participant?.avatarUrl) {
    return (
      <img
        src={participant.avatarUrl}
        alt={participant.displayName}
        className="dm-avatar-img"
      />
    );
  }
  const initial = (participant?.displayName || '?').charAt(0).toUpperCase();
  return (
    <span className="dm-avatar-fallback" aria-hidden="true">
      {initial}
    </span>
  );
}

function DirectMessagesPanel({ socket, isConnected, currentUser }) {
  const [conversations, setConversations] = useState([]);
  const [selectedConversationId, setSelectedConversationId] = useState(null);
  const [isLoadingConversations, setIsLoadingConversations] = useState(true);
  const [conversationError, setConversationError] = useState('');

  const [users, setUsers] = useState([]);
  const [userSearch, setUserSearch] = useState('');
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [isStartingConversation, setIsStartingConversation] = useState(false);

  const [messages, setMessages] = useState([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [messageError, setMessageError] = useState('');

  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);

  const selectedConversationIdRef = useRef(null);
  const messagesEndRef = useRef(null);

  selectedConversationIdRef.current = selectedConversationId;

  const selectedConversation =
    conversations.find((c) => c.id === selectedConversationId) || null;

  // Filter out the current user defensively so self-conversations cannot be selected
  const selectableUsers = users.filter(
    (u) => !currentUser || u.id !== currentUser.id
  );

  const loadConversations = useCallback(async (preferredId = null) => {
    setIsLoadingConversations(true);
    setConversationError('');
    try {
      const list = await fetchConversations();
      setConversations(list);
      setSelectedConversationId((current) => {
        if (preferredId && list.some((c) => c.id === preferredId)) {
          return preferredId;
        }
        if (current && list.some((c) => c.id === current)) {
          return current;
        }
        return list.length > 0 ? list[0].id : null;
      });
    } catch (error) {
      setConversationError(
        error.message || 'Failed to load direct conversations'
      );
    } finally {
      setIsLoadingConversations(false);
    }
  }, []);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    let isMounted = true;

    async function loadUsers() {
      setIsLoadingUsers(true);
      try {
        const list = await fetchChattableUsers(userSearch);
        if (isMounted) {
          setUsers(list);
        }
      } catch {
        if (isMounted) {
          setUsers([]);
        }
      } finally {
        if (isMounted) {
          setIsLoadingUsers(false);
        }
      }
    }

    loadUsers();
    return () => {
      isMounted = false;
    };
  }, [userSearch]);

  // Listen for real-time direct-message:new events on the shared Socket.IO connection
  useEffect(() => {
    if (!socket) {
      return undefined;
    }

    function handleReconnect() {
      setMessageError('');
      if (selectedConversationIdRef.current) {
        socket.emit(
          'conversation:join',
          { conversationId: selectedConversationIdRef.current },
          (ack) => {
            if (ack?.status === 'error') {
              setMessageError(
                ack.message || 'Unable to join conversation room'
              );
            }
          }
        );
      }
    }

    function handleDirectMessageNew(payload) {
      const incoming = payload?.message;
      if (!incoming) {
        return;
      }

      if (incoming.conversationId === selectedConversationIdRef.current) {
        setMessages((prev) => appendUniqueMessage(prev, incoming));
      }

      setConversations((prev) =>
        prev.map((c) =>
          c.id === incoming.conversationId
            ? { ...c, lastMessage: incoming, updatedAt: incoming.createdAt }
            : c
        )
      );
    }

    socket.on('connect', handleReconnect);
    socket.on('direct-message:new', handleDirectMessageNew);

    return () => {
      socket.off('connect', handleReconnect);
      socket.off('direct-message:new', handleDirectMessageNew);
    };
  }, [socket]);

  // Load history and join/leave conversation room when selectedConversationId changes
  useEffect(() => {
    if (!selectedConversationId) {
      setMessages([]);
      return undefined;
    }

    let isMounted = true;
    const conversationId = selectedConversationId;

    async function loadHistory() {
      setIsLoadingMessages(true);
      setMessageError('');
      try {
        const data = await fetchConversationMessages(conversationId, {
          page: 1,
          limit: 25,
        });
        if (isMounted) {
          setMessages(data.messages || []);
        }
      } catch (error) {
        if (isMounted) {
          setMessages([]);
          setMessageError(
            error.message || 'Failed to load conversation messages'
          );
        }
      } finally {
        if (isMounted) {
          setIsLoadingMessages(false);
        }
      }
    }

    loadHistory();

    if (socket) {
      socket.emit('conversation:join', { conversationId }, (ack) => {
        if (isMounted && ack?.status === 'error') {
          setMessageError(ack.message || 'Unable to join conversation room');
        }
      });
    }

    return () => {
      isMounted = false;
      if (socket) {
        socket.emit('conversation:leave', { conversationId });
      }
    };
  }, [selectedConversationId, socket]);

  useEffect(() => {
    if (messagesEndRef.current?.scrollIntoView) {
      messagesEndRef.current.scrollIntoView({ behavior: 'auto' });
    }
  }, [messages]);

  async function handleStartConversation(recipientId) {
    if (currentUser && recipientId === currentUser.id) {
      setConversationError('Cannot start a conversation with yourself');
      return;
    }

    setIsStartingConversation(true);
    setConversationError('');
    try {
      const conversation = await startConversationRequest(recipientId);
      setConversations((prev) => {
        if (prev.some((c) => c.id === conversation.id)) {
          return prev;
        }
        return [conversation, ...prev];
      });
      setSelectedConversationId(conversation.id);
    } catch (error) {
      setConversationError(
        error.message || 'Failed to start direct conversation'
      );
    } finally {
      setIsStartingConversation(false);
    }
  }

  function submitMessage() {
    if (!selectedConversationId || isSending) {
      return;
    }

    const trimmed = draft.trim();
    if (!trimmed) {
      setMessageError('Message cannot be empty');
      return;
    }

    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      setMessageError(
        `Message exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters`
      );
      return;
    }

    if (!socket || !socket.connected) {
      setMessageError(
        'Real-time connection is unavailable. Please wait to reconnect and try again.'
      );
      return;
    }

    setMessageError('');
    setIsSending(true);

    socket.emit(
      'direct-message:send',
      { conversationId: selectedConversationId, content: trimmed },
      (ack) => {
        setIsSending(false);
        if (ack?.status === 'ok' && ack.data?.message) {
          const saved = ack.data.message;
          setMessages((prev) => appendUniqueMessage(prev, saved));
          setConversations((prev) =>
            prev.map((c) =>
              c.id === selectedConversationId
                ? { ...c, lastMessage: saved, updatedAt: saved.createdAt }
                : c
            )
          );
          setDraft('');
        } else {
          setMessageError(ack?.message || 'Failed to send direct message');
        }
      }
    );
  }

  function handleFormSubmit(event) {
    event.preventDefault();
    submitMessage();
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submitMessage();
    }
  }

  return (
    <>
      <aside className="chat-sidebar" aria-label="Direct conversations">
        <div className="chat-sidebar-header">
          <h1>Direct Messages</h1>
          <span
            className={`connection-pill${isConnected ? ' is-online' : ''}`}
          >
            {isConnected ? 'Connected' : 'Connecting...'}
          </span>
        </div>

        {conversationError && (
          <div className="form-alert" role="alert">
            {conversationError}
          </div>
        )}

        <div className="channel-group">
          <h2>Start Conversation</h2>
          <label htmlFor="dm-user-search" className="sr-only">
            Search users
          </label>
          <input
            id="dm-user-search"
            type="search"
            className="dm-search-input"
            placeholder="Search users by name..."
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
          />
          {isLoadingUsers ? (
            <p className="chat-muted">Searching users...</p>
          ) : selectableUsers.length === 0 ? (
            <p className="chat-muted">No users found.</p>
          ) : (
            <ul className="channel-list dm-user-list">
              {selectableUsers.map((candidate) => (
                <li key={candidate.id} className="discover-channel-item">
                  <div className="dm-user-row">
                    <ParticipantAvatar participant={candidate} />
                    <div>
                      <div className="channel-item-name">
                        {candidate.displayName}
                      </div>
                      <span className="channel-item-count">
                        @{candidate.username}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="button-secondary chat-small-btn"
                    disabled={isStartingConversation}
                    onClick={() => handleStartConversation(candidate.id)}
                  >
                    Message
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="channel-group">
          <h2>Conversations</h2>
          {isLoadingConversations ? (
            <p aria-busy="true">Loading conversations...</p>
          ) : conversations.length === 0 ? (
            <p className="chat-muted">
              No direct conversations yet. Choose a user above to start chatting.
            </p>
          ) : (
            <ul className="channel-list">
              {conversations.map((conv) => {
                const other = conv.otherParticipant;
                const preview = conv.lastMessage?.content || 'No messages yet';
                return (
                  <li key={conv.id}>
                    <button
                      type="button"
                      className={`channel-item-btn${
                        conv.id === selectedConversationId ? ' is-active' : ''
                      }`}
                      onClick={() => setSelectedConversationId(conv.id)}
                    >
                      <div className="dm-user-row">
                        <ParticipantAvatar participant={other} />
                        <div className="dm-conv-info">
                          <span className="channel-item-name">
                            {other?.displayName || 'Unknown User'}
                          </span>
                          <span className="dm-preview">
                            {preview.length > 42
                              ? `${preview.slice(0, 42)}...`
                              : preview}
                          </span>
                          {conv.lastMessage?.createdAt && (
                            <span className="channel-item-count">
                              {formatMessageTime(conv.lastMessage.createdAt)}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>

      <div className="chat-main">
        {!selectedConversation ? (
          <div className="chat-empty-state">
            <h2>Direct Messages</h2>
            <p className="chat-muted">
              Select a conversation or start a new one from the sidebar.
            </p>
          </div>
        ) : (
          <>
            <header className="chat-channel-header">
              <div className="dm-user-row">
                <ParticipantAvatar
                  participant={selectedConversation.otherParticipant}
                />
                <div>
                  <h2>
                    {selectedConversation.otherParticipant?.displayName ||
                      'Direct Message'}
                  </h2>
                  {selectedConversation.otherParticipant?.username && (
                    <p className="chat-muted">
                      @{selectedConversation.otherParticipant.username}
                    </p>
                  )}
                </div>
              </div>
              <span
                className={`connection-pill${isConnected ? ' is-online' : ''}`}
              >
                {isConnected ? 'Connected' : 'Connecting...'}
              </span>
            </header>

            {messageError && (
              <div className="form-alert chat-alert" role="alert">
                {messageError}
              </div>
            )}

            <div
              className="chat-messages"
              role="log"
              aria-live="polite"
              aria-label="Direct messages"
            >
              {isLoadingMessages ? (
                <p aria-busy="true">Loading messages...</p>
              ) : messages.length === 0 ? (
                <p className="chat-muted">
                  No messages yet. Say hello to start the conversation!
                </p>
              ) : (
                messages.map((msg) => {
                  const isOwn = currentUser && msg.senderId === currentUser.id;
                  return (
                    <article
                      key={msg.id}
                      className={`chat-message${isOwn ? ' is-own' : ''}`}
                    >
                      <div className="chat-message-meta">
                        <strong>
                          {msg.sender?.displayName || 'Unknown User'}
                        </strong>
                        <span>{formatMessageTime(msg.createdAt)}</span>
                      </div>
                      <p className="chat-message-body">{msg.content}</p>
                    </article>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            <form onSubmit={handleFormSubmit} className="chat-composer">
              <label htmlFor="dm-message-input" className="sr-only">
                Direct message input
              </label>
              <textarea
                id="dm-message-input"
                rows="2"
                placeholder={`Message ${
                  selectedConversation.otherParticipant?.displayName || 'user'
                } (Enter to send, Shift+Enter for new line)`}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={isSending}
              />
              <div className="chat-composer-footer">
                <span
                  className={`chat-char-count${
                    draft.trim().length > MAX_MESSAGE_LENGTH ? ' is-over' : ''
                  }`}
                >
                  {draft.trim().length} / {MAX_MESSAGE_LENGTH}
                </span>
                <button
                  type="submit"
                  className="button-primary chat-send-btn"
                  disabled={isSending}
                >
                  {isSending ? 'Sending...' : 'Send'}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </>
  );
}

export default DirectMessagesPanel;
