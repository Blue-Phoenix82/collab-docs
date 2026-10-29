import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { useAuthStore } from '@/store/authStore';

const BASE_URL =
  import.meta.env.VITE_API_URL ??
  (import.meta.env.DEV ? 'http://localhost:5000' : '');

/**
 * Read a non-HttpOnly cookie. The CSRF token is intentionally readable so it
 * can be echoed in the request header (double-submit pattern).
 */
function readCookie(name: string): string | undefined {
  const prefix = `${name}=`;
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith(prefix));
  return match ? decodeURIComponent(match.slice(prefix.length)) : undefined;
}

export function getCsrfToken(): string | undefined {
  return readCookie('csrfToken');
}

function isCsrfProtectedAuthEndpoint(url: string | undefined): boolean {
  return /\/api\/auth\/(refresh|logout)(?:\?|$)/.test(url ?? '');
}

export const api = axios.create({
  baseURL: BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true, // Send cookies (refresh token)
});

// ─── Request interceptor: attach access token ─────────────────────────────────
api.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = useAuthStore.getState().accessToken;
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    if (isCsrfProtectedAuthEndpoint(config.url)) {
      const csrfToken = getCsrfToken();
      if (csrfToken) {
        config.headers['X-CSRF-Token'] = csrfToken;
      }
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// ─── Track refresh state to avoid infinite loops ──────────────────────────────
interface PendingRequest {
  resolve: (token: string) => void;
  reject: (reason: unknown) => void;
}

let isRefreshing = false;
let pendingRequests: PendingRequest[] = [];

function onTokenRefreshed(token: string) {
  const pending = pendingRequests;
  pendingRequests = [];
  pending.forEach(({ resolve }) => resolve(token));
}

function onRefreshFailed(error: unknown) {
  const pending = pendingRequests;
  pendingRequests = [];
  pending.forEach(({ reject }) => reject(error));
}

function isAuthEndpoint(url: string | undefined): boolean {
  return /\/api\/auth\/(login|register|refresh|logout)(?:\?|$)/.test(url ?? '');
}

// ─── Response interceptor: handle 401 with token refresh ─────────────────────
api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as
      | (InternalAxiosRequestConfig & { _retry?: boolean })
      | undefined;

    if (!originalRequest) return Promise.reject(error);

    // Never try to refresh a failed login/register/refresh/logout call.
    if (
      error.response?.status !== 401 ||
      originalRequest._retry ||
      isAuthEndpoint(originalRequest.url)
    ) {
      return Promise.reject(error);
    }

    if (isRefreshing) {
      // Queue request until refresh finishes, or reject it if refresh fails.
      return new Promise((resolve, reject) => {
        pendingRequests.push({
          resolve: (token) => {
            if (originalRequest.headers) {
              originalRequest.headers.Authorization = `Bearer ${token}`;
            }
            resolve(api(originalRequest));
          },
          reject,
        });
      });
    }

    originalRequest._retry = true;
    isRefreshing = true;

    try {
      const csrfToken = getCsrfToken();
      const { data } = await axios.post(
        `${BASE_URL}/api/auth/refresh`,
        {},
        {
          withCredentials: true,
          headers: {
            ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
          },
        }
      );

      const newToken: string | undefined =
        data.data?.accessToken || data.accessToken;
      const user = useAuthStore.getState().user;

      if (!newToken || !user) {
        throw new Error('Token refresh did not return a usable session.');
      }

      useAuthStore.getState().setAuth(user, newToken);
      onTokenRefreshed(newToken);

      if (originalRequest.headers) {
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
      }
      return api(originalRequest);
    } catch (refreshError) {
      // Refresh failed — clear auth, release queued requests, and redirect.
      useAuthStore.getState().clearAuth();
      onRefreshFailed(refreshError);
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
      return Promise.reject(refreshError);
    } finally {
      isRefreshing = false;
    }
  }
);

export default api;
