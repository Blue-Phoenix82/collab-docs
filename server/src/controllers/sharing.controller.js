/**
 * src/controllers/sharing.controller.js
 * Document sharing endpoint handlers.
 */

import { z } from 'zod';
import * as sharingService from '../services/sharing.service.js';
import { successResponse } from '../utils/response.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';

// ── Validation Schemas ─────────────────────────────────────────────────────

const addMemberSchema = z.object({
  email: z.string().email('Must be a valid email address'),
  role: z.enum(['VIEWER', 'EDITOR'], {
    errorMap: () => ({ message: "Role must be 'VIEWER' or 'EDITOR'" }),
  }),
});

const updateRoleSchema = z.object({
  role: z.enum(['VIEWER', 'EDITOR'], {
    errorMap: () => ({ message: "Role must be 'VIEWER' or 'EDITOR'" }),
  }),
});

// ── Handlers ───────────────────────────────────────────────────────────────

/**
 * GET /api/documents/:id/share
 * List all members of a document.
 */
export const getMembers = asyncHandler(async (req, res) => {
  const members = await sharingService.getMembers(req.params.id, req.user.id);
  return successResponse(res, { members, count: members.length }, 'Members fetched successfully.');
});

/**
 * POST /api/documents/:id/share
 * Add or update a member.
 */
export const addMember = [
  validate(addMemberSchema),
  asyncHandler(async (req, res) => {
    const { email, role } = req.body;
    const member = await sharingService.addMember(req.params.id, req.user.id, email, role);
    return successResponse(res, { member }, 'Member added successfully.', 201);
  }),
];

/**
 * PATCH /api/documents/:id/share/:memberId
 * Update a member's role.
 */
export const updateMemberRole = [
  validate(updateRoleSchema),
  asyncHandler(async (req, res) => {
    const { role } = req.body;
    const member = await sharingService.updateMemberRole(
      req.params.id,
      req.user.id,
      req.params.memberId,
      role,
    );
    return successResponse(res, { member }, 'Member role updated successfully.');
  }),
];

/**
 * DELETE /api/documents/:id/share/:memberId
 * Remove a member from a document.
 */
export const removeMember = asyncHandler(async (req, res) => {
  await sharingService.removeMember(req.params.id, req.user.id, req.params.memberId);
  return successResponse(res, null, 'Member removed successfully.');
});
