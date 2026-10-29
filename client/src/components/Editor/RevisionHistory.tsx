import { useState, useEffect, useCallback } from 'react';
import { X, Clock, ChevronRight, RotateCcw } from 'lucide-react';
import toast from 'react-hot-toast';
import { DocumentRevision } from '@/types';
import { revisionService } from '@/services/revision.service';
import { Avatar } from '@/components/UI/Avatar';
import { Spinner } from '@/components/UI/Spinner';
import { formatFull, formatRelative } from '@/utils/formatDate';

interface RevisionHistoryProps {
  documentId: string;
  onClose: () => void;
  /** OWNER and EDITOR can restore; VIEWER can only inspect. */
  canRestore?: boolean;
}

export function RevisionHistory({
  documentId,
  onClose,
  canRestore = false,
}: RevisionHistoryProps) {
  const [revisions,    setRevisions]    = useState<DocumentRevision[]>([]);
  const [isLoading,    setIsLoading]    = useState(true);
  const [selectedRev,  setSelectedRev]  = useState<DocumentRevision | null>(null);
  const [isLoadingRev, setIsLoadingRev] = useState(false);
  const [isRestoring,  setIsRestoring]  = useState(false);

  // ─── Load revision list ───────────────────────────────────────────────────
  const loadRevisions = useCallback(
    async (showSpinner = true) => {
      if (showSpinner) setIsLoading(true);
      try {
        const data = await revisionService.getRevisions(documentId);
        setRevisions(data);
      } catch {
        toast.error('Failed to load revision history.');
      } finally {
        if (showSpinner) setIsLoading(false);
      }
    },
    [documentId]
  );

  useEffect(() => {
    void loadRevisions();
  }, [loadRevisions]);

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
  async function handleRestore() {
    if (!selectedRev || !canRestore || isRestoring) return;

    const confirmed = window.confirm(
      'Restore this revision? The current document will be replaced and a new revision will be saved.'
    );
    if (!confirmed) return;

    setIsRestoring(true);
    try {
      await revisionService.restoreRevision(documentId, selectedRev.id);
      toast.success('Revision restored.');
      setSelectedRev(null);
      await loadRevisions(false);
    } catch {
      toast.error('Failed to restore revision.');
    } finally {
      setIsRestoring(false);
    }
  }

  // ─── Close on ESC ────────────────────────────────────────────────────────
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (selectedRev) {
          setSelectedRev(null);
        } else {
          onClose();
        }
      }
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose, selectedRev]);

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
        className="fixed right-0 top-0 h-full w-80 bg-white shadow-2xl z-50 flex flex-col"
        role="complementary"
        aria-label="Revision history"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-4 border-b border-gray-200">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-brand-600" />
            <h2 className="text-sm font-semibold text-gray-900">
              {selectedRev ? 'Revision Preview' : 'Revision History'}
            </h2>
          </div>
          <button
            onClick={selectedRev ? () => setSelectedRev(null) : onClose}
            className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-md transition-colors"
            aria-label={selectedRev ? 'Back to list' : 'Close history'}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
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
                  onClick={handleRestore}
                  disabled={isRestoring}
                  className="mt-3 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <RotateCcw className={`h-4 w-4 ${isRestoring ? 'animate-spin' : ''}`} />
                  {isRestoring ? 'Restoring…' : 'Restore this version'}
                </button>
              )}

              {canRestore && (
                <p className="mt-2 text-center text-xs text-gray-400">
                  Restoring creates a new revision so this change can be undone.
                </p>
              )}
            </div>
          ) : isLoading ? (
            <div className="flex justify-center items-center h-32">
              <Spinner size="md" />
            </div>
          ) : revisions.length === 0 ? (
            <div className="p-6 text-center">
              <Clock className="h-8 w-8 text-gray-300 mx-auto mb-2" />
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
                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left group"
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
                    <ChevronRight className="h-3.5 w-3.5 text-gray-300 group-hover:text-gray-500 shrink-0 transition-colors" />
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
            className="w-full text-sm text-center text-gray-500 hover:text-gray-700 font-medium transition-colors py-1"
          >
            Close History
          </button>
        </div>
      </aside>
    </>
  );
}
