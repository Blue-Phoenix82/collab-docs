/**
 * src/services/revision-snapshot.service.js
 * Shared helpers for creating revision snapshots.
 *
 * A revision always stores:
 * - a document-scoped version allocated from Document.revisionVersion,
 * - the document title at snapshot time,
 * - sanitized plain text for previews,
 * - an optional canonical Yjs state for exact rich-text restore,
 * - the author who produced the snapshot.
 */

import { sanitizeRevisionContent, sanitizeTitle } from '../utils/sanitizeContent.js';

export const REVISION_LIST_SELECT = {
  id: true,
  version: true,
  title: true,
  createdAt: true,
  author: { select: { id: true, name: true, email: true } },
};

export const REVISION_DETAIL_SELECT = {
  id: true,
  documentId: true,
  version: true,
  title: true,
  content: true,
  createdAt: true,
  author: { select: { id: true, name: true, email: true } },
};

/**
 * Build the Prisma data object for a revision row.
 * Content and title are sanitized here so every write path shares one rule.
 *
 * @param {{
 *   documentId: string,
 *   version: number,
 *   title: string,
 *   content: string,
 *   yjsState?: Uint8Array | Buffer | null,
 *   authorId: string,
 * }} snapshot
 */
export function buildRevisionData({
  documentId,
  version,
  title,
  content,
  yjsState = null,
  authorId,
}) {
  return {
    documentId,
    version,
    title: sanitizeTitle(title),
    content: sanitizeRevisionContent(content),
    yjsState: yjsState ? Buffer.from(yjsState) : null,
    createdBy: authorId,
  };
}

/**
 * Create a revision and advance the document's revision counter atomically.
 * Intended for direct/internal snapshots. Collaboration flushes combine this
 * counter update with their document-state update in one transaction.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {{
 *   documentId: string,
 *   content: string,
 *   yjsState?: Uint8Array | Buffer | null,
 *   authorId: string,
 * }} snapshot
 */
export async function createRevisionInTransaction(
  tx,
  { documentId, content, yjsState = null, authorId },
) {
  const document = await tx.document.update({
    where: { id: documentId },
    data: { revisionVersion: { increment: 1 } },
    select: { revisionVersion: true, title: true },
  });

  return tx.documentRevision.create({
    data: buildRevisionData({
      documentId,
      version: document.revisionVersion,
      title: document.title,
      content,
      yjsState,
      authorId,
    }),
    select: REVISION_DETAIL_SELECT,
  });
}
