import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

function navLinkClass({ isActive }) {
  return `nav-link${isActive ? ' is-active' : ''}`;
}

function MainLayout() {
  const { isAuthenticated, user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="site-header">
        <div className="container header-inner">
          <Link to="/" className="brand">
            Community Forum
          </Link>
          <nav className="nav-links" aria-label="Primary navigation">
            <NavLink to="/" end className={navLinkClass}>
              Home
            </NavLink>
            <NavLink to="/forum" className={navLinkClass}>
              Forum
            </NavLink>
            {isAuthenticated ? (
              <>
                <NavLink to="/chat" className={navLinkClass}>
                  Chat
                </NavLink>
                <NavLink to="/bookmarks" className={navLinkClass}>
                  Saved
                </NavLink>
                <NavLink to="/account" className={navLinkClass}>
                  {user.displayName}
                </NavLink>
                <button
                  type="button"
                  className="nav-button"
                  onClick={handleLogout}
                >
                  Log Out
                </button>
              </>
            ) : (
              <>
                <NavLink to="/login" className={navLinkClass}>
                  Sign In
                </NavLink>
                <NavLink to="/register" className="nav-cta">
                  Register
                </NavLink>
              </>
            )}
          </nav>
        </div>
      </header>

      <main id="main-content" className="main-content" tabIndex="-1">
        <div className="container">
          <Outlet />
        </div>
      </main>

      <footer className="site-footer">
        <div className="container">
          Community Discussion Forum with Real-Time Chat
        </div>
      </footer>
    </div>
  );
}

export default MainLayout;
