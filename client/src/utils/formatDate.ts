import {
  formatDistanceToNow,
  isToday,
  isYesterday,
  format,
  differenceInDays,
} from 'date-fns';

/**
 * Returns a human-friendly relative date string.
 *
 * - Within 1 hour:  "5 minutes ago"
 * - Today:          "Today at 3:45 PM"
 * - Yesterday:      "Yesterday at 10:20 AM"
 * - Within 7 days:  "3 days ago"
 * - Older:          "Oct 3, 2026"
 */
export function formatRelative(date: Date | string | number): string {
  const d = date instanceof Date ? date : new Date(date);

  if (isNaN(d.getTime())) return 'Unknown date';

  const now    = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMinutes = diffMs / 60000;

  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return formatDistanceToNow(d, { addSuffix: true });
  if (isToday(d)) return `Today at ${format(d, 'h:mm a')}`;
  if (isYesterday(d)) return `Yesterday at ${format(d, 'h:mm a')}`;
  if (differenceInDays(now, d) < 7) return formatDistanceToNow(d, { addSuffix: true });

  return format(d, 'MMM d, yyyy');
}

/**
 * Short format for compact display, e.g., "Oct 3".
 */
export function formatShort(date: Date | string | number): string {
  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) return '';
  return format(d, 'MMM d');
}

/**
 * Full date + time, e.g., "Oct 3, 2026, 3:45 PM".
 */
export function formatFull(date: Date | string | number): string {
  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) return '';
  return format(d, 'MMM d, yyyy, h:mm a');
}
