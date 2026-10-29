import api from './api';
import {
  ApiResponse,
  DocumentRevision,
  RevisionRestoreResult,
} from '@/types';

interface RevisionListPayload {
  revisions: DocumentRevision[];
  count: number;
}

interface RevisionPayload {
  revision: DocumentRevision;
}

export const revisionService = {
  /**
   * Get all revisions for a document (most recent first).
   */
  async getRevisions(documentId: string): Promise<DocumentRevision[]> {
    const { data } = await api.get<ApiResponse<RevisionListPayload>>(
      `/api/documents/${documentId}/revisions`
    );
    return data.data.revisions;
  },

  /**
   * Get the content of a specific revision.
   */
  async getRevision(
    documentId: string,
    revisionId: string
  ): Promise<DocumentRevision> {
    const { data } = await api.get<ApiResponse<RevisionPayload>>(
      `/api/documents/${documentId}/revisions/${revisionId}`
    );
    return data.data.revision;
  },

  /**
   * Restore a revision into the live collaborative document.
   */
  async restoreRevision(
    documentId: string,
    revisionId: string
  ): Promise<RevisionRestoreResult> {
    const { data } = await api.post<ApiResponse<RevisionRestoreResult>>(
      `/api/documents/${documentId}/revisions/${revisionId}/restore`
    );
    return data.data;
  },
};
