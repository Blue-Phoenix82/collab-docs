import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useDocument } from '@/hooks/useDocument';
import { Spinner } from '@/components/UI/Spinner';

interface CreateDocumentButtonProps {
  className?: string;
}

export function CreateDocumentButton({ className = '' }: CreateDocumentButtonProps) {
  const navigate = useNavigate();
  const { createDocument } = useDocument();
  const [isCreating, setIsCreating] = useState(false);

  async function handleCreate() {
    setIsCreating(true);
    try {
      const doc = await createDocument();
      if (doc) {
        navigate(`/documents/${doc.id}`);
      }
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <button
      onClick={handleCreate}
      disabled={isCreating}
      className={`flex items-center gap-2 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-400 text-white font-semibold px-4 py-2.5 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 text-sm ${className}`}
    >
      {isCreating ? (
        <Spinner size="sm" className="border-white border-t-white/30" />
      ) : (
        <Plus className="h-4 w-4" />
      )}
      {isCreating ? 'Creating…' : 'New Document'}
    </button>
  );
}
