import { CheckCircle, Cloud, CloudOff, Loader2, AlertCircle } from 'lucide-react';
import { SaveStatus as SaveStatusType } from '@/types';

interface SaveStatusProps {
  status: SaveStatusType;
  onRetry?: () => void;
}

const statusConfig = {
  idle: {
    icon: null,
    label: '',
    className: '',
  },
  saving: {
    icon: <Loader2 className="h-3.5 w-3.5 animate-spin" />,
    label: 'Saving…',
    className: 'text-gray-400',
  },
  saved: {
    icon: <CheckCircle className="h-3.5 w-3.5" />,
    label: 'Saved',
    className: 'text-green-500',
  },
  error: {
    icon: <AlertCircle className="h-3.5 w-3.5" />,
    label: 'Save failed',
    className: 'text-red-500',
  },
  offline: {
    icon: <CloudOff className="h-3.5 w-3.5" />,
    label: 'Offline',
    className: 'text-yellow-500',
  },
} satisfies Record<SaveStatusType, { icon: React.ReactNode; label: string; className: string }>;

export function SaveStatus({ status, onRetry }: SaveStatusProps) {
  const config = statusConfig[status];

  if (status === 'idle') return null;

  return (
    <div
      className={`flex items-center gap-1.5 text-xs font-medium transition-all duration-300 ${config.className}`}
      role="status"
      aria-live="polite"
      aria-label={config.label}
    >
      {config.icon}
      <span>{config.label}</span>
      {status === 'error' && onRetry && (
        <button
          onClick={onRetry}
          className="underline underline-offset-2 hover:text-red-600"
          aria-label="Retry saving the document"
        >
          Retry
        </button>
      )}
    </div>
  );
}

// Also export a connected indicator
export function ConnectionStatus({ isConnected }: { isConnected: boolean }) {
  return (
    <div
      className={`flex items-center gap-1.5 text-xs font-medium ${
        isConnected ? 'text-green-500' : 'text-yellow-500'
      }`}
      title={isConnected ? 'Connected' : 'Reconnecting…'}
    >
      <Cloud className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">
        {isConnected ? 'Live' : 'Reconnecting…'}
      </span>
    </div>
  );
}
