import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { canModifyPost } from '../features/forum/forumUtils';
import { useAuth } from '../hooks/useAuth';
import {
  fetchCategories,
  fetchPostById,
  updatePostRequest,
} from '../services/forumService';

function EditPostPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [post, setPost] = useState(null);
  const [categories, setCategories] = useState([]);
  const [formData, setFormData] = useState({
    title: '',
    categoryId: '',
    content: '',
  });
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function loadData() {
      setIsLoading(true);
      setErrorMessage('');
      try {
        const [postData, categoryList] = await Promise.all([
          fetchPostById(id),
          fetchCategories(),
        ]);
        if (isMounted) {
          setPost(postData);
          setCategories(categoryList);
          setFormData({
            title: postData.title,
            categoryId: String(postData.categoryId),
            content: postData.content,
          });
        }
      } catch (error) {
        if (isMounted) {
          setErrorMessage(error.message || 'Failed to load post for editing');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadData();
    return () => {
      isMounted = false;
    };
  }, [id]);

  function handleChange(event) {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMessage('');
    setFieldErrors({});
    setIsSubmitting(true);

    try {
      await updatePostRequest(post.id, formData);
      navigate(`/forum/posts/${post.id}`, { replace: true });
    } catch (error) {
      setErrorMessage(error.message || 'Failed to update post');
      setFieldErrors(error.errors || {});
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isLoading) {
    return (
      <section className="state-card" aria-busy="true">
        <p>Loading post...</p>
      </section>
    );
  }

  if (!post) {
    return (
      <section className="state-card">
        <div className="form-alert" role="alert">
          {errorMessage || 'Post not found'}
        </div>
        <Link to="/forum" className="button-secondary">
          Back to Forum
        </Link>
      </section>
    );
  }

  if (!canModifyPost(user, post)) {
    return (
      <section className="state-card">
        <div className="form-alert" role="alert">
          You are not authorized to edit this post.
        </div>
        <Link to={`/forum/posts/${post.id}`} className="button-secondary">
          Back to Post
        </Link>
      </section>
    );
  }

  return (
    <section className="forum-form-card">
      <Link to={`/forum/posts/${post.id}`} className="back-link">
        &larr; Back to Post
      </Link>
      <h1>Edit Post</h1>

      {errorMessage && (
        <div className="form-alert" role="alert">
          {errorMessage}
        </div>
      )}

      <form onSubmit={handleSubmit} className="auth-form" noValidate>
        <div className="form-field">
          <label htmlFor="edit-post-title">Title</label>
          <input
            id="edit-post-title"
            name="title"
            type="text"
            value={formData.title}
            onChange={handleChange}
            required
          />
          {fieldErrors.title && (
            <span className="field-error">{fieldErrors.title}</span>
          )}
        </div>

        <div className="form-field">
          <label htmlFor="edit-post-category">Category</label>
          <select
            id="edit-post-category"
            name="categoryId"
            value={formData.categoryId}
            onChange={handleChange}
            required
          >
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
          {fieldErrors.categoryId && (
            <span className="field-error">{fieldErrors.categoryId}</span>
          )}
        </div>

        <div className="form-field">
          <label htmlFor="edit-post-content">Content</label>
          <textarea
            id="edit-post-content"
            name="content"
            rows="8"
            value={formData.content}
            onChange={handleChange}
            required
          />
          {fieldErrors.content && (
            <span className="field-error">{fieldErrors.content}</span>
          )}
        </div>

        <button
          type="submit"
          className="button-primary"
          disabled={isSubmitting}
        >
          {isSubmitting ? 'Saving...' : 'Save Changes'}
        </button>
      </form>
    </section>
  );
}

export default EditPostPage;
