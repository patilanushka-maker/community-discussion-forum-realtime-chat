import { createContext, useCallback, useEffect, useState } from 'react';
import {
  getCurrentUserRequest,
  loginRequest,
  logoutRequest,
  registerRequest,
} from '../../services/authService';

export const AuthContext = createContext(null);

export function AuthProvider({ children, initialUser = undefined }) {
  const hasInitialUser = initialUser !== undefined;
  const [user, setUser] = useState(hasInitialUser ? initialUser : null);
  const [isLoading, setIsLoading] = useState(!hasInitialUser);

  useEffect(() => {
    if (hasInitialUser) {
      return undefined;
    }

    let isMounted = true;

    async function loadSession() {
      try {
        const currentUser = await getCurrentUserRequest();
        if (isMounted) {
          setUser(currentUser);
        }
      } catch {
        if (isMounted) {
          setUser(null);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadSession();
    return () => {
      isMounted = false;
    };
  }, [hasInitialUser]);

  const register = useCallback(async (credentials) => {
    const newUser = await registerRequest(credentials);
    setUser(newUser);
    return newUser;
  }, []);

  const login = useCallback(async (credentials) => {
    const authenticatedUser = await loginRequest(credentials);
    setUser(authenticatedUser);
    return authenticatedUser;
  }, []);

  const logout = useCallback(async () => {
    await logoutRequest();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        isLoading,
        register,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
