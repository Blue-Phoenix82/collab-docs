import api from './api';
import { ApiResponse, User } from '@/types';

export const authService = {
  /**
   * Register a new user account.
   */
  async register(
    name: string,
    email: string,
    password: string
  ): Promise<{ user: User; accessToken: string }> {
    const { data } = await api.post<
      ApiResponse<{ user: User; accessToken: string }>
    >('/api/auth/register', { name, email, password });
    return data.data;
  },

  /**
   * Login with email and password.
   */
  async login(
    email: string,
    password: string
  ): Promise<{ user: User; accessToken: string }> {
    const { data } = await api.post<
      ApiResponse<{ user: User; accessToken: string }>
    >('/api/auth/login', { email, password });
    return data.data;
  },

  /**
   * Logout — invalidates refresh token on the server.
   */
  async logout(): Promise<void> {
    await api.post('/api/auth/logout');
  },

  /**
   * Get the currently authenticated user.
   */
  async getMe(): Promise<User> {
    const { data } = await api.get<ApiResponse<User>>('/api/auth/me');
    return data.data;
  },

  /**
   * Refresh the access token using the HTTP-only cookie refresh token.
   */
  async refreshToken(): Promise<{ accessToken: string }> {
    const { data } = await api.post<ApiResponse<{ accessToken: string }>>(
      '/api/auth/refresh'
    );
    return data.data;
  },
};
