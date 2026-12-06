import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

function AccountPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <section className="auth-card account-card">
      <span className="hero-badge">{user.role}</span>
      <h1>Welcome, {user.displayName}</h1>
      <p className="auth-subtitle">
        Signed in as <strong>@{user.username}</strong> ({user.email})
      </p>

      <div className="account-actions">
        <Link to="/forum" className="button-primary">
          Browse Forum
        </Link>
        <Link to="/chat" className="button-secondary">
          Open Chat
        </Link>
        <Link to="/bookmarks" className="button-secondary">
          Saved Posts
        </Link>
        <button
          type="button"
          className="button-secondary"
          onClick={handleLogout}
        >
          Log Out
        </button>
      </div>
    </section>
  );
}

export default AccountPage;
