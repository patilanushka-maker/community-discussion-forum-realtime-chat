import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../App';
import * as authService from '../services/authService';

vi.mock('../services/authService', () => ({
  registerRequest: vi.fn(),
  loginRequest: vi.fn(),
  getCurrentUserRequest: vi.fn(),
  logoutRequest: vi.fn(),
}));

const sampleUser = {
  id: 10,
  username: 'liam_dev',
  email: 'liam.dev@example.com',
  displayName: 'Liam Chen',
  role: 'MEMBER',
  status: 'ACTIVE',
};

describe('Frontend Authentication', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('submits the registration form and redirects to the protected account page', async () => {
    authService.registerRequest.mockResolvedValueOnce(sampleUser);

    render(
      <MemoryRouter initialEntries={['/register']}>
        <App initialUser={null} />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/username/i), {
      target: { value: 'liam_dev' },
    });
    fireEvent.change(screen.getByLabelText(/display name/i), {
      target: { value: 'Liam Chen' },
    });
    fireEvent.change(screen.getByLabelText(/^email$/i), {
      target: { value: 'liam.dev@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'Password123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^register$/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /welcome, liam chen/i })
      ).toBeInTheDocument();
    });

    expect(authService.registerRequest).toHaveBeenCalledWith({
      username: 'liam_dev',
      displayName: 'Liam Chen',
      email: 'liam.dev@example.com',
      password: 'Password123',
    });
  });

  it('submits the login form, updates auth state, and shows user in navigation', async () => {
    authService.loginRequest.mockResolvedValueOnce(sampleUser);

    render(
      <MemoryRouter initialEntries={['/login']}>
        <App initialUser={null} />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/^email$/i), {
      target: { value: 'liam.dev@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'Password123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /welcome, liam chen/i })
      ).toBeInTheDocument();
    });

    expect(screen.getByRole('link', { name: 'Liam Chen' })).toBeInTheDocument();
  });

  it('redirects unauthenticated users away from protected routes to /login', () => {
    render(
      <MemoryRouter initialEntries={['/account']}>
        <App initialUser={null} />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: /sign in/i })
    ).toBeInTheDocument();
  });

  it('allows authenticated users to access protected routes and log out', async () => {
    authService.logoutRequest.mockResolvedValueOnce(undefined);

    render(
      <MemoryRouter initialEntries={['/account']}>
        <App initialUser={sampleUser} />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: /welcome, liam chen/i })
    ).toBeInTheDocument();

    const logoutButtons = screen.getAllByRole('button', { name: /log out/i });
    fireEvent.click(logoutButtons[0]);

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /sign in/i })
      ).toBeInTheDocument();
    });

    expect(authService.logoutRequest).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('link', { name: 'Liam Chen' })).toBeNull();
    expect(
      screen.getAllByRole('link', { name: /register/i }).length
    ).toBeGreaterThanOrEqual(1);
  });
});
