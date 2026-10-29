/**
 * src/controllers/revision.controller.js
 * Document revision history handlers.
 */

import * as revisionService from '../services/revision.service.js';
import { successResponse } from '../utils/response.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * GET /api/documents/:id/revisions
 * List all revisions for a document (newest first).
 */
export const listRevisions = asyncHandler(async (req, res) => {
  const revisions = await revisionService.getRevisions(req.params.id, req.user.id);
  return successResponse(
    res,
    { revisions, count: revisions.length },
    'Revisions fetched successfully.',
  );
});

/**
 * GET /api/documents/:id/revisions/:revisionId
 * Get the full content of a specific revision.
 */
export const getRevision = asyncHandler(async (req, res) => {
  const revision = await revisionService.getRevisionById(
    req.params.id,
    req.params.revisionId,
    req.user.id,
  );
  return successResponse(res, { revision }, 'Revision fetched successfully.');
});

/**
 * POST /api/documents/:id/revisions/:revisionId/restore
 * Restore a revision into the live collaborative document.
 * Requires EDITOR or OWNER access (also enforced by route middleware).
 */
export const restoreRevision = asyncHandler(async (req, res) => {
  const result = await revisionService.restoreRevision(
    req.params.id,
    req.params.revisionId,
    req.user.id,
  );
  return successResponse(res, result, 'Revision restored successfully.');
});
