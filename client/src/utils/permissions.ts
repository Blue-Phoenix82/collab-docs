import { Role } from '@/types';

/**
 * Returns true if the given role can edit document content.
 * OWNER and EDITOR can edit; VIEWER cannot.
 */
export function canEdit(role: Role | undefined | null): boolean {
  return role === Role.OWNER || role === Role.EDITOR;
}

/**
 * Returns true if the given role can manage sharing (invite / remove members).
 * Only OWNER can share.
 */
export function canShare(role: Role | undefined | null): boolean {
  return role === Role.OWNER;
}

/**
 * Returns true if the given role can delete the document.
 * Only OWNER can delete.
 */
export function canDelete(role: Role | undefined | null): boolean {
  return role === Role.OWNER;
}

/**
 * Returns true if the given role can rename the document.
 * OWNER and EDITOR can rename.
 */
export function canRename(role: Role | undefined | null): boolean {
  return role === Role.OWNER || role === Role.EDITOR;
}

/**
 * Returns a human-readable label for a role.
 */
export function roleLabel(role: Role): string {
  switch (role) {
    case Role.OWNER:  return 'Owner';
    case Role.EDITOR: return 'Editor';
    case Role.VIEWER: return 'Viewer';
    default:          return role;
  }
}
