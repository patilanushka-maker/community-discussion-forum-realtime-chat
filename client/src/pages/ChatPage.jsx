import { useCallback, useEffect, useRef, useState } from 'react';
import DirectMessagesPanel from '../features/chat/DirectMessagesPanel';
import {
  appendUniqueMessage,
  formatMessageTime,
  MAX_MESSAGE_LENGTH,
} from '../features/chat/chatUtils';
import { useAuth } from '../hooks/useAuth';
import {
  fetchChannelMessages,
  fetchMyChannels,
  fetchPublicChannels,
  joinChannelRequest,
  leaveChannelRequest,
} from '../services/chatService';
import { createChatSocket } from '../services/socketService';

function ChatPage() {
  const { user } = useAuth();

  const [activeMode, setActiveMode] = useState('channels');
  const [myChannels, setMyChannels] = useState([]);
  const [publicChannels, setPublicChannels] = useState([]);
  const [selectedChannelId, setSelectedChannelId] = useState(null);

  const [isLoadingChannels, setIsLoadingChannels] = useState(true);
  const [channelError, setChannelError] = useState('');
  const [actionChannelId, setActionChannelId] = useState(null);

  const [messages, setMessages] = useState([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [messageError, setMessageError] = useState('');

  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isConnected, setIsConnected] = useState(false);

  const socketRef = useRef(null);
  const selectedChannelIdRef = useRef(null);
  const messagesEndRef = useRef(null);

  selectedChannelIdRef.current = selectedChannelId;

  const selectedChannel =
    myChannels.find((c) => c.id === selectedChannelId) || null;

  const discoverableChannels = publicChannels.filter(
    (pub) => !myChannels.some((mine) => mine.id === pub.id)
  );

  const loadChannels = useCallback(async (preferredChannelId = null) => {
    setIsLoadingChannels(true);
    setChannelError('');
    try {
      const [mine, pub] = await Promise.all([
        fetchMyChannels(),
        fetchPublicChannels(),
      ]);
      setMyChannels(mine);
      setPublicChannels(pub);

      setSelectedChannelId((current) => {
        if (
          preferredChannelId &&
          mine.some((c) => c.id === preferredChannelId)
        ) {
          return preferredChannelId;
        }
        if (current && mine.some((c) => c.id === current)) {
          return current;
        }
        return mine.length > 0 ? mine[0].id : null;
      });
    } catch (error) {
      setChannelError(error.message || 'Failed to load chat channels');
    } finally {
      setIsLoadingChannels(false);
    }
  }, []);

  useEffect(() => {
    loadChannels();
  }, [loadChannels]);

  // Establish a single authenticated Socket.IO connection for the ChatPage lifecycle
  useEffect(() => {
    const socket = createChatSocket();
    socketRef.current = socket;

    function handleConnect() {
      setIsConnected(true);
      setMessageError('');
      if (selectedChannelIdRef.current) {
        socket.emit(
          'channel:join',
          { channelId: selectedChannelIdRef.current },
          (ack) => {
            if (ack?.status === 'error') {
              setMessageError(ack.message || 'Unable to join channel room');
            }
          }
        );
      }
    }

    function handleDisconnect() {
      setIsConnected(false);
    }

    function handleConnectError(error) {
      setIsConnected(false);
      setMessageError(error?.message || 'Real-time connection error');
    }

    function handleIncomingMessage(payload) {
      const incoming = payload?.message;
      if (!incoming) {
        return;
      }
      if (incoming.channelId === selectedChannelIdRef.current) {
        setMessages((prev) => appendUniqueMessage(prev, incoming));
      }
    }

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleConnectError);
    socket.on('message:new', handleIncomingMessage);

    if (socket.connected) {
      setIsConnected(true);
    }

    return () => {
      if (selectedChannelIdRef.current) {
        socket.emit('channel:leave', {
          channelId: selectedChannelIdRef.current,
        });
      }
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleConnectError);
      socket.off('message:new', handleIncomingMessage);
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  // Load history and join Socket.IO room whenever the selected joined channel changes
  useEffect(() => {
    if (!selectedChannelId) {
      setMessages([]);
      return undefined;
    }

    let isMounted = true;
    const channelId = selectedChannelId;

    async function loadHistory() {
      setIsLoadingMessages(true);
      setMessageError('');
      try {
        const data = await fetchChannelMessages(channelId, {
          page: 1,
          limit: 25,
        });
        if (isMounted) {
          setMessages(data.messages || []);
        }
      } catch (error) {
        if (isMounted) {
          setMessages([]);
          setMessageError(error.message || 'Failed to load channel messages');
        }
      } finally {
        if (isMounted) {
          setIsLoadingMessages(false);
        }
      }
    }

    loadHistory();

    const socket = socketRef.current;
    if (socket) {
      socket.emit('channel:join', { channelId }, (ack) => {
        if (isMounted && ack?.status === 'error') {
          setMessageError(ack.message || 'Unable to join channel room');
        }
      });
    }

    return () => {
      isMounted = false;
      if (socketRef.current) {
        socketRef.current.emit('channel:leave', { channelId });
      }
    };
  }, [selectedChannelId]);

  useEffect(() => {
    if (messagesEndRef.current?.scrollIntoView) {
      messagesEndRef.current.scrollIntoView({ behavior: 'auto' });
    }
  }, [messages]);

  async function handleJoinChannel(channelId) {
    setActionChannelId(channelId);
    setChannelError('');
    try {
      await joinChannelRequest(channelId);
      await loadChannels(channelId);
    } catch (error) {
      setChannelError(error.message || 'Failed to join channel');
    } finally {
      setActionChannelId(null);
    }
  }

  async function handleLeaveChannel(channelId) {
    setActionChannelId(channelId);
    setChannelError('');
    setMessageError('');
    try {
      await leaveChannelRequest(channelId);
      if (socketRef.current) {
        socketRef.current.emit('channel:leave', { channelId });
      }
      await loadChannels();
    } catch (error) {
      setChannelError(error.message || 'Failed to leave channel');
    } finally {
      setActionChannelId(null);
    }
  }

  function submitMessage() {
    if (!selectedChannelId || isSending) {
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

    const socket = socketRef.current;
    if (!socket || !socket.connected) {
      setMessageError(
        'Real-time connection is unavailable. Please wait to reconnect and try again.'
      );
      return;
    }

    setMessageError('');
    setIsSending(true);

    socket.emit(
      'message:send',
      { channelId: selectedChannelId, content: trimmed },
      (ack) => {
        setIsSending(false);
        if (ack?.status === 'ok' && ack.data?.message) {
          setMessages((prev) => appendUniqueMessage(prev, ack.data.message));
          setDraft('');
        } else {
          setMessageError(ack?.message || 'Failed to send message');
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
    <div className="chat-page-wrapper">
      <div className="chat-mode-tabs" role="tablist" aria-label="Chat mode">
        <button
          type="button"
          role="tab"
          aria-selected={activeMode === 'channels'}
          className={`filter-pill${activeMode === 'channels' ? ' is-active' : ''}`}
          onClick={() => setActiveMode('channels')}
        >
          Channel Chat
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeMode === 'direct'}
          className={`filter-pill${activeMode === 'direct' ? ' is-active' : ''}`}
          onClick={() => setActiveMode('direct')}
        >
          Direct Messages
        </button>
      </div>

      <section
        className="chat-layout"
        aria-label={activeMode === 'channels' ? 'Channel chat' : 'Direct messages'}
      >
        {activeMode === 'direct' ? (
          <DirectMessagesPanel
            socket={socketRef.current}
            isConnected={isConnected}
            currentUser={user}
          />
        ) : (
          <>
            <aside className="chat-sidebar" aria-label="Chat channels">
        <div className="chat-sidebar-header">
          <h1>Chat</h1>
          <span
            className={`connection-pill${isConnected ? ' is-online' : ''}`}
          >
            {isConnected ? 'Connected' : 'Connecting...'}
          </span>
        </div>

        {channelError && (
          <div className="form-alert" role="alert">
            {channelError}
          </div>
        )}

        {isLoadingChannels ? (
          <p aria-busy="true">Loading channels...</p>
        ) : (
          <>
            <div className="channel-group">
              <h2>My Channels</h2>
              {myChannels.length === 0 ? (
                <p className="chat-muted">
                  You have not joined any channels yet.
                </p>
              ) : (
                <ul className="channel-list">
                  {myChannels.map((channel) => (
                    <li key={channel.id}>
                      <button
                        type="button"
                        className={`channel-item-btn${
                          channel.id === selectedChannelId ? ' is-active' : ''
                        }`}
                        onClick={() => setSelectedChannelId(channel.id)}
                      >
                        <span className="channel-item-name">
                          # {channel.name}
                        </span>
                        <span className="channel-item-count">
                          {channel.memberCount} members
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="channel-group">
              <h2>Public Channels</h2>
              {discoverableChannels.length === 0 ? (
                <p className="chat-muted">No other public channels to join.</p>
              ) : (
                <ul className="channel-list">
                  {discoverableChannels.map((channel) => (
                    <li key={channel.id} className="discover-channel-item">
                      <div>
                        <div className="channel-item-name">
                          # {channel.name}
                        </div>
                        {channel.description && (
                          <p className="channel-item-desc">
                            {channel.description}
                          </p>
                        )}
                        <span className="channel-item-count">
                          {channel.memberCount} members
                        </span>
                      </div>
                      <button
                        type="button"
                        className="button-secondary chat-small-btn"
                        disabled={actionChannelId === channel.id}
                        onClick={() => handleJoinChannel(channel.id)}
                      >
                        {actionChannelId === channel.id ? 'Joining...' : 'Join'}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </aside>

      <div className="chat-main">
        {!selectedChannel ? (
          <div className="chat-empty-state">
            <h2>Select a Channel</h2>
            <p className="chat-muted">
              Choose one of your joined channels or join a public channel from
              the sidebar to start chatting.
            </p>
          </div>
        ) : (
          <>
            <header className="chat-channel-header">
              <div>
                <h2># {selectedChannel.name}</h2>
                {selectedChannel.description && (
                  <p className="chat-muted">{selectedChannel.description}</p>
                )}
              </div>
              <div className="chat-header-actions">
                <span className="channel-item-count">
                  {selectedChannel.memberCount} members
                </span>
                <button
                  type="button"
                  className="button-secondary chat-small-btn"
                  disabled={actionChannelId === selectedChannel.id}
                  onClick={() => handleLeaveChannel(selectedChannel.id)}
                >
                  {actionChannelId === selectedChannel.id
                    ? 'Leaving...'
                    : 'Leave Channel'}
                </button>
              </div>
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
              aria-label="Channel messages"
            >
              {isLoadingMessages ? (
                <p aria-busy="true">Loading messages...</p>
              ) : messages.length === 0 ? (
                <p className="chat-muted">
                  No messages yet. Say hello to start the conversation!
                </p>
              ) : (
                messages.map((msg) => {
                  const isOwn = user && msg.senderId === user.id;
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
              <label htmlFor="chat-message-input" className="sr-only">
                Message input
              </label>
              <textarea
                id="chat-message-input"
                rows="2"
                placeholder={`Message #${selectedChannel.name} (Enter to send, Shift+Enter for new line)`}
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
        )}
      </section>
    </div>
  );
}

export default ChatPage;
