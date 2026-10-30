import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { LogOut, FileText, RefreshCw, AlertCircle } from 'lucide-react';
import { useDocument } from '@/hooks/useDocument';
import { useAuth } from '@/hooks/useAuth';
import { DocumentList } from '@/components/Dashboard/DocumentList';
import { CreateDocumentButton } from '@/components/Dashboard/CreateDocumentButton';
import { SearchBar } from '@/components/Dashboard/SearchBar';
import { ConfirmDialog } from '@/components/UI/ConfirmDialog';
import { ShareModal } from '@/components/Sharing/ShareModal';
import { Avatar } from '@/components/UI/Avatar';
import { Document } from '@/types';

export default function DashboardPage() {
  const { user, logout } = useAuth();
  const {
    documents,
    isLoading,
    error,
    renameDocument,
    deleteDocument,
    refreshDocuments,
  } = useDocument();

  const [searchQuery, setSearchQuery]     = useState('');
  const [deleteTarget, setDeleteTarget]   = useState<string | null>(null);
  const [isDeletingDoc, setIsDeletingDoc] = useState(false);
  const [shareTarget, setShareTarget]     = useState<Document | null>(null);
  const [isRefreshing, setIsRefreshing]   = useState(false);

  // ─── Filter documents by search ───────────────────────────────────────────
  const filteredDocs = useMemo(() => {
    if (!searchQuery.trim()) return documents;
    const q = searchQuery.toLowerCase();
    return documents.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.owner.name.toLowerCase().includes(q)
    );
  }, [documents, searchQuery]);

  // ─── Split into owned / shared ────────────────────────────────────────────
  const myDocs     = filteredDocs.filter((d) => d.ownerId === user?.id);
  const sharedDocs = filteredDocs.filter((d) => d.ownerId !== user?.id);

  // ─── Delete flow ──────────────────────────────────────────────────────────
  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setIsDeletingDoc(true);
    await deleteDocument(deleteTarget);
    setIsDeletingDoc(false);
    setDeleteTarget(null);
  }

  // ─── Refresh ──────────────────────────────────────────────────────────────
  async function handleRefresh() {
    setIsRefreshing(true);
    await refreshDocuments();
    setIsRefreshing(false);
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* ── Topbar ─────────────────────────────────────────────────────────── */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Logo */}
          <Link
            to="/dashboard"
            className="flex items-center gap-2 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
            aria-label="CollabDocs dashboard"
          >
            <div className="bg-brand-600 p-1.5 rounded-lg">
              <FileText className="h-5 w-5 text-white" aria-hidden="true" />
            </div>
            <span className="text-lg font-bold text-gray-900 hidden sm:block">
              CollabDocs
            </span>
          </Link>

          {/* Search */}
          <div className="flex-1 min-w-0 max-w-sm">
            <SearchBar value={searchQuery} onChange={setSearchQuery} />
          </div>

          {/* Right actions */}
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-50"
              title="Refresh"
              aria-label="Refresh documents"
              aria-busy={isRefreshing}
            >
              <RefreshCw
                className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>

            <CreateDocumentButton />

            {/* User menu */}
            <div className="flex items-center gap-2 pl-3 border-l border-gray-200">
              <Avatar name={user?.name ?? ''} size="sm" title={user?.name} />
              <span className="text-sm font-medium text-gray-700 hidden md:block max-w-[120px] truncate">
                {user?.name}
              </span>
              <button
                onClick={logout}
                className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* ── Main content ───────────────────────────────────────────────────── */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10">
        {error && (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4 sm:flex-row sm:items-center"
          >
            <AlertCircle
              className="h-5 w-5 shrink-0 text-red-600"
              aria-hidden="true"
            />
            <div className="flex-1">
              <p className="text-sm font-medium text-red-800">
                Documents could not be loaded
              </p>
              <p className="text-sm text-red-700">{error}</p>
            </div>
            <button
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="self-start rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-red-700 border border-red-200 hover:bg-red-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 disabled:opacity-60 sm:self-auto"
            >
              Try again
            </button>
          </div>
        )}

        {(!error || documents.length > 0) && (
          <>
            {/* My Documents */}
            <section aria-labelledby="my-documents-heading">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2
                    id="my-documents-heading"
                    className="text-xl font-bold text-gray-900"
                  >
                    My Documents
                  </h2>
                  {!isLoading && (
                    <p className="text-sm text-gray-500 mt-0.5">
                      {myDocs.length} document{myDocs.length !== 1 ? 's' : ''}
                      {searchQuery && ' matching your search'}
                    </p>
                  )}
                </div>
              </div>

              <DocumentList
                documents={myDocs}
                isLoading={isLoading}
                emptyMessage={
                  searchQuery
                    ? `No documents match "${searchQuery}"`
                    : "You haven't created any documents yet."
                }
                onRename={renameDocument}
                onDelete={(id) => setDeleteTarget(id)}
                onShare={(doc) => setShareTarget(doc)}
              />
            </section>

            {/* Shared With Me */}
            {(sharedDocs.length > 0 || (!isLoading && !searchQuery)) && (
              <section aria-labelledby="shared-documents-heading">
                <div className="mb-4">
                  <h2
                    id="shared-documents-heading"
                    className="text-xl font-bold text-gray-900"
                  >
                    Shared With Me
                  </h2>
                  {!isLoading && (
                    <p className="text-sm text-gray-500 mt-0.5">
                      {sharedDocs.length} document{sharedDocs.length !== 1 ? 's' : ''} shared by others
                    </p>
                  )}
                </div>

                <DocumentList
                  documents={sharedDocs}
                  isLoading={isLoading}
                  emptyMessage="No documents have been shared with you yet."
                  onRename={renameDocument}
                  onDelete={(id) => setDeleteTarget(id)}
                  onShare={(doc) => setShareTarget(doc)}
                />
              </section>
            )}
          </>
        )}
      </main>

      {/* ── Delete Confirmation ────────────────────────────────────────────── */}
      <ConfirmDialog
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        isLoading={isDeletingDoc}
        title="Delete Document"
        description="Are you sure you want to delete this document? This action cannot be undone and all collaborators will lose access."
        confirmLabel="Delete"
        variant="danger"
      />

      {/* ── Share Modal ────────────────────────────────────────────────────── */}
      {shareTarget && (
        <ShareModal
          document={shareTarget}
          onClose={() => setShareTarget(null)}
        />
      )}
    </div>
  );
}
