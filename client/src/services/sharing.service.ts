import api from './api';
import { ApiResponse, DocumentMember, Role } from '@/types';

export const sharingService = {
  /**
   * Get all members of a document.
   */
  async getMembers(documentId: string): Promise<DocumentMember[]> {
    const { data } = await api.get<ApiResponse<DocumentMember[]>>(
      `/api/documents/${documentId}/members`
    );
    return data.data;
  },

  /**
   * Add a new member to a document by email.
   */
  async addMember(
    documentId: string,
    email: string,
    role: Role
  ): Promise<DocumentMember> {
    const { data } = await api.post<ApiResponse<DocumentMember>>(
      `/api/documents/${documentId}/members`,
      { email, role }
    );
    return data.data;
  },

  /**
   * Update an existing member's role.
   */
  async updateMemberRole(
    documentId: string,
    userId: string,
    role: Role
  ): Promise<DocumentMember> {
    const { data } = await api.patch<ApiResponse<DocumentMember>>(
      `/api/documents/${documentId}/members/${userId}`,
      { role }
    );
    return data.data;
  },

  /**
   * Remove a member from a document.
   */
  async removeMember(documentId: string, userId: string): Promise<void> {
    await api.delete(`/api/documents/${documentId}/members/${userId}`);
  },
};
