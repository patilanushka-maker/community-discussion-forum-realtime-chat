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
}));

vi.mock('../services/socketService', () => ({
  createChatSocket: vi.fn(),
}));

function createMockSocket() {
  const listeners = new Map();
  return {
    connected: true,
    on: vi.fn((event, handler) => {
      listeners.set(event, handler);
    }),
    off: vi.fn((event) => {
      listeners.delete(event);
    }),
    emit: vi.fn(),
    disconnect: vi.fn(),
    trigger(event, payload) {
      const handler = listeners.get(event);
      if (handler) {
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

const generalChannel = {
  id: 1,
  name: 'General Lobby',
  slug: 'general-lobby',
  description: 'Main community chat room.',
  isPublic: true,
  memberCount: 4,
  isMember: true,
  memberRole: 'MEMBER',
};

const devHelpChannel = {
  id: 2,
  name: 'Dev Help',
  slug: 'dev-help',
  description: 'Troubleshooting room.',
  isPublic: true,
  memberCount: 2,
  isMember: false,
  memberRole: null,
};

const initialMessages = [
  {
    id: 100,
    content: 'Welcome to General Lobby!',
    channelId: 1,
    conversationId: null,
    senderId: 1,
    sender: { id: 1, username: 'alice_admin', displayName: 'Alice Mercer' },
    createdAt: '2026-12-06T08:00:00.000Z',
  },
];

describe('Frontend Real-Time Channel Chat Interface (Phase 10)', () => {
  let mockSocket;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSocket = createMockSocket();
    socketService.createChatSocket.mockReturnValue(mockSocket);

    chatService.fetchMyChannels.mockResolvedValue([generalChannel]);
    chatService.fetchPublicChannels.mockResolvedValue([
      generalChannel,
      devHelpChannel,
    ]);
    chatService.fetchChannelMessages.mockResolvedValue({
      messages: initialMessages,
      pagination: { page: 1, limit: 25, total: 1, totalPages: 1 },
    });
  });

  it('redirects unauthenticated guests from /chat to /login', () => {
    render(
      <MemoryRouter initialEntries={['/chat']}>
        <App initialUser={null} />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: /sign in/i })
    ).toBeInTheDocument();
    expect(socketService.createChatSocket).not.toHaveBeenCalled();
  });

  it('shows loading state, lists joined and public channels, and renders message history', async () => {
    render(
      <MemoryRouter initialEntries={['/chat']}>
        <App initialUser={currentUser} />
      </MemoryRouter>
    );

    expect(screen.getByText(/loading channels/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /# general lobby/i })
      ).toBeInTheDocument();
    });

    expect(screen.getByText('# Dev Help')).toBeInTheDocument();
    expect(screen.getByText('Troubleshooting room.')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Welcome to General Lobby!')).toBeInTheDocument();
    });
    expect(screen.getByText('Alice Mercer')).toBeInTheDocument();
    expect(mockSocket.emit).toHaveBeenCalledWith(
      'channel:join',
      { channelId: 1 },
      expect.any(Function)
    );
  });

  it('supports joining a public channel and leaving a joined channel', async () => {
    chatService.joinChannelRequest.mockResolvedValueOnce({
      channelId: 2,
      isMember: true,
    });
    chatService.leaveChannelRequest.mockResolvedValueOnce({
      channelId: 1,
      isMember: false,
      left: true,
    });

    render(
      <MemoryRouter initialEntries={['/chat']}>
        <App initialUser={currentUser} />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^join$/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^join$/i }));
    await waitFor(() => {
      expect(chatService.joinChannelRequest).toHaveBeenCalledWith(2);
    });

    fireEvent.click(screen.getByRole('button', { name: /leave channel/i }));
    await waitFor(() => {
      expect(chatService.leaveChannelRequest).toHaveBeenCalledWith(1);
    });
    expect(mockSocket.emit).toHaveBeenCalledWith('channel:leave', {
      channelId: 1,
    });
  });

  it('validates empty and oversized messages and sends valid messages without duplicating on broadcast', async () => {
    const sentMessage = {
      id: 101,
      content: 'Hello real-time world!',
      channelId: 1,
      conversationId: null,
      senderId: currentUser.id,
      sender: { id: currentUser.id, username: 'liam_dev', displayName: 'Liam Chen' },
      createdAt: '2026-12-06T08:05:00.000Z',
    };

    mockSocket.emit.mockImplementation((event, payload, ack) => {
      if (event === 'message:send' && typeof ack === 'function') {
        ack({ status: 'ok', data: { message: sentMessage } });
        mockSocket.trigger('message:new', { message: sentMessage });
      }
    });

    render(
      <MemoryRouter initialEntries={['/chat']}>
        <App initialUser={currentUser} />
      </MemoryRouter>
    );

    const input = await screen.findByLabelText(/message input/i);
    await screen.findByText('Welcome to General Lobby!');

    // Empty message rejected on frontend
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      /message cannot be empty/i
    );

    // Oversized message rejected on frontend
    fireEvent.change(input, { target: { value: 'a'.repeat(2001) } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/maximum length/i);

    // Valid message sent via Enter key
    fireEvent.change(input, { target: { value: 'Hello real-time world!' } });
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: false });

    await waitFor(() => {
      expect(input).toHaveValue('');
    });

    // Deduplicated: only 1 instance rendered despite both ack + message:new broadcast
    expect(screen.getAllByText('Hello real-time world!')).toHaveLength(1);
  });

  it('receives real-time incoming messages, handles error acknowledgements, and cleans up socket on unmount', async () => {
    mockSocket.emit.mockImplementation((event, payload, ack) => {
      if (event === 'message:send' && typeof ack === 'function') {
        ack({ status: 'error', message: 'Account is inactive' });
      }
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/chat']}>
        <App initialUser={currentUser} />
      </MemoryRouter>
    );

    const input = await screen.findByLabelText(/message input/i);
    await screen.findByText('Welcome to General Lobby!');

    // Receive incoming real-time message from another user
    act(() => {
      mockSocket.trigger('message:new', {
        message: {
          id: 205,
          content: 'Live incoming message from Maya!',
          channelId: 1,
          conversationId: null,
          senderId: 2,
          sender: { id: 2, username: 'maya_mod', displayName: 'Maya Patel' },
          createdAt: '2026-12-06T08:10:00.000Z',
        },
      });
    });

    expect(
      screen.getByText('Live incoming message from Maya!')
    ).toBeInTheDocument();

    // Error acknowledgement preserves draft and displays server error
    fireEvent.change(input, { target: { value: 'Draft that fails' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Account is inactive'
      );
    });
    expect(input).toHaveValue('Draft that fails');

    // Unmount cleans up all listeners and disconnects socket
    unmount();
    expect(mockSocket.off).toHaveBeenCalledWith('connect', expect.any(Function));
    expect(mockSocket.off).toHaveBeenCalledWith(
      'disconnect',
      expect.any(Function)
    );
    expect(mockSocket.off).toHaveBeenCalledWith(
      'connect_error',
      expect.any(Function)
    );
    expect(mockSocket.off).toHaveBeenCalledWith(
      'message:new',
      expect.any(Function)
    );
    expect(mockSocket.disconnect).toHaveBeenCalledTimes(1);
  });

  it('preserves draft when socket is disconnected and clears error upon reconnect', async () => {
    mockSocket.connected = false;

    render(
      <MemoryRouter initialEntries={['/chat']}>
        <App initialUser={currentUser} />
      </MemoryRouter>
    );

    const input = await screen.findByLabelText(/message input/i);
    await screen.findByText('Welcome to General Lobby!');
    expect(screen.getByText(/connecting\.\.\./i)).toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'Offline draft message' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      /real-time connection is unavailable/i
    );
    expect(input).toHaveValue('Offline draft message');
    expect(mockSocket.emit).not.toHaveBeenCalledWith(
      'message:send',
      expect.anything(),
      expect.anything()
    );

    // Simulate reconnect
    act(() => {
      mockSocket.connected = true;
      mockSocket.trigger('connect');
    });

    expect(screen.getByText(/^connected$/i)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
