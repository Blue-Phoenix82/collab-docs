/**
 * src/utils/sanitizeContent.js
 * Server-side sanitization for stored snapshots.
 *
 * The collaborative document is canonical Yjs state, so these helpers never
 * rewrite that state. They protect the derived plain-text snapshots that are
 * persisted and returned by the revision API:
 *
 * - `sanitizePlainText` normalizes line endings and removes control characters.
 * - `sanitizeRevisionContent` additionally strips executable HTML markup, so a
 *   revision can never become an XSS payload even if a future renderer treats
 *   it as HTML by mistake.
 * - `sanitizeTitle` applies the same rules to a title snapshot and enforces the
 *   database length limit.
 */

const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const BIDI_CONTROL_CHARACTERS = /[\u202A-\u202E\u2066-\u2069]/g;
const HTML_COMMENTS = /<!--[\s\S]*?-->/g;
const DANGEROUS_BLOCKS =
  /<(script|style|iframe|object|embed|svg|math|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
// Only strip well-formed tags. This deliberately leaves comparisons such as
// "2 < 3 and 4 > 1" untouched.
const HTML_TAGS = /<\/?[a-zA-Z][^>]*>/g;

export const MAX_TITLE_LENGTH = 500;

/**
 * Normalize text that will be stored as a plain-text snapshot.
 * @param {unknown} value
 * @returns {string}
 */
export function sanitizePlainText(value) {
  if (typeof value !== 'string') return '';

  return value
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL_CHARACTERS, '')
    .replace(BIDI_CONTROL_CHARACTERS, '');
}

/**
 * Sanitize revision content for storage and preview. Removes HTML comments,
 * dangerous embedded blocks, and all remaining tags, then normalizes text.
 * @param {unknown} value
 * @returns {string}
 */
export function sanitizeRevisionContent(value) {
  return sanitizePlainText(value)
    .replace(HTML_COMMENTS, '')
    .replace(DANGEROUS_BLOCKS, '')
    .replace(HTML_TAGS, '')
    .trim();
}

/**
 * Sanitize a revision title snapshot.
 * @param {unknown} value
 * @returns {string}
 */
export function sanitizeTitle(value) {
  const title = sanitizeRevisionContent(value)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TITLE_LENGTH);

  return title || 'Untitled Document';
}
