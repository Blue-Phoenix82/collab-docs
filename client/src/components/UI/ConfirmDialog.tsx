import { useId } from 'react';
import { Modal } from './Modal';
import { AlertTriangle } from 'lucide-react';
import { Spinner } from './Spinner';

interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  isLoading?: boolean;
  variant?: 'danger' | 'warning';
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel  = 'Cancel',
  isLoading    = false,
  variant      = 'danger',
}: ConfirmDialogProps) {
  const descriptionId = useId();

  const colorClasses =
    variant === 'danger'
      ? 'bg-red-600 hover:bg-red-700 focus:ring-red-500'
      : 'bg-yellow-500 hover:bg-yellow-600 focus:ring-yellow-500';

  const iconBg =
    variant === 'danger' ? 'bg-red-100' : 'bg-yellow-100';

  const iconColor =
    variant === 'danger' ? 'text-red-600' : 'text-yellow-600';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="sm"
      role="alertdialog"
      ariaLabel={title}
      describedBy={descriptionId}
    >
      <div className="flex flex-col items-center text-center gap-4">
        <div className={`p-3 rounded-full ${iconBg}`} aria-hidden="true">
          <AlertTriangle className={`h-6 w-6 ${iconColor}`} />
        </div>

        <div>
          <h3 className="text-lg font-semibold text-gray-900">{title}</h3>
          <p id={descriptionId} className="mt-1 text-sm text-gray-500">
            {description}
          </p>
        </div>

        <div className="flex gap-3 w-full">
          <button
            onClick={onClose}
            disabled={isLoading}
            className="flex-1 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-400 disabled:opacity-60"
          >
            {cancelLabel}
          </button>
          <button
            onClick={onConfirm}
            disabled={isLoading}
            aria-busy={isLoading}
            className={`flex-1 flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-60 ${colorClasses}`}
          >
            {isLoading && (
              <Spinner
                size="sm"
                className="border-white border-t-white/30"
              />
            )}
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
