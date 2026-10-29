/**
 * src/routes/document.routes.js
 * Document CRUD routes. All protected by authenticate middleware.
 */

import { Router } from 'express';
import {
  createDocument,
  listDocuments,
  getDocument,
  updateDocument,
  deleteDocument,
} from '../controllers/document.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireDocumentAccess } from '../middleware/authorize.js';

const router = Router();

// All document routes require authentication
router.use(authenticate);

/**
 * @route   POST /api/documents
 * @desc    Create a new document
 * @access  Private
 */
router.post('/', createDocument);

/**
 * @route   GET /api/documents
 * @desc    List all documents accessible by the authenticated user
 * @access  Private
 */
router.get('/', listDocuments);

/**
 * @route   GET /api/documents/:id
 * @desc    Get a specific document (VIEWER+ access required)
 * @access  Private
 */
router.get('/:id', getDocument);

/**
 * @route   PATCH /api/documents/:id
 * @desc    Update document title/content (EDITOR+ access required)
 * @access  Private
 */
router.patch('/:id', requireDocumentAccess('EDITOR'), updateDocument);

/**
 * @route   DELETE /api/documents/:id
 * @desc    Delete a document (OWNER only)
 * @access  Private
 */
router.delete('/:id', requireDocumentAccess('OWNER'), deleteDocument);

export default router;
