import React, {
  createContext,
  useCallback,
  useEffect,
  useMemo,
} from 'react';
import toast from 'react-hot-toast';
import { useAuthStore } from '@/store/authStore';
import { authService } from '@/services/auth.service';
import { useDocumentStore } from '@/store/documentStore';
import { User } from '@/types';

// ─── Context shape ─────────────────────────────────────────────────────────────

interface AuthContextValue {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | undefined>(
  undefined
);

// ─── Provider ──────────────────────────────────────────────────────────────────

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isLoading, setAuth, clearAuth, setLoading } =
    useAuthStore();
  const { clearDocuments } = useDocumentStore();

  // ── Initialize auth on app mount ───────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;

    async function initAuth() {
      try {
        // Try to refresh token (uses HTTP-only cookie) to restore session
        const { accessToken } = await authService.refreshToken();
        const me = await authService.getMe();
        if (!cancelled) {
          setAuth(me, accessToken);
        }
      } catch {
        // No valid session
        if (!cancelled) {
          clearAuth();
        }
      }
    }

    initAuth();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Login ──────────────────────────────────────────────────────────────────
  const login = useCallback(
    async (email: string, password: string) => {
      const { user: loggedInUser, accessToken } = await authService.login(
        email,
        password
      );
      setAuth(loggedInUser, accessToken);
      toast.success(`Welcome back, ${loggedInUser.name}!`);
    },
    [setAuth]
  );

  // ── Register ───────────────────────────────────────────────────────────────
  const register = useCallback(
    async (name: string, email: string, password: string) => {
      const { user: newUser, accessToken } = await authService.register(
        name,
        email,
        password
      );
      setAuth(newUser, accessToken);
      toast.success(`Account created! Welcome, ${newUser.name}!`);
    },
    [setAuth]
  );

  // ── Logout ─────────────────────────────────────────────────────────────────
  const logout = useCallback(async () => {
    try {
      setLoading(true);
      await authService.logout();
    } catch {
      // Ignore logout errors — clear state regardless
    } finally {
      clearAuth();
      clearDocuments();
      toast.success('You have been signed out.');
    }
  }, [clearAuth, clearDocuments, setLoading]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated,
      isLoading,
      login,
      register,
      logout,
    }),
    [user, isAuthenticated, isLoading, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
