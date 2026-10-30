import { DocumentMember, Role } from '@/types';
import { Avatar } from '@/components/UI/Avatar';
import { Trash2, Crown, Pencil, Eye } from 'lucide-react';
import { roleLabel } from '@/utils/permissions';

interface MemberListProps {
  members: DocumentMember[];
  currentUserId: string | undefined;
  isOwner: boolean;
  onRoleChange: (memberId: string, role: Role) => Promise<void>;
  onRemove: (memberId: string) => Promise<void>;
}

const ROLE_ICONS = {
  [Role.OWNER]:  <Crown  className="h-3 w-3 text-yellow-500" />,
  [Role.EDITOR]: <Pencil className="h-3 w-3 text-blue-500" />,
  [Role.VIEWER]: <Eye    className="h-3 w-3 text-gray-500" />,
};

const ROLE_BADGE_CLASSES = {
  [Role.OWNER]:  'bg-yellow-50 text-yellow-700 border-yellow-200',
  [Role.EDITOR]: 'bg-blue-50 text-blue-700 border-blue-200',
  [Role.VIEWER]: 'bg-gray-50 text-gray-600 border-gray-200',
};

export function MemberList({
  members,
  currentUserId,
  isOwner,
  onRoleChange,
  onRemove,
}: MemberListProps) {
  if (members.length === 0) {
    return (
      <p className="text-sm text-gray-500 text-center py-4">
        No other members yet.
      </p>
    );
  }

  return (
    <ul className="space-y-2">
      {members.map((member) => {
        const isSelf     = member.user.id === currentUserId;
        const isOwnerRow = member.role === Role.OWNER;

        return (
          <li
            key={member.id}
            className="flex items-center gap-3 p-2 rounded-lg hover:bg-gray-50 transition-colors"
          >
            {/* Avatar */}
            <Avatar name={member.user.name} size="md" />

            {/* Info */}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900 truncate">
                {member.user.name}
                {isSelf && (
                  <span className="ml-1.5 text-xs text-gray-400">(you)</span>
                )}
              </p>
              <p className="text-xs text-gray-500 truncate">{member.user.email}</p>
            </div>

            {/* Role */}
            {isOwner && !isOwnerRow && !isSelf ? (
              <select
                value={member.role}
                onChange={(e) => onRoleChange(member.id, e.target.value as Role)}
                className="text-xs border border-gray-200 rounded-md px-2 py-1 bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 text-gray-700"
                aria-label={`Change role for ${member.user.name}`}
              >
                <option value={Role.EDITOR}>Editor</option>
                <option value={Role.VIEWER}>Viewer</option>
              </select>
            ) : (
              <span
                className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border font-medium ${
                  ROLE_BADGE_CLASSES[member.role]
                }`}
              >
                {ROLE_ICONS[member.role]}
                {roleLabel(member.role)}
              </span>
            )}

            {/* Remove button (owner only, not self, not other owners) */}
            {isOwner && !isOwnerRow && !isSelf && (
              <button
                onClick={() => onRemove(member.id)}
                className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2"
                aria-label={`Remove ${member.user.name}`}
                title={`Remove ${member.user.name}`}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
