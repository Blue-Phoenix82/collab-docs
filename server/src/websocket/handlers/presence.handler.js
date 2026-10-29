/**
 * src/websocket/handlers/presence.handler.js
 * Handles real-time cursor and awareness updates between collaborators.
 *
 * Events handled:
 *   cursor-update     — User moved their cursor/selection
 *   awareness-update  — User's awareness state changed (name, color, status)
 */

/**
 * Register presence event handlers on a socket.
 * @param {import('socket.io').Socket} socket
 * @param {import('socket.io').Server} _io
 */
export function registerPresenceHandlers(socket, _io) {
  const user = socket.data.user;

  // ── cursor-update ──────────────────────────────────────────────────────────
  socket.on('cursor-update', ({ docId, cursor }) => {
    if (!docId || !cursor) return;

    // Relay cursor position to all other clients in the same room
    socket.to(docId).emit('cursor-update', {
      userId: user.id,
      name: user.name,
      color: cursor.color,
      cursor: {
        anchor: cursor.anchor,
        head: cursor.head,
      },
    });
  });

  // ── awareness-update ───────────────────────────────────────────────────────
  socket.on('awareness-update', ({ docId, awareness }) => {
    if (!docId || !awareness) return;

    // Relay sanitized awareness state (never echo sensitive data)
    socket.to(docId).emit('awareness-update', {
      userId: user.id,
      socketId: socket.id,
      name: user.name,
      color: awareness.color,
      cursor: awareness.cursor ?? null,
      selection: awareness.selection ?? null,
      status: awareness.status ?? 'active',
    });
  });
}
