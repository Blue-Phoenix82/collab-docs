import { useState, useEffect, FormEvent } from 'react';
import { Link2, UserPlus } from 'lucide-react';
import toast from 'react-hot-toast';
import { Document, DocumentMember, Role } from '@/types';
import { sharingService } from '@/services/sharing.service';
import { useAuth } from '@/hooks/useAuth';
import { Modal } from '@/components/UI/Modal';
import { MemberList } from './MemberList';
import { Spinner } from '@/components/UI/Spinner';

interface ShareModalProps {
  document: Document;
  onClose: () => void;
}

export function ShareModal({ document, onClose }: ShareModalProps) {
  const { user } = useAuth();

  const [members,      setMembers]      = useState<DocumentMember[]>([]);
  const [isLoading,    setIsLoading]    = useState(true);
  const [email,        setEmail]        = useState('');
  const [role,         setRole]         = useState<Role>(Role.EDITOR);
  const [isAdding,     setIsAdding]     = useState(false);
  const [copyDone,     setCopyDone]     = useState(false);

  const isOwner = document.ownerId === user?.id;

  // ─── Load members ─────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setIsLoading(true);
      try {
        const data = await sharingService.getMembers(document.id);
        if (!cancelled) setMembers(data);
      } catch {
        toast.error('Failed to load members.');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [document.id]);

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
      setMembers((prev) => [...prev, newMember]);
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
  async function handleRoleChange(userId: string, newRole: Role) {
    const prev = members;
    setMembers((m) =>
      m.map((mb) => (mb.userId === userId ? { ...mb, role: newRole } : mb))
    );
    try {
      await sharingService.updateMemberRole(document.id, userId, newRole);
      toast.success('Role updated.');
    } catch {
      setMembers(prev);
      toast.error('Failed to update role.');
    }
  }

  // ─── Remove member ────────────────────────────────────────────────────────
  async function handleRemove(userId: string) {
    const prev = members;
    setMembers((m) => m.filter((mb) => mb.userId !== userId));
    try {
      await sharingService.removeMember(document.id, userId);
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
            <label className="block text-sm font-medium text-gray-700">
              Invite by email
            </label>
            <div className="flex gap-2">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="colleague@example.com"
                className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                aria-label="Invite email"
              />
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
                className="px-2 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                aria-label="Select role"
              >
                <option value={Role.EDITOR}>Editor</option>
                <option value={Role.VIEWER}>Viewer</option>
              </select>
              <button
                type="submit"
                disabled={isAdding || !email.trim()}
                className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium bg-brand-600 hover:bg-brand-700 disabled:bg-brand-400 text-white rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                {isAdding ? (
                  <Spinner size="sm" className="border-white border-t-white/30" />
                ) : (
                  <UserPlus className="h-4 w-4" />
                )}
                Invite
              </button>
            </div>
          </form>
        )}

        {/* Members list */}
        <div>
          <h3 className="text-sm font-medium text-gray-700 mb-2">
            People with access
          </h3>
          {isLoading ? (
            <div className="flex justify-center py-6">
              <Spinner size="md" />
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
            className="flex items-center gap-2 text-sm text-brand-600 hover:text-brand-700 font-medium transition-colors"
          >
            <Link2 className="h-4 w-4" />
            {copyDone ? 'Link copied!' : 'Copy document link'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
