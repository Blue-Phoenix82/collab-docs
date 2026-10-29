import { EditorContent } from '@tiptap/react';
import { Editor } from '@tiptap/react';
import { Toolbar } from './Toolbar';
import { Spinner } from '@/components/UI/Spinner';

interface CollaborativeEditorProps {
  editor: Editor | null;
  isConnected: boolean;
  readOnly?: boolean;
}

export function CollaborativeEditor({
  editor,
  isConnected,
  readOnly = false,
}: CollaborativeEditorProps) {
  if (!editor) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[500px]">
        <div className="flex flex-col items-center gap-3 text-center">
          <Spinner size="lg" />
          <p className="text-sm text-gray-500">
            {isConnected ? 'Loading editor…' : 'Connecting to collaboration server…'}
          </p>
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
        <div className="bg-yellow-50 border-b border-yellow-200 px-4 py-2">
          <p className="text-xs text-yellow-700 text-center">
            ⚠️ You're offline. Changes will sync when you reconnect.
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
