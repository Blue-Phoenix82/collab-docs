import { useCallback, useEffect } from 'react';
import toast from 'react-hot-toast';
import { useDocumentStore } from '@/store/documentStore';
import { documentService } from '@/services/document.service';
import { Document } from '@/types';

/**
 * Hook for managing the document list on the Dashboard.
 * Fetches documents on mount and exposes CRUD actions with
 * optimistic updates and error handling.
 */
export function useDocument() {
  const {
    documents,
    isLoading,
    error,
    setDocuments,
    addDocument,
    updateDocument,
    removeDocument,
    setLoading,
    setError,
  } = useDocumentStore();

  // ─── Fetch on mount ────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;

    async function fetchDocuments() {
      setLoading(true);
      try {
        const docs = await documentService.listDocuments();
        if (!cancelled) setDocuments(docs);
      } catch (err) {
        if (!cancelled) {
          const msg = 'Failed to load documents.';
          setError(msg);
          toast.error(msg);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchDocuments();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Create ────────────────────────────────────────────────────────────────
  const createDocument = useCallback(
    async (title = 'Untitled Document'): Promise<Document | null> => {
      try {
        const doc = await documentService.createDocument(title);
        addDocument(doc);
        toast.success('Document created!');
        return doc;
      } catch {
        toast.error('Failed to create document.');
        return null;
      }
    },
    [addDocument]
  );

  // ─── Rename ────────────────────────────────────────────────────────────────
  const renameDocument = useCallback(
    async (id: string, title: string): Promise<boolean> => {
      // Optimistic update
      updateDocument(id, { title });
      try {
        await documentService.renameDocument(id, title);
        return true;
      } catch {
        // Rollback is complex without old value; just show error
        toast.error('Failed to rename document.');
        return false;
      }
    },
    [updateDocument]
  );

  // ─── Delete ────────────────────────────────────────────────────────────────
  const deleteDocument = useCallback(
    async (id: string): Promise<boolean> => {
      // Optimistic remove
      const snapshot = useDocumentStore.getState().documents;
      removeDocument(id);

      try {
        await documentService.deleteDocument(id);
        toast.success('Document deleted.');
        return true;
      } catch {
        // Rollback
        setDocuments(snapshot);
        toast.error('Failed to delete document.');
        return false;
      }
    },
    [removeDocument, setDocuments]
  );

  // ─── Refresh ───────────────────────────────────────────────────────────────
  const refreshDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const docs = await documentService.listDocuments();
      setDocuments(docs);
    } catch {
      toast.error('Failed to refresh documents.');
    } finally {
      setLoading(false);
    }
  }, [setDocuments, setLoading]);

  return {
    documents,
    isLoading,
    error,
    createDocument,
    renameDocument,
    deleteDocument,
    refreshDocuments,
  };
}
