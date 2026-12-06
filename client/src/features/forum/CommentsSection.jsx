import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import {
  createCommentRequest,
  createReplyRequest,
  deleteCommentRequest,
  fetchComments,
  updateCommentRequest,
} from '../../services/commentService';
import { canModifyPost, formatPostDate } from './forumUtils';

function CommentsSection({ postId }) {
  const { user, isAuthenticated } = useAuth();

  const [comments, setComments] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const [newComment, setNewComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [replyingToId, setReplyingToId] = useState(null);
  const [replyContent, setReplyContent] = useState('');
  const [isSubmittingReply, setIsSubmittingReply] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editContent, setEditContent] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function loadComments() {
      setIsLoading(true);
      setErrorMessage('');
      try {
        const list = await fetchComments(postId);
        if (isMounted) {
          setComments(list);
        }
      } catch (error) {
        if (isMounted) {
          setErrorMessage(error.message || 'Failed to load comments');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadComments();
    return () => {
      isMounted = false;
    };
  }, [postId]);

  async function handleCreateComment(event) {
    event.preventDefault();
    if (!newComment.trim()) {
      setErrorMessage('Comment content is required');
      return;
    }

    setErrorMessage('');
    setIsSubmitting(true);
    try {
      const created = await createCommentRequest(postId, {
        content: newComment,
      });
      setComments((prev) => [...prev, { ...created, replies: created.replies || [] }]);
      setNewComment('');
    } catch (error) {
      setErrorMessage(error.message || 'Failed to post comment');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCreateReply(event, parentId) {
    event.preventDefault();
    if (!replyContent.trim()) {
      setErrorMessage('Reply content is required');
      return;
    }

    setErrorMessage('');
    setIsSubmittingReply(true);
    try {
      const reply = await createReplyRequest(postId, parentId, {
        content: replyContent,
      });
      setComments((prev) =>
        prev.map((c) =>
          c.id === parentId
            ? { ...c, replies: [...(c.replies || []), reply] }
            : c
        )
      );
      setReplyContent('');
      setReplyingToId(null);
    } catch (error) {
      setErrorMessage(error.message || 'Failed to post reply');
    } finally {
      setIsSubmittingReply(false);
    }
  }

  function startEdit(comment) {
    setEditingId(comment.id);
    setEditContent(comment.content);
    setConfirmDeleteId(null);
    setReplyingToId(null);
    setErrorMessage('');
  }

  async function handleSaveEdit(event, commentId) {
    event.preventDefault();
    if (!editContent.trim()) {
      setErrorMessage('Comment content is required');
      return;
    }

    setErrorMessage('');
    setIsSavingEdit(true);
    try {
      const updated = await updateCommentRequest(commentId, {
        content: editContent,
      });
      setComments((prev) =>
        prev.map((c) => {
          if (c.id === commentId) {
            return { ...c, content: updated.content, updatedAt: updated.updatedAt };
          }
          if (Array.isArray(c.replies)) {
            return {
              ...c,
              replies: c.replies.map((r) =>
                r.id === commentId
                  ? { ...r, content: updated.content, updatedAt: updated.updatedAt }
                  : r
              ),
            };
          }
          return c;
        })
      );
      setEditingId(null);
      setEditContent('');
    } catch (error) {
      setErrorMessage(error.message || 'Failed to update comment');
    } finally {
      setIsSavingEdit(false);
    }
  }

  async function handleConfirmDelete(commentId) {
    setErrorMessage('');
    setIsDeleting(true);
    try {
      const result = await deleteCommentRequest(commentId);
      setComments((prev) =>
        prev
          .map((c) => {
            if (c.id === commentId) {
              if (result?.softDeleted && result.comment) {
                return { ...result.comment, replies: c.replies || [] };
              }
              return null;
            }
            if (Array.isArray(c.replies)) {
              const nextReplies = c.replies.filter((r) => r.id !== commentId);
              if (c.isDeleted && nextReplies.length === 0) {
                return null;
              }
              return { ...c, replies: nextReplies };
            }
            return c;
          })
          .filter(Boolean)
      );
      setConfirmDeleteId(null);
    } catch (error) {
      setErrorMessage(error.message || 'Failed to delete comment');
    } finally {
      setIsDeleting(false);
    }
  }

  function renderCommentItem(comment, isReply = false) {
    const canModify = !comment.isDeleted && canModifyPost(user, comment);
    const isEditing = editingId === comment.id;
    const isConfirmingDelete = confirmDeleteId === comment.id;

    return (
      <div
        key={comment.id}
        className={`comment-item${isReply ? ' comment-reply' : ''}${
          comment.isDeleted ? ' is-deleted' : ''
        }`}
      >
        <div className="post-meta">
          {comment.isDeleted ? (
            <span>Removed comment</span>
          ) : (
            <span>
              <strong>{comment.author?.displayName}</strong> (@
              {comment.author?.username})
            </span>
          )}
          <span>{formatPostDate(comment.createdAt)}</span>
        </div>

        {isEditing ? (
          <form
            onSubmit={(e) => handleSaveEdit(e, comment.id)}
            className="comment-inline-form"
          >
            <textarea
              aria-label="Edit comment"
              rows="3"
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
            />
            <div className="comment-action-row">
              <button
                type="submit"
                className="button-primary comment-btn"
                disabled={isSavingEdit}
              >
                {isSavingEdit ? 'Saving...' : 'Save'}
              </button>
              <button
                type="button"
                className="button-secondary comment-btn"
                onClick={() => setEditingId(null)}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <p className="comment-body">{comment.content}</p>
        )}

        {!isEditing && !comment.isDeleted && (
          <div className="comment-action-row">
            {!isReply && isAuthenticated && (
              <button
                type="button"
                className="text-action-btn"
                onClick={() => {
                  setReplyingToId(replyingToId === comment.id ? null : comment.id);
                  setReplyContent('');
                  setConfirmDeleteId(null);
                }}
              >
                Reply
              </button>
            )}
            {canModify && (
              <>
                <button
                  type="button"
                  className="text-action-btn"
                  onClick={() => startEdit(comment)}
                >
                  Edit
                </button>
                {!isConfirmingDelete ? (
                  <button
                    type="button"
                    className="text-action-btn danger"
                    onClick={() => setConfirmDeleteId(comment.id)}
                  >
                    Delete
                  </button>
                ) : (
                  <span className="delete-confirm-inline">
                    <span>Delete this comment?</span>
                    <button
                      type="button"
                      className="text-action-btn danger"
                      disabled={isDeleting}
                      onClick={() => handleConfirmDelete(comment.id)}
                    >
                      {isDeleting ? 'Deleting...' : 'Confirm Delete'}
                    </button>
                    <button
                      type="button"
                      className="text-action-btn"
                      disabled={isDeleting}
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      Cancel
                    </button>
                  </span>
                )}
              </>
            )}
          </div>
        )}

        {!isReply && replyingToId === comment.id && (
          <form
            onSubmit={(e) => handleCreateReply(e, comment.id)}
            className="comment-inline-form reply-form"
          >
            <label htmlFor={`reply-${comment.id}`} className="sr-only">
              Write a reply
            </label>
            <textarea
              id={`reply-${comment.id}`}
              rows="2"
              placeholder="Write a reply..."
              value={replyContent}
              onChange={(e) => setReplyContent(e.target.value)}
            />
            <div className="comment-action-row">
              <button
                type="submit"
                className="button-primary comment-btn"
                disabled={isSubmittingReply}
              >
                {isSubmittingReply ? 'Replying...' : 'Post Reply'}
              </button>
              <button
                type="button"
                className="button-secondary comment-btn"
                onClick={() => setReplyingToId(null)}
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {!isReply && Array.isArray(comment.replies) && comment.replies.length > 0 && (
          <div className="comment-replies">
            {comment.replies.map((reply) => renderCommentItem(reply, true))}
          </div>
        )}
      </div>
    );
  }

  return (
    <section className="comments-section" aria-label="Comments">
      <h2>Comments</h2>

      {errorMessage && (
        <div className="form-alert" role="alert">
          {errorMessage}
        </div>
      )}

      {isAuthenticated ? (
        <form onSubmit={handleCreateComment} className="comment-form">
          <div className="form-field">
            <label htmlFor="new-comment">Add a comment</label>
            <textarea
              id="new-comment"
              rows="3"
              placeholder="Share your thoughts..."
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
            />
          </div>
          <button
            type="submit"
            className="button-primary comment-btn"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Posting...' : 'Post Comment'}
          </button>
        </form>
      ) : (
        <div className="comment-login-prompt">
          <p>
            <Link to="/login">Sign in</Link> to post comments or replies.
          </p>
        </div>
      )}

      {isLoading ? (
        <p aria-busy="true">Loading comments...</p>
      ) : comments.length === 0 ? (
        <p className="auth-subtitle">
          No comments yet. Be the first to share your thoughts.
        </p>
      ) : (
        <div className="comment-list">
          {comments.map((comment) => renderCommentItem(comment, false))}
        </div>
      )}
    </section>
  );
}

export default CommentsSection;
