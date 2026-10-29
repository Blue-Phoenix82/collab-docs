import { Document } from '@/types';
import { DocumentCard } from './DocumentCard';
import { FileText } from 'lucide-react';

interface DocumentListProps {
  documents: Document[];
  isLoading: boolean;
  emptyMessage?: string;
  onRename: (id: string, title: string) => Promise<boolean>;
  onDelete: (id: string) => void;
  onShare: (document: Document) => void;
}

function SkeletonCard() {
  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden animate-pulse">
      <div className="h-32 bg-gray-100" />
      <div className="p-4 space-y-2">
        <div className="h-4 bg-gray-200 rounded w-3/4" />
        <div className="h-3 bg-gray-100 rounded w-1/2" />
        <div className="flex items-center gap-2 mt-3">
          <div className="h-6 w-6 rounded-full bg-gray-200" />
          <div className="h-3 bg-gray-100 rounded w-24" />
        </div>
      </div>
    </div>
  );
}

export function DocumentList({
  documents,
  isLoading,
  emptyMessage = 'No documents yet.',
  onRename,
  onDelete,
  onShare,
}: DocumentListProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <SkeletonCard key={i} />
        ))}
      </div>
    );
  }

  if (documents.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="bg-gray-100 p-4 rounded-full mb-4">
          <FileText className="h-8 w-8 text-gray-400" />
        </div>
        <p className="text-gray-500 text-sm font-medium">{emptyMessage}</p>
        <p className="text-gray-400 text-xs mt-1">
          Create a new document to get started.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
      {documents.map((doc) => (
        <DocumentCard
          key={doc.id}
          document={doc}
          onRename={onRename}
          onDelete={onDelete}
          onShare={onShare}
        />
      ))}
    </div>
  );
}
