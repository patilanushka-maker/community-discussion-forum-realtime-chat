import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import BookmarkButton from '../features/forum/BookmarkButton';
import { formatPostDate } from '../features/forum/forumUtils';
import { fetchUserBookmarks } from '../services/bookmarkService';

function BookmarksPage() {
  const [bookmarks, setBookmarks] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 0,
  });
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    let isMounted = true;

    async function loadBookmarks() {
      setIsLoading(true);
      setErrorMessage('');
      try {
        const data = await fetchUserBookmarks({ page, limit: 10 });
        if (isMounted) {
          setBookmarks(data.bookmarks);
          setPagination(data.pagination);
        }
      } catch (error) {
        if (isMounted) {
          setErrorMessage(error.message || 'Failed to load saved posts');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadBookmarks();
    return () => {
      isMounted = false;
    };
  }, [page]);

  function handleBookmarkRemoved(removedPostId) {
    setBookmarks((prev) =>
      prev.filter((item) => item.post.id !== removedPostId)
    );
  }

  return (
    <section className="forum-section">
      <div className="forum-header">
        <div>
          <h1>Saved Posts</h1>
          <p className="auth-subtitle">
            Posts you have bookmarked for quick reference.
          </p>
        </div>
        <Link to="/forum" className="button-secondary forum-cta">
          Browse Forum
        </Link>
      </div>

      {errorMessage && (
        <div className="form-alert" role="alert">
          {errorMessage}
        </div>
      )}

      {isLoading ? (
        <div className="state-card" aria-busy="true">
          <p>Loading saved posts...</p>
        </div>
      ) : bookmarks.length === 0 ? (
        <div className="state-card">
          <p>You have not bookmarked any posts yet.</p>
          <Link to="/forum" className="button-primary">
            Explore Discussions
          </Link>
        </div>
      ) : (
        <>
          <div className="post-list">
            {bookmarks.map(({ id, post }) => (
              <article key={id} className="post-card">
                <div className="post-meta">
                  <span className="hero-badge post-category-badge">
                    {post.category?.name}
                  </span>
                  <span>
                    By <strong>{post.author?.displayName}</strong>
                  </span>
                  <span>{formatPostDate(post.createdAt)}</span>
                </div>
                <h2 className="post-card-title">
                  <Link to={`/forum/posts/${post.id}`}>{post.title}</Link>
                </h2>
                <p className="post-excerpt">
                  {post.content.length > 180
                    ? `${post.content.slice(0, 180)}...`
                    : post.content}
                </p>
                <div className="post-engagement-row">
                  <BookmarkButton
                    postId={post.id}
                    initialBookmarked={true}
                    onRemoved={handleBookmarkRemoved}
                  />
                </div>
              </article>
            ))}
          </div>

          {pagination.totalPages > 1 && (
            <div className="pagination-bar">
              <button
                type="button"
                className="button-secondary"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span className="pagination-info">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <button
                type="button"
                className="button-secondary"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export default BookmarksPage;
