import { useState, useEffect, useCallback, useRef, KeyboardEvent } from 'react';
import { X, Clock, ChevronRight, RotateCcw, AlertCircle, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { DocumentRevision } from '@/types';
import { revisionService } from '@/services/revision.service';
import { Avatar } from '@/components/UI/Avatar';
import { Spinner } from '@/components/UI/Spinner';
import { ConfirmDialog } from '@/components/UI/ConfirmDialog';
import { formatFull, formatRelative } from '@/utils/formatDate';

interface RevisionHistoryProps {
  documentId: string;
  onClose: () => void;
  /** OWNER and EDITOR can restore; VIEWER can only inspect. */
  canRestore?: boolean;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function RevisionHistory({
  documentId,
  onClose,
  canRestore = false,
}: RevisionHistoryProps) {
  const [revisions,    setRevisions]    = useState<DocumentRevision[]>([]);
  const [isLoading,    setIsLoading]    = useState(true);
  const [loadError,    setLoadError]    = useState<string | null>(null);
  const [selectedRev,  setSelectedRev]  = useState<DocumentRevision | null>(null);
  const [isLoadingRev, setIsLoadingRev] = useState(false);
  const [isRestoring,  setIsRestoring]  = useState(false);
  const [showRestoreConfirm, setShowRestoreConfirm] = useState(false);

  const drawerRef      = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);

  // ─── Load revision list ───────────────────────────────────────────────────
  const loadRevisions = useCallback(
    async (showSpinner = true) => {
      if (showSpinner) setIsLoading(true);
      setLoadError(null);
      try {
        const data = await revisionService.getRevisions(documentId);
        setRevisions(data);
      } catch {
        setLoadError('Failed to load revision history.');
      } finally {
        if (showSpinner) setIsLoading(false);
      }
    },
    [documentId]
  );

  useEffect(() => {
    void loadRevisions();
  }, [loadRevisions]);

  // ─── Modal-like focus, scroll, and focus restoration ─────────────────────
  useEffect(() => {
    previouslyFocused.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => closeButtonRef.current?.focus(), 0);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      const previous = previouslyFocused.current;
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  // ─── Load revision content ────────────────────────────────────────────────
  async function handleSelectRevision(revision: DocumentRevision) {
    if (revision.content !== undefined) {
      setSelectedRev(revision);
      return;
    }
    setIsLoadingRev(true);
    try {
      const full = await revisionService.getRevision(documentId, revision.id);
      setSelectedRev(full);
    } catch {
      toast.error('Failed to load revision content.');
    } finally {
      setIsLoadingRev(false);
    }
  }

  // ─── Restore revision ─────────────────────────────────────────────────────
  function requestRestore() {
    if (!selectedRev || !canRestore || isRestoring) return;
    setShowRestoreConfirm(true);
  }

  async function handleRestore() {
    if (!selectedRev || !canRestore || isRestoring) return;

    setIsRestoring(true);
    try {
      await revisionService.restoreRevision(documentId, selectedRev.id);
      toast.success('Revision restored.');
      setShowRestoreConfirm(false);
      setSelectedRev(null);
      await loadRevisions(false);
    } catch {
      toast.error('Failed to restore revision.');
    } finally {
      setIsRestoring(false);
    }
  }

  // ─── Keyboard handling: ESC closes preview, then the drawer ───────────────
  function handleDrawerKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.key === 'Escape') {
      if (showRestoreConfirm) return;
      if (selectedRev) {
        setSelectedRev(null);
      } else {
        onClose();
      }
      return;
    }

    if (e.key !== 'Tab') return;

    const focusable = Array.from(
      drawerRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR) ?? []
    );
    if (focusable.length === 0) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/30 z-40"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Drawer */}
      <aside
        ref={drawerRef}
        className="fixed right-0 top-0 h-full w-full max-w-sm bg-white shadow-2xl z-50 flex flex-col"
        role="dialog"
        aria-modal="true"
        aria-labelledby="revision-history-title"
        onKeyDown={handleDrawerKeyDown}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-4 border-b border-gray-200">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-brand-600" aria-hidden="true" />
            <h2
              id="revision-history-title"
              className="text-sm font-semibold text-gray-900"
            >
              {selectedRev ? 'Revision Preview' : 'Revision History'}
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            onClick={selectedRev ? () => setSelectedRev(null) : onClose}
            className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            aria-label={selectedRev ? 'Back to revision list' : 'Close revision history'}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto" aria-busy={isLoading}>
          {/* Revision content preview */}
          {selectedRev ? (
            <div className="p-4">
              <div className="mb-3 text-xs text-gray-500">
                <p className="font-medium text-gray-700">
                  Version {selectedRev.version}
                </p>
                <p className="mt-0.5 truncate" title={selectedRev.title}>
                  {selectedRev.title}
                </p>
                <p className="mt-0.5">{formatFull(selectedRev.createdAt)}</p>
                <p className="mt-0.5">by {selectedRev.author.name}</p>
              </div>

              {/* Revision content is plain text and is always rendered as text. */}
              <div className="text-gray-700 border border-gray-100 rounded-lg p-4 bg-gray-50 text-sm leading-relaxed whitespace-pre-wrap break-words">
                {selectedRev.content ? selectedRev.content : <em>No content</em>}
              </div>

              {canRestore && (
                <button
                  onClick={requestRestore}
                  disabled={isRestoring}
                  aria-busy={isRestoring}
                  className="mt-3 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <RotateCcw
                    className={`h-4 w-4 ${isRestoring ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  {isRestoring ? 'Restoring…' : 'Restore this version'}
                </button>
              )}

              {canRestore && (
                <p className="mt-2 text-center text-xs text-gray-400">
                  Restoring creates a new revision so this change can be undone.
                </p>
              )}
            </div>
          ) : loadError ? (
            <div className="p-6 text-center" role="alert">
              <AlertCircle
                className="mx-auto mb-2 h-8 w-8 text-red-400"
                aria-hidden="true"
              />
              <p className="text-sm text-gray-600">{loadError}</p>
              <button
                onClick={() => void loadRevisions()}
                className="mt-3 inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Try again
              </button>
            </div>
          ) : isLoading ? (
            <div
              className="flex justify-center items-center h-32"
              role="status"
              aria-live="polite"
            >
              <Spinner size="md" />
              <span className="sr-only">Loading revision history…</span>
            </div>
          ) : revisions.length === 0 ? (
            <div className="p-6 text-center">
              <Clock className="h-8 w-8 text-gray-300 mx-auto mb-2" aria-hidden="true" />
              <p className="text-sm text-gray-500">No revisions yet.</p>
              <p className="text-xs text-gray-400 mt-1">
                Revisions are saved automatically as you edit.
              </p>
            </div>
          ) : (
            <ul className="py-2">
              {revisions.map((rev, index) => (
                <li key={rev.id}>
                  <button
                    onClick={() => handleSelectRevision(rev)}
                    disabled={isLoadingRev}
                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left group focus:outline-none focus-visible:bg-gray-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
                  >
                    <Avatar name={rev.author.name} size="sm" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-gray-800 truncate">
                        <span className="mr-1.5 rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-600">
                          v{rev.version}
                        </span>
                        {index === 0 ? 'Latest revision' : rev.title}
                      </p>
                      <p className="text-xs text-gray-500 truncate">
                        {rev.author.name}
                      </p>
                      <p
                        className="text-xs text-gray-400 truncate"
                        title={formatFull(rev.createdAt)}
                      >
                        {formatRelative(rev.createdAt)}
                      </p>
                    </div>
                    <ChevronRight
                      className="h-3.5 w-3.5 text-gray-300 group-hover:text-gray-500 shrink-0 transition-colors"
                      aria-hidden="true"
                    />
                  </button>
                  {index < revisions.length - 1 && (
                    <div className="h-px bg-gray-100 mx-4" />
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-gray-100 bg-gray-50">
          <button
            onClick={onClose}
            className="w-full text-sm text-center text-gray-500 hover:text-gray-700 font-medium transition-colors py-1 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            Close History
          </button>
        </div>
      </aside>

      <ConfirmDialog
        isOpen={showRestoreConfirm}
        onClose={() => setShowRestoreConfirm(false)}
        onConfirm={handleRestore}
        isLoading={isRestoring}
        title="Restore revision"
        description={`Restore version ${selectedRev?.version ?? ''}? The current document will be replaced and a new revision will be saved.`}
        confirmLabel="Restore"
        variant="warning"
      />
    </>
  );
}
