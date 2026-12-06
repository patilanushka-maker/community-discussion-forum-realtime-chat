import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../App';
import * as forumService from '../services/forumService';

vi.mock('../services/forumService', () => ({
  fetchCategories: vi.fn(),
  fetchPosts: vi.fn(),
  fetchPostById: vi.fn(),
  createPostRequest: vi.fn(),
  updatePostRequest: vi.fn(),
  deletePostRequest: vi.fn(),
}));

vi.mock('../services/commentService', () => ({
  fetchComments: vi.fn().mockResolvedValue([]),
  createCommentRequest: vi.fn(),
  createReplyRequest: vi.fn(),
  updateCommentRequest: vi.fn(),
  deleteCommentRequest: vi.fn(),
}));

vi.mock('../services/voteService', () => ({
  fetchPostVotes: vi.fn().mockResolvedValue({
    postId: 101,
    upvotes: 0,
    downvotes: 0,
    score: 0,
    userVote: null,
  }),
  castVoteRequest: vi.fn(),
}));

vi.mock('../services/bookmarkService', () => ({
  fetchBookmarkStatus: vi.fn().mockResolvedValue({
    postId: 101,
    bookmarked: false,
  }),
  createBookmarkRequest: vi.fn(),
  removeBookmarkRequest: vi.fn(),
  fetchUserBookmarks: vi.fn(),
}));

const sampleCategories = [
  { id: 1, name: 'General Discussion', slug: 'general-discussion', postCount: 1 },
  { id: 2, name: 'Web Development', slug: 'web-development', postCount: 2 },
];

const samplePosts = [
  {
    id: 101,
    title: 'Organizing React Features Cleanly',
    content: 'Grouping domain UI under src/features keeps components maintainable.',
    authorId: 10,
    categoryId: 2,
    createdAt: '2026-12-01T10:00:00.000Z',
    author: { id: 10, username: 'liam_dev', displayName: 'Liam Chen', role: 'MEMBER' },
    category: { id: 2, name: 'Web Development', slug: 'web-development' },
  },
];

const authorUser = {
  id: 10,
  username: 'liam_dev',
  email: 'liam.dev@example.com',
  displayName: 'Liam Chen',
  role: 'MEMBER',
  status: 'ACTIVE',
};

const otherMember = {
  id: 20,
  username: 'priya_ui',
  email: 'priya.ui@example.com',
  displayName: 'Priya Nair',
  role: 'MEMBER',
  status: 'ACTIVE',
};

describe('Frontend Forum Categories and Posts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    forumService.fetchCategories.mockResolvedValue(sampleCategories);
  });

  it('renders the forum listing and filters posts by category', async () => {
    forumService.fetchPosts.mockResolvedValue({
      posts: samplePosts,
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });

    render(
      <MemoryRouter initialEntries={['/forum']}>
        <App initialUser={null} />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByRole('link', { name: /organizing react features cleanly/i })
      ).toBeInTheDocument();
    });

    expect(screen.getByText('Liam Chen')).toBeInTheDocument();

    const webDevFilter = await screen.findByRole('button', {
      name: /web development \(2\)/i,
    });
    fireEvent.click(webDevFilter);

    await waitFor(() => {
      expect(forumService.fetchPosts).toHaveBeenCalledWith({
        page: 1,
        limit: 10,
        category: 'web-development',
      });
    });
  });

  it('renders the post detail page and hides edit/delete for unauthorized users', async () => {
    forumService.fetchPostById.mockResolvedValue(samplePosts[0]);

    render(
      <MemoryRouter initialEntries={['/forum/posts/101']}>
        <App initialUser={otherMember} />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /organizing react features cleanly/i })
      ).toBeInTheDocument();
    });

    expect(screen.queryByRole('link', { name: /edit post/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /delete post/i })).toBeNull();
  });

  it('shows edit and confirmed delete actions for the post author', async () => {
    forumService.fetchPostById.mockResolvedValue(samplePosts[0]);
    forumService.deletePostRequest.mockResolvedValueOnce(undefined);
    forumService.fetchPosts.mockResolvedValue({
      posts: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
    });

    render(
      <MemoryRouter initialEntries={['/forum/posts/101']}>
        <App initialUser={authorUser} />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByRole('link', { name: /edit post/i })
      ).toHaveAttribute('href', '/forum/posts/101/edit');
    });

    fireEvent.click(screen.getByRole('button', { name: /delete post/i }));
    expect(
      screen.getByText(/delete this post permanently/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /confirm delete/i }));

    await waitFor(() => {
      expect(forumService.deletePostRequest).toHaveBeenCalledWith(101);
    });
  });

  it('redirects unauthenticated users away from /forum/new to /login', () => {
    render(
      <MemoryRouter initialEntries={['/forum/new']}>
        <App initialUser={null} />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: /sign in/i })
    ).toBeInTheDocument();
  });

  it('submits the create-post form when authenticated and navigates to post detail', async () => {
    const createdPost = {
      ...samplePosts[0],
      id: 202,
      title: 'My New Forum Discussion',
      content: 'This is a brand new discussion topic created in tests.',
    };
    forumService.createPostRequest.mockResolvedValueOnce(createdPost);
    forumService.fetchPostById.mockResolvedValueOnce(createdPost);

    render(
      <MemoryRouter initialEntries={['/forum/new']}>
        <App initialUser={authorUser} />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/^title$/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/^title$/i), {
      target: { value: 'My New Forum Discussion' },
    });
    fireEvent.change(screen.getByLabelText(/^category$/i), {
      target: { value: '2' },
    });
    fireEvent.change(screen.getByLabelText(/^content$/i), {
      target: { value: 'This is a brand new discussion topic created in tests.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /publish post/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /my new forum discussion/i })
      ).toBeInTheDocument();
    });

    expect(forumService.createPostRequest).toHaveBeenCalledWith({
      title: 'My New Forum Discussion',
      categoryId: '2',
      content: 'This is a brand new discussion topic created in tests.',
    });
  });
});
