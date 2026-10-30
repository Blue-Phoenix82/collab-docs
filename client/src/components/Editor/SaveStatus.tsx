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
    className: 'text-gray-500',
  },
  saved: {
    icon: <CheckCircle className="h-3.5 w-3.5" />,
    label: 'Saved',
    className: 'text-green-600',
  },
  error: {
    icon: <AlertCircle className="h-3.5 w-3.5" />,
    label: 'Save failed',
    className: 'text-red-600',
  },
  offline: {
    icon: <CloudOff className="h-3.5 w-3.5" />,
    label: 'Offline',
    className: 'text-yellow-700',
  },
} satisfies Record<SaveStatusType, { icon: React.ReactNode; label: string; className: string }>;

export function SaveStatus({ status, onRetry }: SaveStatusProps) {
  const config = statusConfig[status];

  if (status === 'idle') return null;

  const isError = status === 'error';

  return (
    <div
      className={`flex items-center gap-1.5 text-xs font-medium transition-all duration-300 ${config.className}`}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      aria-atomic="true"
    >
      <span aria-hidden="true">{config.icon}</span>
      <span className="sr-only sm:not-sr-only">{config.label}</span>
      {status === 'error' && onRetry && (
        <button
          onClick={onRetry}
          className="underline underline-offset-2 hover:text-red-700 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2"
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
  const description = isConnected
    ? 'Connected to the collaboration server'
    : 'Reconnecting to the collaboration server';

  return (
    <div
      className={`flex items-center gap-1.5 text-xs font-medium ${
        isConnected ? 'text-green-600' : 'text-yellow-700'
      }`}
      title={isConnected ? 'Connected' : 'Reconnecting…'}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
      <span className="hidden sm:inline" aria-hidden="true">
        {isConnected ? 'Live' : 'Reconnecting…'}
      </span>
      <span className="sr-only">{description}</span>
    </div>
  );
}
