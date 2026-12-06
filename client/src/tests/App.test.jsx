import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../App';

describe('App', () => {
  it('renders the landing page heading and highlights', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <App initialUser={null} />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', {
        name: /community discussion forum with real-time chat/i,
      })
    ).toBeInTheDocument();

    expect(
      screen.getByRole('heading', { level: 2, name: /structured discussions/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: /real-time chat/i })
    ).toBeInTheDocument();
  });

  it('renders the 404 page for unknown routes', () => {
    render(
      <MemoryRouter initialEntries={['/unknown-route']}>
        <App initialUser={null} />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: /404 — page not found/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to home/i })).toHaveAttribute(
      'href',
      '/'
    );
  });
});
