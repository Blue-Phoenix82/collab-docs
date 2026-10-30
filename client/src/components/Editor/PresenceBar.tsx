import { useState } from 'react';
import { Users } from 'lucide-react';

interface PresenceUser {
  id: string;
  name: string;
  color: string;
}

interface PresenceBarProps {
  users: PresenceUser[];
  currentUserId?: string;
}

interface UserDotProps {
  user: PresenceUser;
  isCurrentUser: boolean;
}

function UserDot({ user, isCurrentUser }: UserDotProps) {
  const [showTooltip, setShowTooltip] = useState(false);

  const initials = user.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div
      className="relative"
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
    >
      <div
        className="h-7 w-7 rounded-full flex items-center justify-center text-white text-xs font-semibold ring-2 ring-white cursor-default select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
        style={{ backgroundColor: user.color }}
        role="img"
        tabIndex={0}
        aria-label={`${user.name}${isCurrentUser ? ' (you)' : ''}`}
        onFocus={() => setShowTooltip(true)}
        onBlur={() => setShowTooltip(false)}
      >
        {initials}
      </div>

      {/* Tooltip */}
      {showTooltip && (
        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 px-2 py-1 bg-gray-900 text-white text-xs rounded-md whitespace-nowrap z-50 pointer-events-none">
          {user.name}{isCurrentUser ? ' (you)' : ''}
          <div className="absolute top-full left-1/2 -translate-x-1/2 w-0 h-0 border-l-4 border-r-4 border-t-4 border-l-transparent border-r-transparent border-t-gray-900" />
        </div>
      )}
    </div>
  );
}

export function PresenceBar({ users, currentUserId }: PresenceBarProps) {
  const MAX_VISIBLE = 5;
  const visible    = users.slice(0, MAX_VISIBLE);
  const overflow   = users.length - MAX_VISIBLE;

  if (users.length === 0) return null;

  if (users.length === 1 && users[0].id === currentUserId) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-gray-500">
        <Users className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Just you</span>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <Users className="h-4 w-4 text-gray-400 shrink-0" aria-hidden="true" />
      <div className="flex items-center -space-x-2">
        {visible.map((u) => (
          <UserDot
            key={u.id}
            user={u}
            isCurrentUser={u.id === currentUserId}
          />
        ))}
        {overflow > 0 && (
          <div
            className="h-7 w-7 rounded-full bg-gray-200 flex items-center justify-center text-gray-600 text-xs font-semibold ring-2 ring-white"
            title={`+${overflow} more`}
          >
            +{overflow}
          </div>
        )}
      </div>
      <span className="text-xs text-gray-500">
        {users.length} editor{users.length !== 1 ? 's' : ''}
      </span>
    </div>
  );
}
