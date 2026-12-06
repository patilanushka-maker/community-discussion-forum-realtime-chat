import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import {
  createBookmarkRequest,
  fetchBookmarkStatus,
  removeBookmarkRequest,
} from '../../services/bookmarkService';

function BookmarkButton({ postId, initialBookmarked = undefined, onRemoved }) {
  const { isAuthenticated } = useAuth();

  const hasInitial = initialBookmarked !== undefined;
  const [bookmarked, setBookmarked] = useState(
    hasInitial ? initialBookmarked : false
  );
  const [isLoading, setIsLoading] = useState(isAuthenticated && !hasInitial);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) {
      setBookmarked(false);
      setIsLoading(false);
      return undefined;
    }

    if (hasInitial) {
      setBookmarked(initialBookmarked);
      setIsLoading(false);
      return undefined;
    }

    let isMounted = true;

    async function loadStatus() {
      setIsLoading(true);
      setErrorMessage('');
      try {
        const data = await fetchBookmarkStatus(postId);
        if (isMounted && data) {
          setBookmarked(Boolean(data.bookmarked));
        }
      } catch (error) {
        if (isMounted) {
          setErrorMessage(error.message || 'Failed to load bookmark status');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadStatus();
    return () => {
      isMounted = false;
    };
  }, [postId, isAuthenticated, hasInitial, initialBookmarked]);

  async function handleToggle() {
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
      if (bookmarked) {
        await removeBookmarkRequest(postId);
        setBookmarked(false);
        if (onRemoved) {
          onRemoved(postId);
        }
      } else {
        await createBookmarkRequest(postId);
        setBookmarked(true);
      }
    } catch (error) {
      setErrorMessage(error.message || 'Failed to update bookmark');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="bookmark-control">
      <button
        type="button"
        className={`bookmark-btn${bookmarked ? ' is-active' : ''}`}
        aria-pressed={bookmarked}
        disabled={isLoading || isSubmitting}
        onClick={handleToggle}
      >
        {isSubmitting
          ? 'Saving...'
          : bookmarked
            ? '★ Bookmarked'
            : '☆ Bookmark'}
      </button>

      {showLoginPrompt && (
        <p className="vote-feedback" role="status">
          Please <Link to="/login">sign in</Link> to bookmark posts.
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

export default BookmarkButton;
