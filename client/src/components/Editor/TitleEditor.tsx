import { useState, useRef, KeyboardEvent, useEffect } from 'react';
import { Pencil, Loader2 } from 'lucide-react';

interface TitleEditorProps {
  title: string;
  onSave: (newTitle: string) => Promise<void>;
  readOnly?: boolean;
}

export function TitleEditor({ title, onSave, readOnly = false }: TitleEditorProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [value,     setValue]     = useState(title);
  const [isSaving,  setIsSaving]  = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Sync external title changes
  useEffect(() => {
    if (!isEditing) setValue(title);
  }, [title, isEditing]);

  function startEdit() {
    if (readOnly) return;
    setValue(title);
    setIsEditing(true);
  }

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditing]);

  async function commit() {
    const trimmed = value.trim() || 'Untitled Document';
    setIsEditing(false);
    if (trimmed === title) return;

    setIsSaving(true);
    try {
      await onSave(trimmed);
    } finally {
      setIsSaving(false);
    }
  }

  function handleKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter')  { e.preventDefault(); commit(); }
    if (e.key === 'Escape') { setValue(title); setIsEditing(false); }
  }

  if (isEditing) {
    return (
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={handleKey}
        className="text-xl font-bold text-gray-900 bg-transparent border-b-2 border-brand-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 w-full min-w-0 max-w-lg"
        aria-label="Document title"
        maxLength={500}
      />
    );
  }

  if (readOnly) {
    return (
      <h1 className="flex min-w-0 max-w-lg items-center gap-2 truncate text-xl font-bold text-gray-900">
        <span className="min-w-0 truncate">{title || 'Untitled Document'}</span>
      </h1>
    );
  }

  return (
    <button
      onClick={startEdit}
      disabled={isSaving}
      aria-busy={isSaving}
      className="group flex w-full min-w-0 max-w-lg items-center gap-2 truncate rounded-sm text-xl font-bold text-gray-900 transition-colors hover:text-brand-700 cursor-text focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
      aria-label={`Document title: ${title}. Click to rename.`}
      title="Click to rename"
    >
      <span className="min-w-0 truncate">{title || 'Untitled Document'}</span>
      {isSaving ? (
        <Loader2 className="h-4 w-4 text-gray-400 animate-spin shrink-0" aria-hidden="true" />
      ) : (
        <Pencil className="h-4 w-4 text-gray-300 group-hover:text-brand-400 shrink-0 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-all" aria-hidden="true" />
      )}
    </button>
  );
}
