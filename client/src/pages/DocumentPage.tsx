import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, History, RefreshCw, Share2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { documentService } from '@/services/document.service';
import { useCollaboration } from '@/hooks/useCollaboration';
import { useAuth } from '@/hooks/useAuth';
import { useDocumentStore } from '@/store/documentStore';
import { CollaborativeEditor } from '@/components/Editor/CollaborativeEditor';
import { TitleEditor } from '@/components/Editor/TitleEditor';
import { PresenceBar } from '@/components/Editor/PresenceBar';
import { SaveStatus, ConnectionStatus } from '@/components/Editor/SaveStatus';
import { RevisionHistory } from '@/components/Editor/RevisionHistory';
import { ShareModal } from '@/components/Sharing/ShareModal';
import { Spinner } from '@/components/UI/Spinner';
import { canEdit, canShare } from '@/utils/permissions';
import { Document, Role } from '@/types';

export default function DocumentPage() {
  const { id }    = useParams<{ id: string }>();
  const navigate  = useNavigate();
  const { user }  = useAuth();
  const { setCurrentDocument, updateDocument } = useDocumentStore();

  const [document,        setDocument]        = useState<Document | null>(null);
  const [isLoadingDoc,    setIsLoadingDoc]     = useState(true);
  const [loadError,       setLoadError]        = useState<string | null>(null);
  const [reloadKey,       setReloadKey]        = useState(0);
  const [userRole,        setUserRole]         = useState<Role | null>(null);
  const [showHistory,     setShowHistory]      = useState(false);
  const [showShareModal,  setShowShareModal]   = useState(false);

  // ─── Load document metadata ───────────────────────────────────────────────
  useEffect(() => {
    if (!id) {
      setIsLoadingDoc(false);
      setLoadError('The document link is missing an identifier.');
      return;
    }

    let cancelled = false;

    async function loadDocument() {
      setIsLoadingDoc(true);
      setLoadError(null);
      setDocument(null);
      setUserRole(null);
      try {
        const doc = await documentService.getDocument(id!);
        if (cancelled) return;
        setDocument(doc);
        setCurrentDocument(doc);

        // The server resolves the requester's role for this document.
        setUserRole(
          doc.userRole ??
            (doc.ownerId === user?.id ? Role.OWNER : Role.VIEWER)
        );
      } catch (err: unknown) {
        if (cancelled) return;
        const status = (err as { response?: { status?: number } })?.response?.status;
        if (status === 403 || status === 404) {
          toast.error("Document not found or you don't have access.");
          navigate('/dashboard');
          return;
        }
        setLoadError(
          'We could not load this document. Check your connection and try again.'
        );
      } finally {
        if (!cancelled) setIsLoadingDoc(false);
      }
    }

    loadDocument();
    return () => { cancelled = true; };
  }, [id, reloadKey, navigate, setCurrentDocument, user?.id]);

  const isReadOnly = !canEdit(userRole);

  // ─── Collaboration ────────────────────────────────────────────────────────
  // Yjs persistence is the only content save path; viewers are read-only in
  // TipTap and are rejected by the server for write events.
  const {
    editor,
    isConnected,
    connectedUsers,
    saveStatus,
    connectionError,
    manualSave,
  } = useCollaboration(document ? (id ?? '') : '', isReadOnly);

  // ─── Title save ───────────────────────────────────────────────────────────
  const handleTitleSave = useCallback(
    async (newTitle: string) => {
      if (!id || !document) return;
      try {
        await documentService.renameDocument(id, newTitle);
        setDocument((prev) => prev ? { ...prev, title: newTitle } : prev);
        updateDocument(id, { title: newTitle });
      } catch {
        toast.error('Failed to rename document.');
      }
    },
    [id, document, updateDocument]
  );

  if (isLoadingDoc) {
    return (
      <div
        className="min-h-screen flex items-center justify-center bg-gray-50"
        role="status"
        aria-live="polite"
        aria-busy="true"
      >
        <div className="flex flex-col items-center gap-3">
          <Spinner size="lg" />
          <p className="text-sm text-gray-500">Loading document…</p>
        </div>
      </div>
    );
  }

  if (loadError && !document) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <div
          className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm"
          role="alert"
        >
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-100">
            <AlertCircle className="h-6 w-6 text-red-600" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-semibold text-gray-900">
            Document unavailable
          </h1>
          <p className="mt-2 text-sm text-gray-600">{loadError}</p>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <button
              onClick={() => setReloadKey((key) => key + 1)}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Try again
            </button>
            <button
              onClick={() => navigate('/dashboard')}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
            >
              Back to dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-white">
      {/* ── Topbar ─────────────────────────────────────────────────────────── */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-30">
        <div className="px-4 h-14 flex items-center gap-3">
          {/* Back */}
          <button
            onClick={() => navigate('/dashboard')}
            className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors shrink-0"
            aria-label="Back to dashboard"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          {/* Title */}
          <div className="flex-1 min-w-0">
            <TitleEditor
              title={document?.title ?? 'Untitled Document'}
              onSave={handleTitleSave}
              readOnly={isReadOnly}
            />
          </div>

          {/* Status + Actions */}
          <div className="flex items-center gap-3 shrink-0">
            {isReadOnly && (
              <span className="hidden sm:inline-flex items-center rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600">
                View only
              </span>
            )}
            <ConnectionStatus isConnected={isConnected} />
            <SaveStatus status={saveStatus} onRetry={manualSave} />

            <div className="h-4 w-px bg-gray-200" />

            <div className="hidden sm:block">
              <PresenceBar
                users={connectedUsers}
                currentUserId={user?.id}
              />
            </div>

            <div className="h-4 w-px bg-gray-200" />

            {/* History */}
            <button
              onClick={() => setShowHistory(true)}
              className="flex items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900 hover:bg-gray-100 px-2.5 py-1.5 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              title="View revision history"
              aria-label="View revision history"
              aria-haspopup="dialog"
              aria-expanded={showHistory}
            >
              <History className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">History</span>
            </button>

            {/* Share */}
            {canShare(userRole) && (
              <button
                onClick={() => setShowShareModal(true)}
                className="flex items-center gap-1.5 text-sm font-medium bg-brand-600 hover:bg-brand-700 text-white px-3 py-1.5 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
                title="Share document"
                aria-label="Share document"
                aria-haspopup="dialog"
                aria-expanded={showShareModal}
              >
                <Share2 className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Share</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* ── Editor ─────────────────────────────────────────────────────────── */}
      <main className="flex-1 flex flex-col min-h-0" aria-label="Document editor">
        <CollaborativeEditor
          editor={editor}
          isConnected={isConnected}
          readOnly={isReadOnly}
          error={connectionError}
        />
      </main>

      {/* ── Drawers / Modals ───────────────────────────────────────────────── */}
      {showHistory && id && (
        <RevisionHistory
          documentId={id}
          onClose={() => setShowHistory(false)}
          canRestore={canEdit(userRole)}
        />
      )}

      {showShareModal && document && (
        <ShareModal
          document={document}
          onClose={() => setShowShareModal(false)}
        />
      )}
    </div>
  );
}
