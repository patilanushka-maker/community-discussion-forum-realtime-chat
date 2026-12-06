import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../App';
import * as chatService from '../services/chatService';
import * as socketService from '../services/socketService';

vi.mock('../services/chatService', () => ({
  fetchPublicChannels: vi.fn(),
  fetchMyChannels: vi.fn(),
  joinChannelRequest: vi.fn(),
  leaveChannelRequest: vi.fn(),
  fetchChannelMessages: vi.fn(),
  fetchConversations: vi.fn(),
  startConversationRequest: vi.fn(),
  fetchConversationMessages: vi.fn(),
  fetchChattableUsers: vi.fn(),
}));

vi.mock('../services/socketService', () => ({
  createChatSocket: vi.fn(),
}));

function createMockSocket() {
  const listeners = new Map();
  return {
    connected: true,
    on: vi.fn((event, handler) => {
      const list = listeners.get(event) || [];
      list.push(handler);
      listeners.set(event, list);
    }),
    off: vi.fn((event, handler) => {
      const list = listeners.get(event) || [];
      listeners.set(
        event,
        handler ? list.filter((h) => h !== handler) : []
      );
    }),
    emit: vi.fn(),
    disconnect: vi.fn(),
    trigger(event, payload) {
      for (const handler of listeners.get(event) || []) {
        handler(payload);
      }
    },
  };
}

const currentUser = {
  id: 10,
  username: 'liam_dev',
  email: 'liam.dev@example.com',
  displayName: 'Liam Chen',
  role: 'MEMBER',
  status: 'ACTIVE',
};

const priyaUser = {
  id: 20,
  username: 'priya_ui',
  displayName: 'Priya Nair',
  avatarUrl: null,
  role: 'MEMBER',
};

const mayaUser = {
  id: 30,
  username: 'maya_mod',
  displayName: 'Maya Patel',
  avatarUrl: null,
  role: 'MODERATOR',
};

const conv1 = {
  id: 501,
  otherParticipant: priyaUser,
  lastMessage: {
    id: 900,
    content: 'Thanks for reviewing my PR!',
    conversationId: 501,
    channelId: null,
    senderId: 20,
    sender: priyaUser,
    createdAt: '2026-12-06T09:00:00.000Z',
  },
  createdAt: '2026-12-06T08:00:00.000Z',
  updatedAt: '2026-12-06T09:00:00.000Z',
};

const conv2 = {
  id: 502,
  otherParticipant: mayaUser,
  lastMessage: null,
  createdAt: '2026-12-06T08:30:00.000Z',
  updatedAt: '2026-12-06T08:30:00.000Z',
};

