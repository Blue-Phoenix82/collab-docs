/**
 * src/controllers/document.controller.js
 * Document CRUD route handlers with Zod validation.
 */

import { z } from 'zod';
import * as documentService from '../services/document.service.js';
import { successResponse } from '../utils/response.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';

// ── Validation Schemas ─────────────────────────────────────────────────────

const createDocumentSchema = z.object({
  title: z.string().min(1).max(500).trim().optional().default('Untitled Document'),
  content: z.string().max(10_000_000).optional().default(''),
});

// Content is intentionally not writable through REST: the Yjs document is the
// canonical editor state, and a direct snapshot write would diverge from it.
const updateDocumentSchema = z
  .object({
    title: z.string().min(1, 'Title cannot be empty').max(500).trim().optional(),
  })
  .strict()
  .refine((data) => data.title !== undefined, {
    message: 'At least one supported field must be provided.',
  });

// ── Handlers ───────────────────────────────────────────────────────────────

/**
 * POST /api/documents
 */
export const createDocument = [
  validate(createDocumentSchema),
  asyncHandler(async (req, res) => {
    const { title, content } = req.body;
    const document = await documentService.createDocument(req.user.id, title, content);
    return successResponse(res, { document }, 'Document created successfully.', 201);
  }),
];

/**
 * GET /api/documents
 */
export const listDocuments = asyncHandler(async (req, res) => {
  const documents = await documentService.listDocuments(req.user.id);
  return successResponse(res, { documents, count: documents.length }, 'Documents fetched successfully.');
});

/**
 * GET /api/documents/:id
 */
export const getDocument = asyncHandler(async (req, res) => {
  const document = await documentService.getDocumentById(req.params.id, req.user.id);
  return successResponse(res, { document }, 'Document fetched successfully.');
});

/**
 * PATCH /api/documents/:id
 * Requires EDITOR or OWNER role (enforced by authorize middleware).
 */
export const updateDocument = [
  validate(updateDocumentSchema),
  asyncHandler(async (req, res) => {
    const document = await documentService.updateDocument(req.params.id, req.user.id, req.body);
    return successResponse(res, { document }, 'Document updated successfully.');
  }),
];

/**
 * DELETE /api/documents/:id
 * Only the OWNER can delete.
 */
export const deleteDocument = asyncHandler(async (req, res) => {
  await documentService.deleteDocument(req.params.id, req.user.id);
  return successResponse(res, null, 'Document deleted successfully.');
});
