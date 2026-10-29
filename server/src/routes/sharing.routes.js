/**
 * src/routes/sharing.routes.js
 * Document sharing routes — mounted at /api/documents/:id/share
 * Note: mergeParams: true is set so req.params.id is available from parent router.
 */

import { Router } from 'express';
import {
  getMembers,
  addMember,
  updateMemberRole,
  removeMember,
} from '../controllers/sharing.controller.js';
import { authenticate } from '../middleware/authenticate.js';

const router = Router({ mergeParams: true });

// All sharing routes require authentication
router.use(authenticate);

/**
 * @route   GET /api/documents/:id/share
 * @desc    List all members of a document (any member can view)
 * @access  Private
 */
router.get('/', getMembers);

/**
 * @route   POST /api/documents/:id/share
 * @desc    Add a user as a member (OWNER only)
 * @access  Private
 */
router.post('/', addMember);

/**
 * @route   PATCH /api/documents/:id/share/:memberId
 * @desc    Update a member's role (OWNER only)
 * @access  Private
 */
router.patch('/:memberId', updateMemberRole);

/**
 * @route   DELETE /api/documents/:id/share/:memberId
 * @desc    Remove a member from the document (OWNER only)
 * @access  Private
 */
router.delete('/:memberId', removeMember);

export default router;
