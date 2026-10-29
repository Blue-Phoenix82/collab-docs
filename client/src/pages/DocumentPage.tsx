import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Share2, History } from 'lucide-react';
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
  const [userRole,        setUserRole]         = useState<Role | null>(null);
  const [showHistory,     setShowHistory]      = useState(false);
  const [showShareModal,  setShowShareModal]   = useState(false);

  // ─── Load document metadata ───────────────────────────────────────────────
  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    async function loadDocument() {
      setIsLoadingDoc(true);
      try {
        const doc = await documentService.getDocument(id!);
        if (cancelled) return;
        setDocument(doc);
        setCurrentDocument(doc);

        // Determine current user's role
        if (doc.ownerId === user?.id) {
          setUserRole(Role.OWNER);
        } else {
          const member = doc.members?.find((m) => m.userId === user?.id);
          setUserRole(member?.role ?? Role.VIEWER);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          const status = (err as { response?: { status?: number } })?.response?.status;
          if (status === 403 || status === 404) {
            toast.error("Document not found or you don't have access.");
            navigate('/dashboard');
          } else {
            toast.error('Failed to load document.');
          }
        }
      } finally {
        if (!cancelled) setIsLoadingDoc(false);
      }
    }

    loadDocument();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // ─── Collaboration ────────────────────────────────────────────────────────
  const { editor, isConnected, connectedUsers, saveStatus, setSaveStatus } =
    useCollaboration(id ?? '');

  // ─── Auto-save debounce ───────────────────────────────────────────────────
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!editor || !id || saveStatus !== 'saving') return;

    if (saveTimer.current) clearTimeout(saveTimer.current);

    saveTimer.current = setTimeout(async () => {
      try {
        const content = editor.getHTML();
        await documentService.updateDocument(id, { content });
        setSaveStatus('saved');
      } catch {
        setSaveStatus('error');
      }
    }, 2000);

    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [saveStatus, editor, id, setSaveStatus]);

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

  const isReadOnly = !canEdit(userRole);

  if (isLoadingDoc) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="flex flex-col items-center gap-3">
          <Spinner size="lg" />
          <p className="text-sm text-gray-500">Loading document…</p>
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
            <ConnectionStatus isConnected={isConnected} />
            <SaveStatus status={saveStatus} />

            <div className="h-4 w-px bg-gray-200" />

            <PresenceBar
              users={connectedUsers}
              currentUserId={user?.id}
            />

            <div className="h-4 w-px bg-gray-200" />

            {/* History */}
            <button
              onClick={() => setShowHistory(true)}
              className="flex items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900 hover:bg-gray-100 px-2.5 py-1.5 rounded-lg transition-colors"
              title="View revision history"
            >
              <History className="h-4 w-4" />
              <span className="hidden sm:inline">History</span>
            </button>

            {/* Share */}
            {canShare(userRole) && (
              <button
                onClick={() => setShowShareModal(true)}
                className="flex items-center gap-1.5 text-sm font-medium bg-brand-600 hover:bg-brand-700 text-white px-3 py-1.5 rounded-lg transition-colors"
                title="Share document"
              >
                <Share2 className="h-4 w-4" />
                <span className="hidden sm:inline">Share</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* ── Editor ─────────────────────────────────────────────────────────── */}
      <main className="flex-1 flex flex-col min-h-0">
        <CollaborativeEditor
          editor={editor}
          isConnected={isConnected}
          readOnly={isReadOnly}
        />
      </main>

      {/* ── Drawers / Modals ───────────────────────────────────────────────── */}
      {showHistory && id && (
        <RevisionHistory
          documentId={id}
          onClose={() => setShowHistory(false)}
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
