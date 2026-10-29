/**
 * src/websocket/handlers/presence.handler.js
 * Handles real-time cursor and awareness updates between collaborators.
 *
 * Events handled:
 *   cursor-update     — User moved their cursor/selection
 *   awareness-update  — User's awareness state changed (name, color, status)
 *
 * Presence is relayed only to sockets that have joined the document through the
 * authorized collaboration handler. Payloads are bounded and rate-limited.
 */

const MAX_DOC_ID_LENGTH = 128;
const MAX_AWARENESS_BYTES = 4096;
const PRESENCE_RATE_WINDOW_MS = 5000;
export const CURSOR_RATE_MAX = 50;
export const AWARENESS_RATE_MAX = 20;
const MAX_POSITION = 10_000_000;

/**
 * @param {import('socket.io').Socket} socket
 * @param {string} docId
 * @returns {boolean}
 */
function hasJoined(socket, docId) {
  return Boolean(socket.data.documentRoles?.get(docId));
}

/**
 * @param {unknown} docId
 * @returns {docId is string}
 */
function isValidDocId(docId) {
  return (
    typeof docId === 'string' &&
    docId.length > 0 &&
    docId.length <= MAX_DOC_ID_LENGTH
  );
}

/**
 * @param {unknown} value
 * @returns {number | null}
 */
function sanitizePosition(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (value < 0 || value > MAX_POSITION) return null;
  return Math.trunc(value);
}

/**
 * @param {unknown} value
 * @returns {string | undefined}
 */
function sanitizeColor(value) {
  if (typeof value !== 'string' || value.length > 32) return undefined;
  return /^#[0-9a-f]{3,8}$/i.test(value) ? value : undefined;
}

/**
 * @param {unknown} value
 * @returns {{ anchor: number, head: number } | null}
 */
function sanitizeCursor(value) {
  if (!value || typeof value !== 'object') return null;

  const anchor = sanitizePosition(value.anchor);
  const head = sanitizePosition(value.head);
  if (anchor === null || head === null) return null;

  return { anchor, head };
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function sanitizeStatus(value) {
  return value === 'idle' || value === 'away' ? value : 'active';
}

/**
 * Bound and normalize an awareness payload.
 * @param {unknown} value
 * @returns {{
 *   color?: string,
 *   cursor: { anchor: number, head: number } | null,
 *   selection: { anchor: number, head: number } | null,
 *   status: string,
 * } | null}
 */
function sanitizeAwareness(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

  const awareness = {
    color: sanitizeColor(value.color),
    cursor: sanitizeCursor(value.cursor),
    selection: sanitizeCursor(value.selection),
    status: sanitizeStatus(value.status),
  };

  try {
    if (JSON.stringify(awareness).length > MAX_AWARENESS_BYTES) return null;
  } catch {
    return null;
  }

  return awareness;
}

/**
 * Per-socket sliding-window presence rate limit.
 * @param {import('socket.io').Socket} socket
 * @param {string} key
 * @param {number} max
 * @returns {boolean}
 */
function checkRate(socket, key, max) {
  const now = Date.now();
  let rate = socket.data[key];

  if (!rate || now - rate.windowStart >= PRESENCE_RATE_WINDOW_MS) {
    rate = { windowStart: now, count: 0, warned: false };
  }

  rate.count += 1;
  socket.data[key] = rate;

  if (rate.count <= max) return true;

  if (!rate.warned) {
    rate.warned = true;
    socket.emit('error', {
      code: 'RATE_LIMITED',
      message: 'Too many presence updates. Please slow down.',
    });
  }

  return false;
}

/**
 * Register presence event handlers on a socket.
 * @param {import('socket.io').Socket} socket
 * @param {import('socket.io').Server} _io
 */
export function registerPresenceHandlers(socket, _io) {
  const user = socket.data.user;

  // ── cursor-update ──────────────────────────────────────────────────────────
  socket.on('cursor-update', (payload) => {
    const { docId, cursor } = payload && typeof payload === 'object' ? payload : {};

    if (!isValidDocId(docId) || !hasJoined(socket, docId)) return;
    if (!checkRate(socket, 'cursorUpdateRate', CURSOR_RATE_MAX)) return;

    const sanitized = sanitizeCursor(cursor);
    if (!sanitized) return;

    socket.to(docId).emit('cursor-update', {
      userId: user.id,
      name: user.name,
      color: sanitizeColor(cursor.color),
      cursor: sanitized,
    });
  });

  // ── awareness-update ───────────────────────────────────────────────────────
  socket.on('awareness-update', (payload) => {
    const { docId, awareness } =
      payload && typeof payload === 'object' ? payload : {};

    if (!isValidDocId(docId) || !hasJoined(socket, docId)) return;
    if (!checkRate(socket, 'awarenessUpdateRate', AWARENESS_RATE_MAX)) return;

    const sanitized = sanitizeAwareness(awareness);
    if (!sanitized) return;

    // Relay sanitized awareness state (never echo sensitive data).
    socket.to(docId).emit('awareness-update', {
      userId: user.id,
      socketId: socket.id,
      name: user.name,
      color: sanitized.color,
      cursor: sanitized.cursor,
      selection: sanitized.selection,
      status: sanitized.status,
    });
  });
}
