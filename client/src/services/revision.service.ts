import api from './api';
import { ApiResponse, DocumentRevision, PaginatedResponse } from '@/types';

export const revisionService = {
  /**
   * Get all revisions for a document (most recent first).
   */
  async getRevisions(documentId: string): Promise<DocumentRevision[]> {
    const { data } = await api.get<
      PaginatedResponse<DocumentRevision> | ApiResponse<DocumentRevision[]>
    >(`/api/documents/${documentId}/revisions`);

    if ('data' in data && Array.isArray(data.data)) {
      return data.data as DocumentRevision[];
    }
    return (data as PaginatedResponse<DocumentRevision>).data;
  },

  /**
   * Get the content of a specific revision.
   */
  async getRevision(
    documentId: string,
    revisionId: string
  ): Promise<DocumentRevision> {
    const { data } = await api.get<ApiResponse<DocumentRevision>>(
      `/api/documents/${documentId}/revisions/${revisionId}`
    );
    return data.data;
  },
};