describe('Frontend Direct Messaging Interface (Phase 12)', () => {
  let mockSocket;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSocket = createMockSocket();
    socketService.createChatSocket.mockReturnValue(mockSocket);

    chatService.fetchMyChannels.mockResolvedValue([]);
    chatService.fetchPublicChannels.mockResolvedValue([]);
    chatService.fetchChannelMessages.mockResolvedValue({
      messages: [],
      pagination: { page: 1, limit: 25, total: 0, totalPages: 0 },
    });
    chatService.fetchConversations.mockResolvedValue([conv1, conv2]);
    chatService.fetchChattableUsers.mockResolvedValue([
      currentUser, // intentionally included to verify self-filtering
      priyaUser,
      mayaUser,
    ]);
    chatService.fetchConversationMessages.mockResolvedValue({
      messages: [conv1.lastMessage],
      pagination: { page: 1, limit: 25, total: 1, totalPages: 1 },
    });
  });

  async function openDirectMessagesTab() {
    const utils = render(
      <MemoryRouter initialEntries={['/chat']}>
        <App initialUser={currentUser} />
      </MemoryRouter>
    );
    const dmTab = screen.getByRole('tab', { name: /direct messages/i });
    fireEvent.click(dmTab);
    return utils;
  }

  it('displays direct conversations, prevents self-selection, and loads message history', async () => {
    await openDirectMessagesTab();

    await waitFor(() => {
      expect(
        screen.getAllByText('Thanks for reviewing my PR!').length
      ).toBeGreaterThanOrEqual(1);
    });

    // Self-user must not appear in Start Conversation selectable list
    const messageButtons = screen.getAllByRole('button', {
      name: /^message$/i,
    });
    expect(messageButtons).toHaveLength(2); // only Priya and Maya, not Liam
    expect(screen.queryByText('liam.dev@example.com')).toBeNull();

    // Joined conversation room on Socket.IO
    expect(mockSocket.emit).toHaveBeenCalledWith(
      'conversation:join',
      { conversationId: 501 },
      expect.any(Function)
    );
  });

  it('renders an empty state when the user has no conversations yet', async () => {
    chatService.fetchConversations.mockResolvedValueOnce([]);

    await openDirectMessagesTab();

    await waitFor(() => {
      expect(
        screen.getByText(/no direct conversations yet/i)
      ).toBeInTheDocument();
    });
  });

  it('starts a new conversation via user selection and switches cleanly with conversation:leave', async () => {
    chatService.fetchConversations.mockResolvedValueOnce([conv1]);
    chatService.startConversationRequest.mockResolvedValueOnce(conv2);
    chatService.fetchConversationMessages
      .mockResolvedValueOnce({
        messages: [conv1.lastMessage],
        pagination: { page: 1, limit: 25, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        messages: [],
        pagination: { page: 1, limit: 25, total: 0, totalPages: 0 },
      });

    await openDirectMessagesTab();

    await screen.findAllByText('Thanks for reviewing my PR!');

    const messageButtons = screen.getAllByRole('button', {
      name: /^message$/i,
    });
    // Click Message next to Maya (2nd candidate)
    fireEvent.click(messageButtons[1]);

    await waitFor(() => {
      expect(chatService.startConversationRequest).toHaveBeenCalledWith(30);
    });

    await waitFor(() => {
      expect(mockSocket.emit).toHaveBeenCalledWith('conversation:leave', {
        conversationId: 501,
      });
      expect(mockSocket.emit).toHaveBeenCalledWith(
        'conversation:join',
        { conversationId: 502 },
        expect.any(Function)
      );
    });
  });

  it('sends a DM, deduplicates broadcast + ack, receives live DMs, and preserves draft on error', async () => {
    const sentDm = {
      id: 901,
      content: 'Hey Priya, glad it helped!',
      conversationId: 501,
      channelId: null,
      senderId: currentUser.id,
      sender: { id: currentUser.id, username: 'liam_dev', displayName: 'Liam Chen' },
      createdAt: '2026-12-06T09:05:00.000Z',
    };

    let shouldFailNext = false;
    mockSocket.emit.mockImplementation((event, payload, ack) => {
      if (event === 'direct-message:send' && typeof ack === 'function') {
        if (shouldFailNext) {
          ack({ status: 'error', message: 'Conversation membership required' });
        } else {
          ack({ status: 'ok', data: { message: sentDm } });
          mockSocket.trigger('direct-message:new', { message: sentDm });
        }
      }
    });

    const { unmount } = await openDirectMessagesTab();
    await screen.findAllByText('Thanks for reviewing my PR!');

    const input = await screen.findByLabelText(/direct message input/i);

    // Send valid DM -> clears input and deduplicates ack + broadcast
    fireEvent.change(input, { target: { value: 'Hey Priya, glad it helped!' } });
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: false });

    await waitFor(() => {
      expect(input).toHaveValue('');
    });
    // Appears in message list (1) and sidebar preview (1) -> verify message body count is 1
    const msgBodies = screen
      .getAllByText('Hey Priya, glad it helped!')
      .filter((el) => el.classList.contains('chat-message-body'));
    expect(msgBodies).toHaveLength(1);

    // Receive live DM from Priya
    act(() => {
      mockSocket.trigger('direct-message:new', {
        message: {
          id: 902,
          content: 'Live DM reply from Priya!',
          conversationId: 501,
          channelId: null,
          senderId: 20,
          sender: priyaUser,
          createdAt: '2026-12-06T09:06:00.000Z',
        },
      });
    });

    const liveBodies = screen
      .getAllByText('Live DM reply from Priya!')
      .filter((el) => el.classList.contains('chat-message-body'));
    expect(liveBodies).toHaveLength(1);

    // Failed ack preserves draft and displays error
    shouldFailNext = true;
    fireEvent.change(input, { target: { value: 'Draft kept on failure' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Conversation membership required'
      );
    });
    expect(input).toHaveValue('Draft kept on failure');

    // Switching back to Channel Chat cleans up DM listener and shows channel view
    fireEvent.click(screen.getByRole('tab', { name: /channel chat/i }));
    expect(mockSocket.off).toHaveBeenCalledWith(
      'direct-message:new',
      expect.any(Function)
    );
    expect(screen.getByText(/my channels/i)).toBeInTheDocument();

    unmount();
    expect(mockSocket.disconnect).toHaveBeenCalledTimes(1);
  });

  it('handles offline sends, reconnect room rejoin, and unauthorized conversation history errors', async () => {
    mockSocket.connected = false;
    chatService.fetchConversationMessages.mockRejectedValueOnce(
      new Error('Conversation membership required')
    );

    await openDirectMessagesTab();

    // Unauthorized/failed history load surfaces error cleanly
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Conversation membership required'
      );
    });

    const input = await screen.findByLabelText(/direct message input/i);

    // Offline send preserves draft and does not emit direct-message:send
    fireEvent.change(input, { target: { value: 'Offline DM draft' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      /real-time connection is unavailable/i
    );
    expect(input).toHaveValue('Offline DM draft');
    expect(mockSocket.emit).not.toHaveBeenCalledWith(
      'direct-message:send',
      expect.anything(),
      expect.anything()
    );

    // Reconnect clears error banner and re-joins the active conversation room
    act(() => {
      mockSocket.connected = true;
      mockSocket.trigger('connect');
    });

    expect(screen.queryByRole('alert')).toBeNull();
    expect(mockSocket.emit).toHaveBeenCalledWith(
      'conversation:join',
      { conversationId: 501 },
      expect.any(Function)
    );
  });
});
