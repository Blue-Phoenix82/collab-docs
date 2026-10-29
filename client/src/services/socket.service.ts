import { io, Socket } from 'socket.io-client';
import { useAuthStore } from '@/store/authStore';
import { authService } from './auth.service';

const configuredSocketUrl =
  import.meta.env.VITE_WS_URL || import.meta.env.VITE_API_URL;

const SOCKET_URL =
  configuredSocketUrl || (import.meta.env.DEV ? 'http://localhost:5000' : undefined);

let socket: Socket | null = null;
let authRefreshAttempted = false;

/**
 * Resolve the newest access token at each connection attempt. This means a
 * REST token refresh is picked up automatically when Socket.IO reconnects,
 * without tearing down the collaboration listeners.
 */
function socketAuth(token: string) {
  return (callback: (data: object) => void) => {
    callback({ token: useAuthStore.getState().accessToken ?? token });
  };
}

/**
 * Get the current socket instance (null if not connected).
 */
export function getSocket(): Socket | null {
  return socket;
}

/**
 * Connect to the Socket.IO server with an auth token.
 * If a socket already exists, update its auth and reuse it so collaboration
 * listeners and an in-flight Y.Doc are not destroyed by a token refresh.
 */
export function connectSocket(token: string): Socket {
  if (socket) {
    socket.auth = socketAuth(token);
    if (!socket.connected) socket.connect();
    return socket;
  }

  socket = io(SOCKET_URL, {
    auth: socketAuth(token),
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    timeout: 20000,
  });

  socket.on('connect', () => {
    authRefreshAttempted = false;
    console.debug('[Socket] Connected:', socket?.id);
  });

  socket.on('disconnect', (reason) => {
    console.debug('[Socket] Disconnected:', reason);
  });

  socket.on('connect_error', (err) => {
    console.warn('[Socket] Connection error:', err.message);

    // An idle tab can outlive its access token. Refresh once, then reconnect
    // with the token now stored by the auth layer.
    if (
      authRefreshAttempted ||
      !/expired/i.test(err.message) ||
      !useAuthStore.getState().user
    ) {
      return;
    }

    authRefreshAttempted = true;
    void authService
      .refreshToken()
      .then(({ accessToken }) => {
        const user = useAuthStore.getState().user;
        if (!user) return;
        useAuthStore.getState().setAuth(user, accessToken);
        socket?.connect();
      })
      .catch(() => {
        // The API interceptor handles clearing auth when refresh fails.
      });
  });

  return socket;
}

/**
 * Disconnect and clean up the socket.
 */
export function disconnectSocket(): void {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
  authRefreshAttempted = false;
}
