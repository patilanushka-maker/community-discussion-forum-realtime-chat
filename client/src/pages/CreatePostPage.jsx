import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createPostRequest, fetchCategories } from '../services/forumService';

function CreatePostPage() {
  const navigate = useNavigate();

  const [categories, setCategories] = useState([]);
  const [formData, setFormData] = useState({
    title: '',
    categoryId: '',
    content: '',
  });
  const [errorMessage, setErrorMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [isLoadingCategories, setIsLoadingCategories] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function loadCategories() {
      try {
        const list = await fetchCategories();
        if (isMounted) {
          setCategories(list);
          if (list.length > 0) {
            setFormData((prev) => ({
              ...prev,
              categoryId: prev.categoryId || String(list[0].id),
            }));
          }
        }
      } catch (error) {
        if (isMounted) {
          setErrorMessage(error.message || 'Failed to load categories');
        }
      } finally {
        if (isMounted) {
          setIsLoadingCategories(false);
        }
      }
    }

    loadCategories();
    return () => {
      isMounted = false;
    };
  }, []);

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
      const created = await createPostRequest(formData);
      navigate(`/forum/posts/${created.id}`, { replace: true });
    } catch (error) {
      setErrorMessage(error.message || 'Failed to create post');
      setFieldErrors(error.errors || {});
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="forum-form-card">
      <Link to="/forum" className="back-link">
        &larr; Back to Forum
      </Link>
      <h1>Create a New Post</h1>
      <p className="auth-subtitle">
        Share a question, idea, or project update with the community.
      </p>

      {errorMessage && (
        <div className="form-alert" role="alert">
          {errorMessage}
        </div>
      )}

      {isLoadingCategories ? (
        <p>Loading categories...</p>
      ) : (
        <form onSubmit={handleSubmit} className="auth-form" noValidate>
          <div className="form-field">
            <label htmlFor="post-title">Title</label>
            <input
              id="post-title"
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
            <label htmlFor="post-category">Category</label>
            <select
              id="post-category"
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
            <label htmlFor="post-content">Content</label>
            <textarea
              id="post-content"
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
            {isSubmitting ? 'Publishing...' : 'Publish Post'}
          </button>
        </form>
      )}
    </section>
  );
}

export default CreatePostPage;
