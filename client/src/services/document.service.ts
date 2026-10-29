import api from './api';
import { ApiResponse, Document, Role } from '@/types';

interface DocumentListPayload {
  documents: Document[];
  count: number;
}

interface DocumentPayload {
  document: Document;
}

export const documentService = {
  /**
   * List all documents accessible to the current user.
   * The server returns { documents, count } and includes `userRole`.
   */
  async listDocuments(): Promise<Document[]> {
    const { data } = await api.get<ApiResponse<DocumentListPayload>>('/api/documents');
    return data.data.documents;
  },

  /**
   * Create a new blank document.
   */
  async createDocument(title = 'Untitled Document'): Promise<Document> {
    const { data } = await api.post<ApiResponse<DocumentPayload>>('/api/documents', {
      title,
    });
    return {
      ...data.data.document,
      userRole: data.data.document.userRole ?? Role.OWNER,
    };
  },

  /**
   * Get a single document by ID.
   */
  async getDocument(id: string): Promise<Document> {
    const { data } = await api.get<ApiResponse<DocumentPayload>>(`/api/documents/${id}`);
    return data.data.document;
  },

  /**
   * Update document metadata. Content is intentionally not writable here:
   * the Yjs document is the canonical source for editor content.
   */
  async updateDocument(
    id: string,
    updates: Partial<Pick<Document, 'title'>>
  ): Promise<Document> {
    const { data } = await api.patch<ApiResponse<DocumentPayload>>(
      `/api/documents/${id}`,
      updates
    );
    return data.data.document;
  },

  /**
   * Rename a document.
   */
  async renameDocument(id: string, title: string): Promise<Document> {
    const { data } = await api.patch<ApiResponse<DocumentPayload>>(
      `/api/documents/${id}`,
      { title }
    );
    return data.data.document;
  },

  /**
   * Delete a document by ID.
   */
  async deleteDocument(id: string): Promise<void> {
    await api.delete(`/api/documents/${id}`);
  },
};
