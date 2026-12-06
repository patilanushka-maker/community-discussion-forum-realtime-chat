import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../features/auth/AuthContext';
import CommentsSection from '../features/forum/CommentsSection';
import * as commentService from '../services/commentService';

vi.mock('../services/commentService', () => ({
  fetchComments: vi.fn(),
  createCommentRequest: vi.fn(),
  createReplyRequest: vi.fn(),
  updateCommentRequest: vi.fn(),
  deleteCommentRequest: vi.fn(),
}));

const authorUser = {
  id: 10,
  username: 'liam_dev',
  displayName: 'Liam Chen',
  role: 'MEMBER',
};

const otherUser = {
  id: 20,
  username: 'priya_ui',
  displayName: 'Priya Nair',
  role: 'MEMBER',
};

const sampleComments = [
  {
    id: 1,
    content: 'Great explanation of feature folders!',
    status: 'VISIBLE',
    isDeleted: false,
    postId: 101,
    authorId: 10,
    parentId: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    author: { id: 10, username: 'liam_dev', displayName: 'Liam Chen', role: 'MEMBER' },
    replies: [
      {
        id: 2,
        content: 'Totally agree, keeps tests clean too.',
        status: 'VISIBLE',
        isDeleted: false,
        postId: 101,
        authorId: 20,
        parentId: 1,
        createdAt: '2026-12-01T11:00:00.000Z',
        author: { id: 20, username: 'priya_ui', displayName: 'Priya Nair', role: 'MEMBER' },
      },
    ],
  },
];

function renderComments(initialUser) {
  return render(
    <MemoryRouter>
      <AuthProvider initialUser={initialUser}>
        <CommentsSection postId={101} />
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('CommentsSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('displays comments, nested replies, and login prompt for guests', async () => {
    commentService.fetchComments.mockResolvedValueOnce(sampleComments);

    renderComments(null);

    await waitFor(() => {
      expect(
        screen.getByText('Great explanation of feature folders!')
      ).toBeInTheDocument();
    });

    expect(
      screen.getByText('Totally agree, keeps tests clean too.')
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /sign in/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /post comment/i })).toBeNull();
  });

  it('displays an empty state when a post has no comments', async () => {
    commentService.fetchComments.mockResolvedValueOnce([]);

    renderComments(authorUser);

    await waitFor(() => {
      expect(screen.getByText(/no comments yet/i)).toBeInTheDocument();
    });
  });

  it('submits a new comment and appends it to the list', async () => {
    commentService.fetchComments.mockResolvedValueOnce([]);
    commentService.createCommentRequest.mockResolvedValueOnce({
      id: 50,
      content: 'Brand new comment',
      status: 'VISIBLE',
      isDeleted: false,
      postId: 101,
      authorId: 10,
      parentId: null,
      createdAt: '2026-12-02T10:00:00.000Z',
      author: authorUser,
      replies: [],
    });

    renderComments(authorUser);

    await waitFor(() => {
      expect(screen.getByLabelText(/add a comment/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/add a comment/i), {
      target: { value: 'Brand new comment' },
    });
    fireEvent.click(screen.getByRole('button', { name: /post comment/i }));

    await waitFor(() => {
      expect(screen.getByText('Brand new comment')).toBeInTheDocument();
    });
    expect(commentService.createCommentRequest).toHaveBeenCalledWith(101, {
      content: 'Brand new comment',
    });
  });

  it('submits a reply and displays it underneath the parent comment', async () => {
    commentService.fetchComments.mockResolvedValueOnce(sampleComments);
    commentService.createReplyRequest.mockResolvedValueOnce({
      id: 51,
      content: 'Thanks for the feedback!',
      status: 'VISIBLE',
      isDeleted: false,
      postId: 101,
      authorId: 10,
      parentId: 1,
      createdAt: '2026-12-02T12:00:00.000Z',
      author: authorUser,
    });

    renderComments(authorUser);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^reply$/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^reply$/i }));
    fireEvent.change(screen.getByLabelText(/write a reply/i), {
      target: { value: 'Thanks for the feedback!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /post reply/i }));

    await waitFor(() => {
      expect(screen.getByText('Thanks for the feedback!')).toBeInTheDocument();
    });
    expect(commentService.createReplyRequest).toHaveBeenCalledWith(101, 1, {
      content: 'Thanks for the feedback!',
    });
  });

  it('enforces edit/delete permissions and updates UI after edit and confirmed delete', async () => {
    commentService.fetchComments.mockResolvedValueOnce(sampleComments);
    commentService.updateCommentRequest.mockResolvedValueOnce({
      ...sampleComments[0],
      content: 'Edited comment content',
    });
    commentService.deleteCommentRequest.mockResolvedValueOnce({
      softDeleted: true,
      comment: {
        ...sampleComments[0],
        content: '[Comment deleted]',
        status: 'REMOVED',
        isDeleted: true,
        author: null,
        authorId: null,
      },
    });

    renderComments(authorUser);

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /^edit$/i })).toHaveLength(1);
    });

    // Edit own comment
    fireEvent.click(screen.getByRole('button', { name: /^edit$/i }));
    fireEvent.change(screen.getByLabelText(/edit comment/i), {
      target: { value: 'Edited comment content' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

    await waitFor(() => {
      expect(screen.getByText('Edited comment content')).toBeInTheDocument();
    });

    // Delete with confirmation
    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
    expect(screen.getByText(/delete this comment\?/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /confirm delete/i }));

    await waitFor(() => {
      expect(screen.getByText('[Comment deleted]')).toBeInTheDocument();
    });
  });

  it('hides edit and delete buttons for comments authored by other users', async () => {
    commentService.fetchComments.mockResolvedValueOnce([
      { ...sampleComments[0], replies: [] },
    ]);

    renderComments(otherUser);

    await waitFor(() => {
      expect(
        screen.getByText('Great explanation of feature folders!')
      ).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: /^edit$/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /^delete$/i })).toBeNull();
  });
});
