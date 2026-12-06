import { Link } from 'react-router-dom';

const highlights = [
  {
    title: 'Structured Discussions',
    description:
      'Organize conversations across categories and tags with threaded comments, votes, and bookmarks.',
  },
  {
    title: 'Real-Time Chat',
    description:
      'Connect instantly with community members through live chat rooms powered by WebSockets.',
  },
  {
    title: 'Safe Community Space',
    description:
      'Built with clear moderation workflows, notifications, and modular full-stack architecture.',
  },
];

function HomePage() {
  return (
    <>
      <section className="hero">
        <span className="hero-badge">Foundation Ready</span>
        <h1>Community Discussion Forum with Real-Time Chat</h1>
        <p>
          A clean, modular platform for focused community discussions and live
          conversations. Browse topics by category or sign in to start a new
          discussion.
        </p>
        <Link to="/forum" className="button-primary">
          Browse Forum
        </Link>
      </section>

      <section className="feature-grid" aria-label="Planned platform highlights">
        {highlights.map((item) => (
          <article key={item.title} className="feature-card">
            <h2>{item.title}</h2>
            <p>{item.description}</p>
          </article>
        ))}
      </section>
    </>
  );
}

export default HomePage;
