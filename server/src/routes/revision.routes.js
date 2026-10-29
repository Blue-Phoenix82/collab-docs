/**
 * src/routes/revision.routes.js
 * Document revision history routes.
 * Mounted at /api/documents with mergeParams: true.
 */

import { Router } from 'express';
import {
  listRevisions,
  getRevision,
  restoreRevision,
} from '../controllers/revision.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireDocumentAccess } from '../middleware/authorize.js';

const router = Router({ mergeParams: true });

router.use(authenticate);

/**
 * @route   GET /api/documents/:id/revisions
 * @desc    List all revisions for a document
 * @access  Private (VIEWER+ access)
 */
router.get('/', requireDocumentAccess('VIEWER'), listRevisions);

/**
 * @route   GET /api/documents/:id/revisions/:revisionId
 * @desc    Get the full content of a specific revision
 * @access  Private (VIEWER+ access)
 */
router.get('/:revisionId', requireDocumentAccess('VIEWER'), getRevision);

/**
 * @route   POST /api/documents/:id/revisions/:revisionId/restore
 * @desc    Restore a revision into the live collaborative document
 * @access  Private (EDITOR+ access)
 */
router.post(
  '/:revisionId/restore',
  requireDocumentAccess('EDITOR'),
  restoreRevision,
);

export default router;
