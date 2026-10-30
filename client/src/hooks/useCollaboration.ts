/**
 * useCollaboration.ts
 *
 * Sets up Y.js collaborative editing over Socket.IO.
 * The approach:
 *   1. Create a Y.Doc
 *   2. Connect to Socket.IO (via socket.service)
 *   3. Join the document room → receive full yjs-initial-state
 *   4. Apply incoming yjs-update events to local Y.Doc
 *   5. Observe local Y.Doc changes → emit yjs-update to server (which relays to peers)
 *   6. Track presence via presence-update events
 *   7. Wire Y.Doc into TipTap via @tiptap/extension-collaboration
 *
 * This avoids the y-websocket/y-socket.io dependency entirely and implements
 * the sync protocol directly over Socket.IO, matching the backend exactly.
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import * as Y from 'yjs';
import { useEditor, Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCursor from '@tiptap/extension-collaboration-cursor';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import { useAuth } from '@/hooks/useAuth';
import { useAuthStore } from '@/store/authStore';
import { getUserColor } from '@/utils/colors';
import { SaveStatus } from '@/types';
import { connectSocket, getSocket } from '@/services/socket.service';

interface ConnectedUser {
  id: string;
  name: string;
  color: string;
}

interface UseCollaborationReturn {
  editor: Editor | null;
  isConnected: boolean;
  connectedUsers: ConnectedUser[];
  saveStatus: SaveStatus;
  connectionError: string | null;
  setSaveStatus: (status: SaveStatus) => void;
  manualSave: () => void;
}

export function useCollaboration(
  documentId: string,
  readOnly = false
): UseCollaborationReturn {
  const { user } = useAuth();
  const accessToken = useAuthStore((s) => s.accessToken);

  const ydocRef = useRef<Y.Doc | null>(null);
  const joinedRef = useRef(false);
  const accessTokenRef = useRef(accessToken);
  const [ydocReady, setYdocReady] = useState(false);

  const [isConnected, setIsConnected] = useState(false);
  const [connectedUsers, setConnectedUsers] = useState<ConnectedUser[]>([]);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [connectionError, setConnectionError] = useState<string | null>(null);

  // Keep socket authentication current without restarting the Y.Doc lifecycle.
  useEffect(() => {
    accessTokenRef.current = accessToken;
    if (accessToken && user) connectSocket(accessToken);
  }, [accessToken, user]);

  const hasAccessToken = Boolean(accessToken);

  // ─── Initialize Y.Doc + Socket.IO sync ─────────────────────────────────────
  useEffect(() => {
    if (!documentId || !user || !accessTokenRef.current) return;

    // 1. Create Y.Doc
    const ydoc = new Y.Doc();
    ydocRef.current = ydoc;

    // 2. Connect Socket.IO
    const socket = connectSocket(accessTokenRef.current);

    // 3. Socket connection state
    function onConnect() {
      setIsConnected(true);
      setConnectionError(null);
      setSaveStatus('saved');
      joinedRef.current = false;

      // Exchange state vectors: the server replies with only the updates this
      // client is missing, then we upload any local/offline state it lacks.
      socket.emit('join-document', {
        docId: documentId,
        stateVector: Y.encodeStateVector(ydoc),
      });
    }

    function onDisconnect() {
      joinedRef.current = false;
      setIsConnected(false);
      setSaveStatus('offline');
    }

    // 4. Receive the missing Y.Doc state and the server's state vector
    function onInitialState({
      update,
      stateVector,
    }: {
      docId: string;
      update: ArrayBuffer | Uint8Array;
      stateVector?: ArrayBuffer | Uint8Array;
    }) {
      Y.applyUpdate(ydoc, new Uint8Array(update), 'remote');
      joinedRef.current = true;
      setYdocReady(true);

      if (stateVector) {
        const missingLocal = Y.encodeStateAsUpdate(ydoc, new Uint8Array(stateVector));
        // An empty Yjs update is two bytes; avoid sending it.
        if (missingLocal.length > 2) {
          setSaveStatus('saving');
          socket.emit('yjs-update', { docId: documentId, update: missingLocal });
        }
      }
    }

    // 5. Receive incremental updates from peers (relayed by server)
    function onYjsUpdate({ update }: { docId: string; update: ArrayBuffer | Uint8Array }) {
      Y.applyUpdate(ydoc, new Uint8Array(update), 'remote');
    }

    // 6. Presence updates
    function onPresenceUpdate({ users }: { docId: string; users: ConnectedUser[] }) {
      setConnectedUsers(users);
    }

    // 7. Save confirmation
    function onDocumentSaved() {
      setSaveStatus('saved');
    }

    // 8. Server-originated revision restore
    function onDocumentRestored({
      update,
    }: {
      docId: string;
      update: ArrayBuffer | Uint8Array;
    }) {
      Y.applyUpdate(ydoc, new Uint8Array(update), 'remote');
      setSaveStatus('saved');
    }

    function onError({ message, code }: { message: string; code?: string }) {
      console.warn('[Collaboration] Server error:', message);
      if (code === 'ACCESS_DENIED' || code === 'FORBIDDEN') {
        setConnectionError(
          'You no longer have access to this collaboration session. Reload the page to try again.'
        );
      }
      if (
        code === 'SAVE_FAILED' ||
        code === 'FORBIDDEN' ||
        code === 'RATE_LIMITED' ||
        code === 'ACCESS_DENIED'
      ) {
        setSaveStatus('error');
      }
    }

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('yjs-initial-state', onInitialState);
    socket.on('yjs-update', onYjsUpdate);
    socket.on('presence-update', onPresenceUpdate);
    socket.on('document-saved', onDocumentSaved);
    socket.on('document-restored', onDocumentRestored);
    socket.on('error', onError);

    // If already connected, join immediately
    if (socket.connected) {
      onConnect();
    }

    // 8. Observe local Y.Doc changes → emit to server
    function onYDocUpdate(update: Uint8Array, origin: unknown) {
      // Don't re-emit updates that came FROM the server (origin = 'remote').
      if (origin === 'remote') return;

      // Offline/not-yet-joined changes are uploaded by the state-vector sync
      // step after reconnecting, so don't send them into a closed room.
      if (!socket.connected || !joinedRef.current) return;

      socket.emit('yjs-update', { docId: documentId, update });
      setSaveStatus('saving');
    }

    ydoc.on('update', onYDocUpdate);

    return () => {
      joinedRef.current = false;
      socket.emit('leave-document', documentId);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('yjs-initial-state', onInitialState);
      socket.off('yjs-update', onYjsUpdate);
      socket.off('presence-update', onPresenceUpdate);
      socket.off('document-saved', onDocumentSaved);
      socket.off('document-restored', onDocumentRestored);
      socket.off('error', onError);
      ydoc.off('update', onYDocUpdate);
      ydoc.destroy();
      ydocRef.current = null;
      setYdocReady(false);
      setIsConnected(false);
      setConnectionError(null);
      setConnectedUsers([]);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId, user?.id, hasAccessToken]);

  // ─── TipTap editor (initialized once Y.Doc is ready) ───────────────────────
  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({
          // Disable built-in history — Y.js handles undo/redo (UndoManager)
          history: false,
        }),
        Underline,
        Link.configure({
          openOnClick: false,
          HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' },
        }),
        Placeholder.configure({
          placeholder: 'Start writing…',
        }),
        // Y.js collaboration extensions (only when ydoc is ready)
        ...(ydocRef.current
          ? [
              Collaboration.configure({ document: ydocRef.current, field: 'content' }),
              CollaborationCursor.configure({
                // Provider-like object that implements awareness interface
                provider: {
                  awareness: {
                    getStates: () => new Map(),
                    on: () => {},
                    off: () => {},
                    setLocalStateField: () => {},
                    localClientID: 0,
                  },
                },
                user: user
                  ? { name: user.name, color: getUserColor(user.name) }
                  : { name: 'Anonymous', color: '#6366f1' },
              }),
            ]
          : []),
      ],
      editable: !readOnly,
      editorProps: {
        attributes: {
          class:
            'prose prose-sm sm:prose lg:prose-lg xl:prose-xl mx-auto focus:outline-none min-h-[500px] px-4 py-4',
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-label': 'Document content',
        },
      },
      onUpdate: () => {
        // While the socket is down the local Yjs change is queued client-side;
        // report the offline state rather than a transient "saving" state.
        setSaveStatus(getSocket()?.connected ? 'saving' : 'offline');
      },
    },
    // Re-create editor once Y.Doc initializes (ydocReady changes true→false would unmount)
    [ydocReady]
  );

  // Role changes can arrive after the editor is created (for example when the
  // document metadata finishes loading), so keep TipTap's editable flag in sync.
  useEffect(() => {
    editor?.setEditable(!readOnly);
  }, [editor, readOnly]);

  const memoSetSaveStatus = useCallback((status: SaveStatus) => {
    setSaveStatus(status);
  }, []);

  const manualSave = useCallback(() => {
    const socket = getSocket();
    if (socket?.connected) {
      socket.emit('document-save', { docId: documentId });
      setSaveStatus('saving');
    }
  }, [documentId]);

  return {
    editor: ydocReady ? editor : null,
    isConnected,
    connectedUsers,
    saveStatus,
    connectionError,
    setSaveStatus: memoSetSaveStatus,
    manualSave,
  };
}
