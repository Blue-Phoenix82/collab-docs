/**
 * A palette of visually distinct, accessible colors for user presence.
 */
const COLORS = [
  '#6366f1', // indigo
  '#ec4899', // pink
  '#14b8a6', // teal
  '#f59e0b', // amber
  '#10b981', // emerald
  '#3b82f6', // blue
  '#f97316', // orange
  '#8b5cf6', // violet
  '#06b6d4', // cyan
  '#ef4444', // red
  '#84cc16', // lime
  '#a855f7', // purple
];

/**
 * Returns a deterministic color hex string based on the user's name.
 * Same name always produces the same color.
 */
export function getUserColor(name: string): string {
  if (!name) return COLORS[0];

  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    const char = name.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0; // Convert to 32-bit integer
  }

  const index = Math.abs(hash) % COLORS.length;
  return COLORS[index];
}

/**
 * Returns a CSS rgba color string with the given opacity.
 */
export function getUserColorWithOpacity(name: string, opacity: number): string {
  const hex = getUserColor(name);
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
}
