import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../App';
import { AuthProvider } from '../features/auth/AuthContext';
import BookmarkButton from '../features/forum/BookmarkButton';
import * as bookmarkService from '../services/bookmarkService';

vi.mock('../services/bookmarkService', () => ({
  fetchBookmarkStatus: vi.fn(),
  createBookmarkRequest: vi.fn(),
  removeBookmarkRequest: vi.fn(),
  fetchUserBookmarks: vi.fn(),
}));

const loggedInUser = {
  id: 10,
  username: 'liam_dev',
  email: 'liam.dev@example.com',
  displayName: 'Liam Chen',
  role: 'MEMBER',
  status: 'ACTIVE',
};

const savedPostItem = {
  id: 500,
  bookmarkedAt: '2026-12-03T10:00:00.000Z',
  post: {
    id: 101,
    title: 'Saved Architecture Guide',
    content: 'How to structure modular Express and React apps.',
    createdAt: '2026-12-01T10:00:00.000Z',
    author: { id: 10, username: 'liam_dev', displayName: 'Liam Chen', role: 'MEMBER' },
    category: { id: 2, name: 'Web Development', slug: 'web-development' },
  },
};

function renderButton(initialUser) {
  return render(
    <MemoryRouter>
      <AuthProvider initialUser={initialUser}>
        <BookmarkButton postId={101} />
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('BookmarkButton and BookmarksPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('toggles bookmark creation and removal for authenticated users', async () => {
    bookmarkService.fetchBookmarkStatus.mockResolvedValueOnce({
      postId: 101,
      bookmarked: false,
    });
    bookmarkService.createBookmarkRequest.mockResolvedValueOnce({
      postId: 101,
      bookmarked: true,
    });
    bookmarkService.removeBookmarkRequest.mockResolvedValueOnce({
      postId: 101,
      bookmarked: false,
      removed: true,
    });

    renderButton(loggedInUser);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /bookmark/i })).not.toBeDisabled();
    });

    const btn = screen.getByRole('button', { name: /bookmark/i });
    expect(btn).toHaveAttribute('aria-pressed', 'false');

    // Create bookmark
    fireEvent.click(btn);
    await waitFor(() => {
      expect(btn).toHaveAttribute('aria-pressed', 'true');
      expect(btn).toHaveTextContent(/bookmarked/i);
    });
    expect(bookmarkService.createBookmarkRequest).toHaveBeenCalledWith(101);

    // Remove bookmark
    fireEvent.click(btn);
    await waitFor(() => {
      expect(btn).toHaveAttribute('aria-pressed', 'false');
      expect(btn).toHaveTextContent(/bookmark$/i);
    });
    expect(bookmarkService.removeBookmarkRequest).toHaveBeenCalledWith(101);
  });

  it('shows a login prompt when a guest clicks the bookmark button', () => {
    renderButton(null);

    const btn = screen.getByRole('button', { name: /bookmark/i });
    fireEvent.click(btn);

    expect(screen.getByRole('link', { name: /sign in/i })).toBeInTheDocument();
    expect(bookmarkService.createBookmarkRequest).not.toHaveBeenCalled();
  });

  it('shows an error message when bookmark update fails', async () => {
    bookmarkService.fetchBookmarkStatus.mockResolvedValueOnce({
      postId: 101,
      bookmarked: false,
    });
    bookmarkService.createBookmarkRequest.mockRejectedValueOnce(
      new Error('Unable to save bookmark')
    );

    renderButton(loggedInUser);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /bookmark/i })).not.toBeDisabled();
    });

    fireEvent.click(screen.getByRole('button', { name: /bookmark/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Unable to save bookmark'
      );
    });
  });

  it('renders Saved Posts page, allows removing a bookmark, and shows empty state', async () => {
    bookmarkService.fetchUserBookmarks.mockResolvedValueOnce({
      bookmarks: [savedPostItem],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
    bookmarkService.removeBookmarkRequest.mockResolvedValueOnce({
      postId: 101,
      bookmarked: false,
      removed: true,
    });

    render(
      <MemoryRouter initialEntries={['/bookmarks']}>
        <App initialUser={loggedInUser} />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByRole('link', { name: /saved architecture guide/i })
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /bookmarked/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/you have not bookmarked any posts yet/i)
      ).toBeInTheDocument();
    });
  });

  it('redirects guests from /bookmarks to /login', () => {
    render(
      <MemoryRouter initialEntries={['/bookmarks']}>
        <App initialUser={null} />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: /sign in/i })
    ).toBeInTheDocument();
  });
});
