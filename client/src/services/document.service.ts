import api from './api';
import { ApiResponse, Document, PaginatedResponse } from '@/types';

export const documentService = {
  /**
   * List all documents accessible to the current user.
   */
  async listDocuments(): Promise<Document[]> {
    const { data } = await api.get<PaginatedResponse<Document> | ApiResponse<Document[]>>(
      '/api/documents'
    );
    // Handle both paginated and simple array responses
    if ('data' in data && Array.isArray(data.data)) {
      return data.data as Document[];
    }
    return (data as PaginatedResponse<Document>).data;
  },

  /**
   * Create a new blank document.
   */
  async createDocument(title = 'Untitled Document'): Promise<Document> {
    const { data } = await api.post<ApiResponse<Document>>('/api/documents', {
      title,
    });
    return data.data;
  },

  /**
   * Get a single document by ID.
   */
  async getDocument(id: string): Promise<Document> {
    const { data } = await api.get<ApiResponse<{ document: Document }>>(`/api/documents/${id}`);
    return data.data.document;
  },

  /**
   * Update document fields (title, content, etc.).
   */
  async updateDocument(
    id: string,
    updates: Partial<Pick<Document, 'title' | 'content'>>
  ): Promise<Document> {
    const { data } = await api.patch<ApiResponse<{ document: Document }>>(
      `/api/documents/${id}`,
      updates
    );
    return data.data.document;
  },

  /**
   * Rename a document.
   */
  async renameDocument(id: string, title: string): Promise<Document> {
    const { data } = await api.patch<ApiResponse<{ document: Document }>>(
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
