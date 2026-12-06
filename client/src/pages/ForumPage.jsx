import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import BookmarkButton from '../features/forum/BookmarkButton';
import VoteControls from '../features/forum/VoteControls';
import { formatPostDate } from '../features/forum/forumUtils';
import { useAuth } from '../hooks/useAuth';
import { fetchCategories, fetchPosts } from '../services/forumService';

function ForumPage() {
  const { isAuthenticated } = useAuth();

  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [posts, setPosts] = useState([]);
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

    async function loadCategories() {
      try {
        const list = await fetchCategories();
        if (isMounted) {
          setCategories(list);
        }
      } catch {
        // Category loading error is surfaced if posts also fail or kept non-blocking
      }
    }

    loadCategories();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function loadPosts() {
      setIsLoading(true);
      setErrorMessage('');
      try {
        const data = await fetchPosts({
          page,
          limit: 10,
          category: selectedCategory,
        });
        if (isMounted) {
          setPosts(data.posts);
          setPagination(data.pagination);
        }
      } catch (error) {
        if (isMounted) {
          setErrorMessage(error.message || 'Failed to load forum posts');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadPosts();
    return () => {
      isMounted = false;
    };
  }, [page, selectedCategory]);

  function handleCategorySelect(slug) {
    setSelectedCategory(slug);
    setPage(1);
  }

  return (
    <section className="forum-section">
      <div className="forum-header">
        <div>
          <h1>Community Forum</h1>
          <p className="auth-subtitle">
            Explore discussions by category or start a new conversation.
          </p>
        </div>
        {isAuthenticated ? (
          <Link to="/forum/new" className="button-primary forum-cta">
            New Post
          </Link>
        ) : (
          <Link to="/login" className="button-secondary forum-cta">
            Sign in to Post
          </Link>
        )}
      </div>

      <div className="category-filter" role="group" aria-label="Filter by category">
        <button
          type="button"
          className={`filter-pill${selectedCategory === '' ? ' is-active' : ''}`}
          onClick={() => handleCategorySelect('')}
        >
          All Categories
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            className={`filter-pill${selectedCategory === cat.slug ? ' is-active' : ''}`}
            onClick={() => handleCategorySelect(cat.slug)}
          >
            {cat.name} ({cat.postCount})
          </button>
        ))}
      </div>

      {errorMessage && (
        <div className="form-alert" role="alert">
          {errorMessage}
        </div>
      )}

      {isLoading ? (
        <div className="state-card" aria-busy="true">
          <p>Loading posts...</p>
        </div>
      ) : posts.length === 0 ? (
        <div className="state-card">
          <p>No published posts found in this category yet.</p>
        </div>
      ) : (
        <>
          <div className="post-list">
            {posts.map((post) => (
              <article key={post.id} className="post-card">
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
                  <VoteControls postId={post.id} />
                  <BookmarkButton postId={post.id} />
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

export default ForumPage;
