import { getUserColor } from '@/utils/colors';

interface AvatarProps {
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  title?: string;
}

const sizeClasses = {
  sm: 'h-6 w-6 text-xs',
  md: 'h-8 w-8 text-sm',
  lg: 'h-10 w-10 text-base',
  xl: 'h-12 w-12 text-lg',
};

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}

export function Avatar({ name, size = 'md', className = '', title }: AvatarProps) {
  const initials = getInitials(name);
  const color    = getUserColor(name);

  return (
    <div
      role="img"
      aria-label={title ?? name}
      title={title ?? name}
      className={`
        inline-flex items-center justify-center rounded-full font-semibold
        text-white shrink-0 select-none
        ${sizeClasses[size]} ${className}
      `}
      style={{ backgroundColor: color }}
    >
      {initials}
    </div>
  );
}
