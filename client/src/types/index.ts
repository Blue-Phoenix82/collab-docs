// ─── Enums ────────────────────────────────────────────────────────────────────

export enum Role {
  OWNER  = 'OWNER',
  EDITOR = 'EDITOR',
  VIEWER = 'VIEWER',
}

// ─── Core entities ────────────────────────────────────────────────────────────

export interface User {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Document {
  id: string;
  title: string;
  content?: string;
  ownerId: string;
  owner: Pick<User, 'id' | 'name' | 'email'>;
  /** Resolved by the server for the requesting user. */
  userRole?: Role;
  members?: DocumentMember[];
  createdAt: string;
  updatedAt: string;
}

export interface DocumentMember {
  /** DocumentMember id, used for role changes and removal. */
  id: string;
  role: Role;
  user: Pick<User, 'id' | 'name' | 'email'>;
  createdAt?: string;
}

export interface DocumentRevision {
  id: string;
  /** Document-scoped, monotonically increasing revision number. */
  version: number;
  /** Document title at the time this snapshot was taken. */
  title: string;
  /** Present on revision detail responses. */
  documentId?: string;
  /** Present on revision detail responses; list responses omit it. */
  content?: string;
  author: Pick<User, 'id' | 'name' | 'email'>;
  createdAt: string;
}

export interface RevisionRestoreResult {
  revision: DocumentRevision;
  document: Pick<Document, 'id' | 'title' | 'content' | 'updatedAt'>;
}

// ─── API response wrappers ────────────────────────────────────────────────────

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

export interface PaginatedResponse<T> {
  success: boolean;
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// ─── Auth types ───────────────────────────────────────────────────────────────

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface RegisterCredentials {
  name: string;
  email: string;
  password: string;
}

// ─── Socket event types ───────────────────────────────────────────────────────

export interface SocketUser {
  id: string;
  name: string;
  color: string;
  documentId: string;
}

export interface SocketPresenceEvent {
  users: SocketUser[];
}

export interface SocketDocumentUpdatedEvent {
  documentId: string;
  title?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface SocketErrorEvent {
  message: string;
  code?: string;
}

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error' | 'offline';
