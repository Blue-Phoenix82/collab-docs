import api from './api';
import { ApiResponse, DocumentMember, Role } from '@/types';

interface MemberListPayload {
  members: DocumentMember[];
  count: number;
}

interface MemberPayload {
  member: DocumentMember;
}

export const sharingService = {
  /**
   * Get all members of a document.
   */
  async getMembers(documentId: string): Promise<DocumentMember[]> {
    const { data } = await api.get<ApiResponse<MemberListPayload>>(
      `/api/documents/${documentId}/share`
    );
    return data.data.members;
  },

  /**
   * Add a new member to a document by email.
   */
  async addMember(
    documentId: string,
    email: string,
    role: Role
  ): Promise<DocumentMember> {
    const { data } = await api.post<ApiResponse<MemberPayload>>(
      `/api/documents/${documentId}/share`,
      { email, role }
    );
    return data.data.member;
  },

  /**
   * Update an existing member's role. `memberId` is the DocumentMember id.
   */
  async updateMemberRole(
    documentId: string,
    memberId: string,
    role: Role
  ): Promise<DocumentMember> {
    const { data } = await api.patch<ApiResponse<MemberPayload>>(
      `/api/documents/${documentId}/share/${memberId}`,
      { role }
    );
    return data.data.member;
  },

  /**
   * Remove a member from a document. `memberId` is the DocumentMember id.
   */
  async removeMember(documentId: string, memberId: string): Promise<void> {
    await api.delete(`/api/documents/${documentId}/share/${memberId}`);
  },
};
