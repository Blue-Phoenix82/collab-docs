import { EditorContent } from '@tiptap/react';
import { Editor } from '@tiptap/react';
import { CloudOff, AlertCircle } from 'lucide-react';
import { Toolbar } from './Toolbar';
import { Spinner } from '@/components/UI/Spinner';

interface CollaborativeEditorProps {
  editor: Editor | null;
  isConnected: boolean;
  readOnly?: boolean;
  error?: string | null;
}

export function CollaborativeEditor({
  editor,
  isConnected,
  readOnly = false,
  error = null,
}: CollaborativeEditorProps) {
  if (!editor) {
    if (error) {
      return (
        <div className="flex-1 flex items-center justify-center min-h-[500px] p-4">
          <div
            className="w-full max-w-md rounded-xl border border-red-200 bg-red-50 p-5 text-center"
            role="alert"
          >
            <AlertCircle
              className="mx-auto mb-2 h-6 w-6 text-red-600"
              aria-hidden="true"
            />
            <p className="text-sm text-red-800">{error}</p>
            <button
              onClick={() => window.location.reload()}
              className="mt-3 rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2"
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }

    return (
      <div
        className="flex-1 flex items-center justify-center min-h-[500px]"
        role="status"
        aria-live="polite"
        aria-busy="true"
      >
        <div className="flex flex-col items-center gap-3 text-center px-4">
          <Spinner size="lg" />
          <p className="text-sm text-gray-500">
            {isConnected
              ? 'Loading editor…'
              : 'Connecting to collaboration server…'}
          </p>
          {!isConnected && (
            <p className="max-w-sm text-xs text-gray-400">
              The editor will become available when the connection is
              established. You can retry by reloading the page.
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Toolbar */}
      {!readOnly && <Toolbar editor={editor} />}

      {/* Offline banner */}
      {!isConnected && (
        <div
          className="bg-yellow-50 border-b border-yellow-200 px-4 py-2"
          role="status"
          aria-live="polite"
        >
          <p className="flex items-center justify-center gap-2 text-xs text-yellow-800 text-center">
            <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            You&apos;re offline. Changes are kept in this tab and will sync when
            you reconnect.
          </p>
        </div>
      )}

      {/* Editor content */}
      <div
        className={`flex-1 overflow-y-auto bg-white ${readOnly ? 'cursor-default' : ''}`}
        onClick={() => {
          if (!readOnly) editor.commands.focus();
        }}
      >
        <div className="max-w-4xl mx-auto py-8 px-4 min-h-full">
          <EditorContent
            editor={editor}
            className="min-h-[500px] [&_.ProseMirror]:outline-none"
          />
        </div>
      </div>
    </div>
  );
}
