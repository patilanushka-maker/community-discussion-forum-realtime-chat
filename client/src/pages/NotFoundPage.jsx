import { Link } from 'react-router-dom';

function NotFoundPage() {
  return (
    <section className="not-found">
      <h1>404 — Page Not Found</h1>
      <p>The page you are looking for does not exist.</p>
      <Link to="/" className="button-primary">
        Back to Home
      </Link>
    </section>
  );
}

export default NotFoundPage;
