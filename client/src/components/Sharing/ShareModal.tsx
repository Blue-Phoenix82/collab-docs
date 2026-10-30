import { useState, useEffect, FormEvent } from 'react';
import { Link2, UserPlus, Crown } from 'lucide-react';
import toast from 'react-hot-toast';
import { Document, DocumentMember, Role } from '@/types';
import { sharingService } from '@/services/sharing.service';
import { useAuth } from '@/hooks/useAuth';
import { Modal } from '@/components/UI/Modal';
import { MemberList } from './MemberList';
import { Avatar } from '@/components/UI/Avatar';
import { Spinner } from '@/components/UI/Spinner';

interface ShareModalProps {
  document: Document;
  onClose: () => void;
}

export function ShareModal({ document, onClose }: ShareModalProps) {
  const { user } = useAuth();

  const [members,      setMembers]      = useState<DocumentMember[]>([]);
  const [isLoading,    setIsLoading]    = useState(true);
  const [loadError,    setLoadError]    = useState<string | null>(null);
  const [reloadKey,    setReloadKey]    = useState(0);
  const [email,        setEmail]        = useState('');
  const [role,         setRole]         = useState<Role>(Role.EDITOR);
  const [isAdding,     setIsAdding]     = useState(false);
  const [copyDone,     setCopyDone]     = useState(false);

  const isOwner = document.userRole
    ? document.userRole === Role.OWNER
    : document.ownerId === user?.id;

  // ─── Load members ─────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setIsLoading(true);
      setLoadError(null);
      try {
        const data = await sharingService.getMembers(document.id);
        if (!cancelled) setMembers(data);
      } catch {
        if (!cancelled) {
          setLoadError('Failed to load members. Check your connection and try again.');
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [document.id, reloadKey]);

  // ─── Add member ───────────────────────────────────────────────────────────
  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail) return;

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      toast.error('Please enter a valid email address.');
      return;
    }

    setIsAdding(true);
    try {
      const newMember = await sharingService.addMember(document.id, trimmedEmail, role);
      setMembers((prev) => {
        const exists = prev.some((member) => member.id === newMember.id);
        return exists
          ? prev.map((member) => (member.id === newMember.id ? newMember : member))
          : [...prev, newMember];
      });
      setEmail('');
      toast.success(`${trimmedEmail} has been invited as ${role.toLowerCase()}.`);
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? 'Failed to add member.';
      toast.error(message);
    } finally {
      setIsAdding(false);
    }
  }

  // ─── Change role ──────────────────────────────────────────────────────────
  async function handleRoleChange(memberId: string, newRole: Role) {
    const prev = members;
    setMembers((current) =>
      current.map((member) =>
        member.id === memberId ? { ...member, role: newRole } : member
      )
    );
    try {
      await sharingService.updateMemberRole(document.id, memberId, newRole);
      toast.success('Role updated.');
    } catch {
      setMembers(prev);
      toast.error('Failed to update role.');
    }
  }

  // ─── Remove member ────────────────────────────────────────────────────────
  async function handleRemove(memberId: string) {
    const prev = members;
    setMembers((current) => current.filter((member) => member.id !== memberId));
    try {
      await sharingService.removeMember(document.id, memberId);
      toast.success('Member removed.');
    } catch {
      setMembers(prev);
      toast.error('Failed to remove member.');
    }
  }

  // ─── Copy link ────────────────────────────────────────────────────────────
  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(window.location.origin + `/documents/${document.id}`);
      setCopyDone(true);
      toast.success('Link copied to clipboard!');
      setTimeout(() => setCopyDone(false), 2000);
    } catch {
      toast.error('Failed to copy link.');
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Share "${document.title}"`}
      maxWidth="md"
    >
      <div className="space-y-5">
        {/* Add member form (owner only) */}
        {isOwner && (
          <form onSubmit={handleAdd} className="space-y-2">
            <label
              htmlFor="invite-email"
              className="block text-sm font-medium text-gray-700"
            >
              Invite by email
            </label>
            <div className="flex gap-2">
              <input
                id="invite-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="colleague@example.com"
                className="flex-1 min-w-0 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:border-transparent"
                aria-label="Invite email"
              />
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
                className="px-2 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                aria-label="Select role"
              >
                <option value={Role.EDITOR}>Editor</option>
                <option value={Role.VIEWER}>Viewer</option>
              </select>
              <button
                type="submit"
                disabled={isAdding || !email.trim()}
                aria-busy={isAdding}
                className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium bg-brand-600 hover:bg-brand-700 disabled:bg-brand-400 text-white rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
              >
                {isAdding ? (
                  <Spinner size="sm" className="border-white border-t-white/30" />
                ) : (
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                )}
                Invite
              </button>
            </div>
          </form>
        )}

        {/* Members list */}
        <div aria-busy={isLoading}>
          <h3
            id="share-members-heading"
            className="text-sm font-medium text-gray-700 mb-2"
          >
            People with access
          </h3>

          {/* The owner is not a DocumentMember row, so show them explicitly. */}
          <div className="flex items-center gap-3 p-2 rounded-lg bg-gray-50 mb-2">
            <Avatar name={document.owner.name} size="md" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900 truncate">
                {document.owner.name}
                {document.owner.id === user?.id && (
                  <span className="ml-1.5 text-xs text-gray-400">(you)</span>
                )}
              </p>
              <p className="text-xs text-gray-500 truncate">{document.owner.email}</p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border font-medium bg-yellow-50 text-yellow-700 border-yellow-200">
              <Crown className="h-3 w-3" aria-hidden="true" />
              Owner
            </span>
          </div>

          {isLoading ? (
            <div
              className="flex justify-center py-6"
              role="status"
              aria-live="polite"
            >
              <Spinner size="md" />
              <span className="sr-only">Loading members…</span>
            </div>
          ) : loadError ? (
            <div className="py-4 text-center" role="alert">
              <p className="text-sm text-gray-600">{loadError}</p>
              <button
                onClick={() => setReloadKey((key) => key + 1)}
                className="mt-2 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
              >
                Try again
              </button>
            </div>
          ) : (
            <MemberList
              members={members}
              currentUserId={user?.id}
              isOwner={isOwner}
              onRoleChange={handleRoleChange}
              onRemove={handleRemove}
            />
          )}
        </div>

        {/* Copy link */}
        <div className="pt-3 border-t border-gray-100">
          <button
            onClick={handleCopyLink}
            className="flex items-center gap-2 text-sm text-brand-600 hover:text-brand-700 font-medium transition-colors rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
          >
            <Link2 className="h-4 w-4" aria-hidden="true" />
            <span aria-live="polite">
              {copyDone ? 'Link copied!' : 'Copy document link'}
            </span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
