/**
 * src/routes/revision.routes.js
 * Document revision history routes.
 * Mounted at /api/documents with mergeParams: true.
 */

import { Router } from 'express';
import { listRevisions, getRevision } from '../controllers/revision.controller.js';
import { authenticate } from '../middleware/authenticate.js';

const router = Router({ mergeParams: true });

router.use(authenticate);

/**
 * @route   GET /api/documents/:id/revisions
 * @desc    List all revisions for a document
 * @access  Private (VIEWER+ access)
 */
router.get('/', listRevisions);

/**
 * @route   GET /api/documents/:id/revisions/:revisionId
 * @desc    Get the full content of a specific revision
 * @access  Private (VIEWER+ access)
 */
router.get('/:revisionId', getRevision);

export default router;
