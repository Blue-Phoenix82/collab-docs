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
  const revision = await revisionService.getRevisionById(req.params.revisionId, req.user.id);
  return successResponse(res, { revision }, 'Revision fetched successfully.');
});
