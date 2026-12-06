import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { castVoteRequest, fetchPostVotes } from '../../services/voteService';

function VoteControls({ postId }) {
  const { isAuthenticated } = useAuth();

  const [votes, setVotes] = useState({
    upvotes: 0,
    downvotes: 0,
    score: 0,
    userVote: null,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function loadVotes() {
      setIsLoading(true);
      setErrorMessage('');
      try {
        const data = await fetchPostVotes(postId);
        if (isMounted && data) {
          setVotes(data);
        }
      } catch (error) {
        if (isMounted) {
          setErrorMessage(error.message || 'Failed to load votes');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadVotes();
    return () => {
      isMounted = false;
    };
  }, [postId, isAuthenticated]);

  async function handleVote(value) {
    if (!isAuthenticated) {
      setShowLoginPrompt(true);
      return;
    }

    if (isSubmitting) {
      return;
    }

    setShowLoginPrompt(false);
    setErrorMessage('');
    setIsSubmitting(true);

    try {
      const updated = await castVoteRequest(postId, value);
      setVotes(updated);
    } catch (error) {
      setErrorMessage(error.message || 'Failed to submit vote');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="vote-bar" aria-label="Post voting">
      <div className="vote-buttons">
        <button
          type="button"
          className={`vote-btn${votes.userVote === 1 ? ' is-active upvote' : ''}`}
          aria-pressed={votes.userVote === 1}
          aria-label="Upvote"
          disabled={isLoading || isSubmitting}
          onClick={() => handleVote(1)}
        >
          ▲ Upvote ({votes.upvotes})
        </button>

        <button
          type="button"
          className={`vote-btn${
            votes.userVote === -1 ? ' is-active downvote' : ''
          }`}
          aria-pressed={votes.userVote === -1}
          aria-label="Downvote"
          disabled={isLoading || isSubmitting}
          onClick={() => handleVote(-1)}
        >
          ▼ Downvote ({votes.downvotes})
        </button>
      </div>

      {showLoginPrompt && (
        <p className="vote-feedback" role="status">
          Please <Link to="/login">sign in</Link> to vote on posts.
        </p>
      )}

      {errorMessage && (
        <p className="vote-error" role="alert">
          {errorMessage}
        </p>
      )}
    </div>
  );
}

export default VoteControls;
