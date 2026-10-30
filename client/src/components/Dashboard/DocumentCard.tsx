import { useState, useRef, useEffect, KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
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

  const menuRef        = useRef<HTMLDivElement>(null);
  const menuButtonRef  = useRef<HTMLButtonElement>(null);
  const inputRef       = useRef<HTMLInputElement>(null);
  const committingRef  = useRef(false);

  const role =
    document.userRole ??
    (document.ownerId === user?.id ? Role.OWNER : Role.VIEWER);
  const isOwner = role === Role.OWNER;
  const canRenameDocument = canEdit(role);
  const canShareDocument = canShare(role);
  const canDeleteDocument = canDelete(role);
  const hasActions =
    canRenameDocument || canShareDocument || canDeleteDocument;
  const titleId = `document-title-${document.id}`;
  const menuId = `document-menu-${document.id}`;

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

  // Move focus into the menu when it opens.
  useEffect(() => {
    if (!isMenuOpen) return;
    const firstItem = menuRef.current?.querySelector<HTMLButtonElement>(
      '[role="menuitem"]'
    );
    firstItem?.focus();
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
    if (committingRef.current) return;

    const trimmed = renameValue.trim();
    if (!trimmed || trimmed === document.title) {
      setIsRenaming(false);
      return;
    }

    committingRef.current = true;
    setIsSavingName(true);
    await onRename(document.id, trimmed);
    committingRef.current = false;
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

  function handleMenuKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      setIsMenuOpen(false);
      menuButtonRef.current?.focus();
      return;
    }

    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;

    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []
    );
    if (items.length === 0) return;

    e.preventDefault();
    const currentIndex = items.indexOf(window.document.activeElement as HTMLButtonElement);
    const nextIndex =
      e.key === 'ArrowDown'
        ? (currentIndex + 1) % items.length
        : (currentIndex - 1 + items.length) % items.length;
    items[nextIndex]?.focus();
  }

  return (
    <article
      className="group bg-white rounded-xl border border-gray-200 hover:border-brand-300 shadow-card hover:shadow-card-hover transition-all duration-200 overflow-hidden cursor-pointer focus-within:border-brand-300"
      onClick={handleOpen}
      aria-labelledby={titleId}
      aria-busy={isSavingName}
    >
      {/* Thumbnail */}
      <div className="h-32 bg-gradient-to-br from-brand-50 to-indigo-100 flex items-center justify-center border-b border-gray-100">
        <FileText className="h-12 w-12 text-brand-300" aria-hidden="true" />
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
              className="flex-1 text-sm font-semibold text-gray-900 border border-brand-400 rounded px-1.5 py-0.5 focus:outline-none focus-visible:ring-1 focus-visible:ring-brand-500"
              aria-label="Rename document"
            />
            <button
              onClick={commitRename}
              className="text-green-600 hover:text-green-700 p-0.5 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              aria-label="Save name"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              onClick={cancelRename}
              className="text-gray-400 hover:text-gray-600 p-0.5 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              aria-label="Cancel rename"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <h3 className="text-sm font-semibold text-gray-900 truncate mb-1">
            <Link
              id={titleId}
              to={`/documents/${document.id}`}
              onClick={(e) => e.stopPropagation()}
              className="block truncate rounded-sm transition-colors group-hover:text-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
            >
              {document.title}
            </Link>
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
              onKeyDown={handleMenuKeyDown}
            >
              <button
                ref={menuButtonRef}
                onClick={() => setIsMenuOpen((p) => !p)}
                className="p-1 rounded-md text-gray-500 hover:text-gray-700 hover:bg-gray-100 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus-visible:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 transition-all"
                aria-label={`Document actions for ${document.title}`}
                aria-haspopup="menu"
                aria-expanded={isMenuOpen}
                aria-controls={isMenuOpen ? menuId : undefined}
              >
                <MoreVertical className="h-4 w-4" aria-hidden="true" />
              </button>

              {isMenuOpen && (
                <div
                  id={menuId}
                  role="menu"
                  aria-label={`Actions for ${document.title}`}
                  className="absolute right-0 mt-1 w-44 bg-white rounded-lg border border-gray-100 shadow-lg z-10 py-1 animate-in fade-in slide-in-from-top-1 duration-100"
                >
                  {canRenameDocument && (
                    <button
                      role="menuitem"
                      onClick={startRename}
                      className="flex items-center gap-2 w-full px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:bg-gray-50 transition-colors"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Rename
                    </button>
                  )}
                  {canShareDocument && (
                    <button
                      role="menuitem"
                      onClick={() => { onShare(document); setIsMenuOpen(false); }}
                      className="flex items-center gap-2 w-full px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:bg-gray-50 transition-colors"
                    >
                      <Share2 className="h-3.5 w-3.5" aria-hidden="true" /> Share
                    </button>
                  )}
                  {canDeleteDocument && (
                    <button
                      role="menuitem"
                      onClick={() => { onDelete(document.id); setIsMenuOpen(false); }}
                      className="flex items-center gap-2 w-full px-3 py-2 text-sm text-red-600 hover:bg-red-50 focus:outline-none focus-visible:bg-red-50 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
