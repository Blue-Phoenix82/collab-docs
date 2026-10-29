import { useState, useRef, useEffect, KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { MoreVertical, Pencil, Trash2, Share2, FileText, Check, X } from 'lucide-react';
import { Document, Role } from '@/types';
import { Avatar } from '@/components/UI/Avatar';
import { formatRelative } from '@/utils/formatDate';
import { useAuth } from '@/hooks/useAuth';
import { canDelete, canEdit, canShare } from '@/utils/permissions';

interface DocumentCardProps {
  document: Document;
  onRename: (id: string, newTitle: string) => Promise<boolean>;
  onDelete: (id: string) => void;
  onShare: (document: Document) => void;
}

export function DocumentCard({
  document,
  onRename,
  onDelete,
  onShare,
}: DocumentCardProps) {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [isMenuOpen,   setIsMenuOpen]   = useState(false);
  const [isRenaming,   setIsRenaming]   = useState(false);
  const [renameValue,  setRenameValue]  = useState(document.title);
  const [isSavingName, setIsSavingName] = useState(false);

  const menuRef   = useRef<HTMLDivElement>(null);
  const inputRef  = useRef<HTMLInputElement>(null);

  const role =
    document.userRole ??
    (document.ownerId === user?.id ? Role.OWNER : Role.VIEWER);
  const isOwner = role === Role.OWNER;
  const canRenameDocument = canEdit(role);
  const canShareDocument = canShare(role);
  const canDeleteDocument = canDelete(role);
  const hasActions =
    canRenameDocument || canShareDocument || canDeleteDocument;

  // Close menu on outside click
  useEffect(() => {
    if (!isMenuOpen) return;
    function handler(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    }
    window.document.addEventListener('mousedown', handler);
    return () => window.document.removeEventListener('mousedown', handler);
  }, [isMenuOpen]);

  // Focus input when rename starts
  useEffect(() => {
    if (isRenaming) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isRenaming]);

  function handleOpen() {
    if (!isRenaming) navigate(`/documents/${document.id}`);
  }

  function startRename() {
    setRenameValue(document.title);
    setIsRenaming(true);
    setIsMenuOpen(false);
  }

  async function commitRename() {
    const trimmed = renameValue.trim();
    if (!trimmed || trimmed === document.title) {
      setIsRenaming(false);
      return;
    }
    setIsSavingName(true);
    await onRename(document.id, trimmed);
    setIsSavingName(false);
    setIsRenaming(false);
  }

  function cancelRename() {
    setRenameValue(document.title);
    setIsRenaming(false);
  }

  function handleRenameKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter')  commitRename();
    if (e.key === 'Escape') cancelRename();
  }

  return (
    <div
      className="group bg-white rounded-xl border border-gray-200 hover:border-brand-300 shadow-card hover:shadow-card-hover transition-all duration-200 overflow-hidden cursor-pointer"
      onClick={handleOpen}
      role="article"
    >
      {/* Thumbnail */}
      <div className="h-32 bg-gradient-to-br from-brand-50 to-indigo-100 flex items-center justify-center border-b border-gray-100">
        <FileText className="h-12 w-12 text-brand-300" />
      </div>

      {/* Body */}
      <div className="p-4">
        {/* Title */}
        {isRenaming ? (
          <div className="flex items-center gap-1 mb-1" onClick={(e) => e.stopPropagation()}>
            <input
              ref={inputRef}
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onKeyDown={handleRenameKey}
              onBlur={commitRename}
              disabled={isSavingName}
              className="flex-1 text-sm font-semibold text-gray-900 border border-brand-400 rounded px-1.5 py-0.5 focus:outline-none focus:ring-1 focus:ring-brand-500"
              aria-label="Rename document"
            />
            <button
              onClick={commitRename}
              className="text-green-600 hover:text-green-700 p-0.5"
              aria-label="Save"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={cancelRename}
              className="text-gray-400 hover:text-gray-600 p-0.5"
              aria-label="Cancel"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <h3 className="text-sm font-semibold text-gray-900 truncate mb-1 group-hover:text-brand-700 transition-colors">
            {document.title}
          </h3>
        )}

        {/* Meta */}
        <div className="flex items-center gap-2 mt-2">
          <Avatar name={document.owner.name} size="sm" />
          <div className="min-w-0">
            <p className="text-xs text-gray-500 truncate">
              {isOwner ? 'You' : document.owner.name}
            </p>
            <p className="text-xs text-gray-400">
              {formatRelative(document.updatedAt)}
            </p>
          </div>

          {/* Action menu */}
          {hasActions && (
            <div
              className="ml-auto relative"
              ref={menuRef}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                onClick={() => setIsMenuOpen((p) => !p)}
                className="p-1 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100 opacity-0 group-hover:opacity-100 transition-all"
                aria-label="Document actions"
                aria-haspopup="true"
                aria-expanded={isMenuOpen}
              >
                <MoreVertical className="h-4 w-4" />
              </button>

              {isMenuOpen && (
                <div className="absolute right-0 mt-1 w-44 bg-white rounded-lg border border-gray-100 shadow-lg z-10 py-1 animate-in fade-in slide-in-from-top-1 duration-100">
                  {canRenameDocument && (
                    <button
                      onClick={startRename}
                      className="flex items-center gap-2 w-full px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Rename
                    </button>
                  )}
                  {canShareDocument && (
                    <button
                      onClick={() => { onShare(document); setIsMenuOpen(false); }}
                      className="flex items-center gap-2 w-full px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
                    >
                      <Share2 className="h-3.5 w-3.5" /> Share
                    </button>
                  )}
                  {canDeleteDocument && (
                    <button
                      onClick={() => { onDelete(document.id); setIsMenuOpen(false); }}
                      className="flex items-center gap-2 w-full px-3 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
