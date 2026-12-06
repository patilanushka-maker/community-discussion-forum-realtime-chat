import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../features/auth/AuthContext';
import VoteControls from '../features/forum/VoteControls';
import * as voteService from '../services/voteService';

vi.mock('../services/voteService', () => ({
  fetchPostVotes: vi.fn(),
  castVoteRequest: vi.fn(),
}));

const loggedInUser = {
  id: 10,
  username: 'liam_dev',
  displayName: 'Liam Chen',
  role: 'MEMBER',
};

function renderVotes(initialUser) {
  return render(
    <MemoryRouter>
      <AuthProvider initialUser={initialUser}>
        <VoteControls postId={101} />
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('VoteControls', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('displays vote counts and highlights the selected vote', async () => {
    voteService.fetchPostVotes.mockResolvedValueOnce({
      postId: 101,
      upvotes: 5,
      downvotes: 1,
      score: 4,
      userVote: 1,
    });

    renderVotes(loggedInUser);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /upvote/i })).toHaveTextContent(
        'Upvote (5)'
      );
    });

    expect(screen.getByRole('button', { name: /upvote/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: /downvote/i })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
  });

  it('supports upvoting, changing to downvote, and removing an existing vote', async () => {
    voteService.fetchPostVotes.mockResolvedValueOnce({
      postId: 101,
      upvotes: 0,
      downvotes: 0,
      score: 0,
      userVote: null,
    });

    voteService.castVoteRequest
      .mockResolvedValueOnce({
        postId: 101,
        upvotes: 1,
        downvotes: 0,
        score: 1,
        userVote: 1,
        action: 'created',
      })
      .mockResolvedValueOnce({
        postId: 101,
        upvotes: 0,
        downvotes: 1,
        score: -1,
        userVote: -1,
        action: 'updated',
      })
      .mockResolvedValueOnce({
        postId: 101,
        upvotes: 0,
        downvotes: 0,
        score: 0,
        userVote: null,
        action: 'removed',
      });

    renderVotes(loggedInUser);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /upvote/i })).not.toBeDisabled();
    });

    // Upvote
    fireEvent.click(screen.getByRole('button', { name: /upvote/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /upvote/i })).toHaveTextContent(
        'Upvote (1)'
      );
    });
    expect(voteService.castVoteRequest).toHaveBeenLastCalledWith(101, 1);

    // Change to downvote
    fireEvent.click(screen.getByRole('button', { name: /downvote/i }));
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /downvote/i })
      ).toHaveTextContent('Downvote (1)');
    });
    expect(voteService.castVoteRequest).toHaveBeenLastCalledWith(101, -1);

    // Click downvote again to remove
    fireEvent.click(screen.getByRole('button', { name: /downvote/i }));
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /downvote/i })
      ).toHaveTextContent('Downvote (0)');
    });
    expect(screen.getByRole('button', { name: /downvote/i })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
  });

  it('shows a login prompt when a guest tries to vote', async () => {
    voteService.fetchPostVotes.mockResolvedValueOnce({
      postId: 101,
      upvotes: 2,
      downvotes: 0,
      score: 2,
      userVote: null,
    });

    renderVotes(null);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /upvote/i })).not.toBeDisabled();
    });

    fireEvent.click(screen.getByRole('button', { name: /upvote/i }));
    expect(screen.getByRole('link', { name: /sign in/i })).toBeInTheDocument();
    expect(voteService.castVoteRequest).not.toHaveBeenCalled();
  });

  it('displays an error message when a vote request fails', async () => {
    voteService.fetchPostVotes.mockResolvedValueOnce({
      postId: 101,
      upvotes: 1,
      downvotes: 0,
      score: 1,
      userVote: null,
    });
    voteService.castVoteRequest.mockRejectedValueOnce(
      new Error('Server error while voting')
    );

    renderVotes(loggedInUser);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /upvote/i })).not.toBeDisabled();
    });

    fireEvent.click(screen.getByRole('button', { name: /upvote/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Server error while voting'
      );
    });
  });
});
