import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import BookmarkButton from '../features/forum/BookmarkButton';
import CommentsSection from '../features/forum/CommentsSection';
import VoteControls from '../features/forum/VoteControls';
import { canModifyPost, formatPostDate } from '../features/forum/forumUtils';
import { useAuth } from '../hooks/useAuth';
import { deletePostRequest, fetchPostById } from '../services/forumService';

function PostDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [post, setPost] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function loadPost() {
      setIsLoading(true);
      setErrorMessage('');
      try {
        const data = await fetchPostById(id);
        if (isMounted) {
          setPost(data);
        }
      } catch (error) {
        if (isMounted) {
          setErrorMessage(error.message || 'Failed to load post');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadPost();
    return () => {
      isMounted = false;
    };
  }, [id]);

  async function handleConfirmDelete() {
    setIsDeleting(true);
    setErrorMessage('');
    try {
      await deletePostRequest(post.id);
      navigate('/forum', { replace: true });
    } catch (error) {
      setErrorMessage(error.message || 'Failed to delete post');
      setIsDeleting(false);
    }
  }

  if (isLoading) {
    return (
      <section className="state-card" aria-busy="true">
        <p>Loading post...</p>
      </section>
    );
  }

  if (errorMessage && !post) {
    return (
      <section className="state-card">
        <div className="form-alert" role="alert">
          {errorMessage}
        </div>
        <Link to="/forum" className="button-secondary">
          Back to Forum
        </Link>
      </section>
    );
  }

  if (!post) {
    return (
      <section className="state-card">
        <p>Post not found.</p>
        <Link to="/forum" className="button-secondary">
          Back to Forum
        </Link>
      </section>
    );
  }

  const allowedToModify = canModifyPost(user, post);

  return (
    <>
      <article className="post-detail-card">
        <Link to="/forum" className="back-link">
          &larr; Back to Forum
        </Link>

        <div className="post-meta">
          <span className="hero-badge post-category-badge">
            {post.category?.name}
          </span>
          <span>
            By <strong>{post.author?.displayName}</strong> (@{post.author?.username})
          </span>
          <span>{formatPostDate(post.createdAt)}</span>
        </div>

        <h1>{post.title}</h1>

        {errorMessage && (
          <div className="form-alert" role="alert">
            {errorMessage}
          </div>
        )}

        <div className="post-content">{post.content}</div>

        <div className="post-engagement-row">
          <VoteControls postId={post.id} />
          <BookmarkButton postId={post.id} />
        </div>

        {allowedToModify && (
          <div className="post-actions">
            <Link
              to={`/forum/posts/${post.id}/edit`}
              className="button-secondary"
            >
              Edit Post
            </Link>
            {!showDeleteConfirm ? (
              <button
                type="button"
                className="button-danger"
                onClick={() => setShowDeleteConfirm(true)}
              >
                Delete Post
              </button>
            ) : (
              <div className="delete-confirm" role="alertdialog" aria-label="Confirm post deletion">
                <span>Delete this post permanently?</span>
                <button
                  type="button"
                  className="button-danger"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                >
                  {isDeleting ? 'Deleting...' : 'Confirm Delete'}
                </button>
                <button
                  type="button"
                  className="button-secondary"
                  disabled={isDeleting}
                  onClick={() => setShowDeleteConfirm(false)}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        )}
      </article>

      <CommentsSection postId={post.id} />
    </>
  );
}

export default PostDetailPage;
