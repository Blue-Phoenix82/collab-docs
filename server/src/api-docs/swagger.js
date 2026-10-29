/**
 * src/api-docs/swagger.js
 * Full OpenAPI 3.0 specification for the Collaborative Docs API.
 * Generated via swagger-jsdoc.
 */

import swaggerJsdoc from 'swagger-jsdoc';
import config from '../config/env.js';

const options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'Collaborative Docs API',
      version: '1.0.0',
      description:
        'REST API for the Multi-User Collaborative Document Platform. ' +
        'Supports authentication, document CRUD, real-time sharing, and revision history.',
      contact: {
        name: 'API Support',
        email: 'support@collab-docs.dev',
      },
    },
    servers: [
      {
        url: `http://localhost:${config.port}/api`,
        description: 'Development server',
      },
    ],
    tags: [
      { name: 'Auth', description: 'User authentication and session management' },
      { name: 'Documents', description: 'Document CRUD operations' },
      { name: 'Sharing', description: 'Document member and role management' },
      { name: 'Revisions', description: 'Document revision history' },
    ],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Access token obtained from /api/auth/login or /api/auth/register',
        },
      },
      schemas: {
        // ── Common ───────────────────────────────────────────────────────────
        SuccessResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: true },
            message: { type: 'string', example: 'Operation completed successfully.' },
            data: { type: 'object', nullable: true },
          },
        },
        ErrorResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: false },
            message: { type: 'string', example: 'An error occurred.' },
            errors: {
              type: 'object',
              additionalProperties: { type: 'string' },
              nullable: true,
            },
          },
        },
        // ── User ─────────────────────────────────────────────────────────────
        User: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            name: { type: 'string', example: 'Alice' },
            email: { type: 'string', format: 'email', example: 'alice@example.com' },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        // ── Auth ─────────────────────────────────────────────────────────────
        RegisterRequest: {
          type: 'object',
          required: ['name', 'email', 'password'],
          properties: {
            name: { type: 'string', minLength: 1, maxLength: 255, example: 'Alice' },
            email: { type: 'string', format: 'email', example: 'alice@example.com' },
            password: { type: 'string', minLength: 8, example: 'securePass123' },
          },
        },
        LoginRequest: {
          type: 'object',
          required: ['email', 'password'],
          properties: {
            email: { type: 'string', format: 'email', example: 'alice@example.com' },
            password: { type: 'string', example: 'securePass123' },
          },
        },
        AuthResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: true },
            message: { type: 'string' },
            data: {
              type: 'object',
              properties: {
                user: { $ref: '#/components/schemas/User' },
                accessToken: { type: 'string', description: 'Short-lived JWT access token' },
              },
            },
          },
        },
        // ── Document ─────────────────────────────────────────────────────────
        Document: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            title: { type: 'string', example: 'My Project Plan' },
            content: { type: 'string', example: 'Document content here...' },
            ownerId: { type: 'string', format: 'uuid' },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
            userRole: { type: 'string', enum: ['OWNER', 'EDITOR', 'VIEWER'] },
            owner: { $ref: '#/components/schemas/User' },
          },
        },
        DocumentListItem: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            title: { type: 'string' },
            ownerId: { type: 'string', format: 'uuid' },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
            userRole: { type: 'string', enum: ['OWNER', 'EDITOR', 'VIEWER'] },
            owner: { $ref: '#/components/schemas/User' },
          },
        },
        CreateDocumentRequest: {
          type: 'object',
          properties: {
            title: { type: 'string', maxLength: 500, example: 'Project Roadmap' },
            content: { type: 'string', example: '' },
          },
        },
        UpdateDocumentRequest: {
          type: 'object',
          properties: {
            title: { type: 'string', maxLength: 500, example: 'Updated Title' },
            content: { type: 'string', example: 'Updated content...' },
          },
        },
        // ── Member ───────────────────────────────────────────────────────────
        Member: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            role: { type: 'string', enum: ['EDITOR', 'VIEWER'] },
            createdAt: { type: 'string', format: 'date-time' },
            user: { $ref: '#/components/schemas/User' },
          },
        },
        AddMemberRequest: {
          type: 'object',
          required: ['email', 'role'],
          properties: {
            email: { type: 'string', format: 'email', example: 'bob@example.com' },
            role: { type: 'string', enum: ['VIEWER', 'EDITOR'] },
          },
        },
        UpdateRoleRequest: {
          type: 'object',
          required: ['role'],
          properties: {
            role: { type: 'string', enum: ['VIEWER', 'EDITOR'] },
          },
        },
        // ── Revision ─────────────────────────────────────────────────────────
        RevisionListItem: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            version: { type: 'integer', minimum: 1 },
            title: { type: 'string' },
            createdAt: { type: 'string', format: 'date-time' },
            author: { $ref: '#/components/schemas/User' },
          },
        },
        Revision: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            documentId: { type: 'string', format: 'uuid' },
            version: { type: 'integer', minimum: 1 },
            title: { type: 'string' },
            content: { type: 'string', description: 'Sanitized plain-text snapshot.' },
            createdAt: { type: 'string', format: 'date-time' },
            author: { $ref: '#/components/schemas/User' },
          },
        },
      },
      responses: {
        Unauthorized: {
          description: 'Authentication required or token is invalid/expired.',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ErrorResponse' },
            },
          },
        },
        Forbidden: {
          description: 'Insufficient permissions for this action.',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ErrorResponse' },
            },
          },
        },
        NotFound: {
          description: 'The requested resource was not found.',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ErrorResponse' },
            },
          },
        },
        ValidationError: {
          description: 'Request body failed validation.',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ErrorResponse' },
            },
          },
        },
        TooManyRequests: {
          description: 'Rate limit exceeded.',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ErrorResponse' },
            },
          },
        },
      },
    },
    // ── Paths ─────────────────────────────────────────────────────────────────
    paths: {
      // ── Auth ────────────────────────────────────────────────────────────────
      '/auth/register': {
        post: {
          tags: ['Auth'],
          summary: 'Register a new user account',
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/RegisterRequest' } },
            },
          },
          responses: {
            201: {
              description: 'Account created. Refresh token set as HttpOnly cookie.',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/AuthResponse' } },
              },
            },
            400: { $ref: '#/components/responses/ValidationError' },
            409: { description: 'Email already in use.' },
            429: { $ref: '#/components/responses/TooManyRequests' },
          },
        },
      },
      '/auth/login': {
        post: {
          tags: ['Auth'],
          summary: 'Login with email and password',
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/LoginRequest' } },
            },
          },
          responses: {
            200: {
              description: 'Login successful. Refresh token set as HttpOnly cookie.',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/AuthResponse' } },
              },
            },
            400: { $ref: '#/components/responses/ValidationError' },
            401: { description: 'Invalid email or password.' },
            429: { $ref: '#/components/responses/TooManyRequests' },
          },
        },
      },
      '/auth/refresh': {
        post: {
          tags: ['Auth'],
          summary: 'Refresh access token using the HttpOnly refresh cookie',
          description:
            'Requires the signed refreshToken cookie and a matching X-CSRF-Token header (double-submit CSRF).',
          parameters: [
            {
              in: 'header',
              name: 'X-CSRF-Token',
              required: true,
              schema: { type: 'string' },
              description: 'Value of the readable csrfToken cookie.',
            },
          ],
          responses: {
            200: {
              description: 'New access token issued. New refresh token set in cookie.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean' },
                      message: { type: 'string' },
                      data: {
                        type: 'object',
                        properties: { accessToken: { type: 'string' } },
                      },
                    },
                  },
                },
              },
            },
            401: { $ref: '#/components/responses/Unauthorized' },
            403: { description: 'Missing or invalid CSRF token.' },
            429: { $ref: '#/components/responses/TooManyRequests' },
          },
        },
      },
      '/auth/logout': {
        post: {
          tags: ['Auth'],
          summary: 'Logout — revoke refresh token and clear cookie',
          description:
            'Requires the signed refreshToken cookie and a matching X-CSRF-Token header (double-submit CSRF).',
          parameters: [
            {
              in: 'header',
              name: 'X-CSRF-Token',
              required: true,
              schema: { type: 'string' },
              description: 'Value of the readable csrfToken cookie.',
            },
          ],
          responses: {
            200: { description: 'Logged out successfully.' },
            403: { description: 'Missing or invalid CSRF token.' },
            429: { $ref: '#/components/responses/TooManyRequests' },
          },
        },
      },
      '/auth/me': {
        get: {
          tags: ['Auth'],
          summary: 'Get the authenticated user\'s profile',
          security: [{ BearerAuth: [] }],
          responses: {
            200: {
              description: 'User profile.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean' },
                      data: {
                        type: 'object',
                        properties: { id: { type: 'string' }, email: { type: 'string' }, name: { type: 'string' } },
                      },
                    },
                  },
                },
              },
            },
            401: { $ref: '#/components/responses/Unauthorized' },
          },
        },
      },
      // ── Documents ────────────────────────────────────────────────────────────
      '/documents': {
        post: {
          tags: ['Documents'],
          summary: 'Create a new document',
          security: [{ BearerAuth: [] }],
          requestBody: {
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/CreateDocumentRequest' } },
            },
          },
          responses: {
            201: {
              description: 'Document created.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/SuccessResponse' } } },
            },
            400: { $ref: '#/components/responses/ValidationError' },
            401: { $ref: '#/components/responses/Unauthorized' },
          },
        },
        get: {
          tags: ['Documents'],
          summary: 'List all accessible documents (owned + shared)',
          security: [{ BearerAuth: [] }],
          responses: {
            200: {
              description: 'List of documents.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean' },
                      data: {
                        type: 'object',
                        properties: {
                          documents: { type: 'array', items: { $ref: '#/components/schemas/DocumentListItem' } },
                          count: { type: 'integer' },
                        },
                      },
                    },
                  },
                },
              },
            },
            401: { $ref: '#/components/responses/Unauthorized' },
          },
        },
      },
      '/documents/{id}': {
        get: {
          tags: ['Documents'],
          summary: 'Get a document by ID',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: {
            200: {
              description: 'Document data.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/SuccessResponse' } } },
            },
            401: { $ref: '#/components/responses/Unauthorized' },
            403: { $ref: '#/components/responses/Forbidden' },
            404: { $ref: '#/components/responses/NotFound' },
          },
        },
        patch: {
          tags: ['Documents'],
          summary: 'Update document title/content (EDITOR+ required)',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/UpdateDocumentRequest' } },
            },
          },
          responses: {
            200: { description: 'Document updated.' },
            400: { $ref: '#/components/responses/ValidationError' },
            401: { $ref: '#/components/responses/Unauthorized' },
            403: { $ref: '#/components/responses/Forbidden' },
            404: { $ref: '#/components/responses/NotFound' },
          },
        },
        delete: {
          tags: ['Documents'],
          summary: 'Delete a document (OWNER only)',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: {
            200: { description: 'Document deleted.' },
            401: { $ref: '#/components/responses/Unauthorized' },
            403: { $ref: '#/components/responses/Forbidden' },
            404: { $ref: '#/components/responses/NotFound' },
          },
        },
      },
      // ── Sharing ──────────────────────────────────────────────────────────────
      '/documents/{id}/share': {
        get: {
          tags: ['Sharing'],
          summary: 'List all members of a document',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: {
            200: {
              description: 'Members list.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      data: {
                        type: 'object',
                        properties: {
                          members: { type: 'array', items: { $ref: '#/components/schemas/Member' } },
                          count: { type: 'integer' },
                        },
                      },
                    },
                  },
                },
              },
            },
            401: { $ref: '#/components/responses/Unauthorized' },
            403: { $ref: '#/components/responses/Forbidden' },
          },
        },
        post: {
          tags: ['Sharing'],
          summary: 'Add a member to a document (OWNER only)',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/AddMemberRequest' } },
            },
          },
          responses: {
            201: { description: 'Member added.' },
            400: { $ref: '#/components/responses/ValidationError' },
            401: { $ref: '#/components/responses/Unauthorized' },
            403: { $ref: '#/components/responses/Forbidden' },
            404: { description: 'User or document not found.' },
          },
        },
      },
      '/documents/{id}/share/{memberId}': {
        patch: {
          tags: ['Sharing'],
          summary: 'Update a member\'s role (OWNER only)',
          security: [{ BearerAuth: [] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
            { name: 'memberId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/UpdateRoleRequest' } },
            },
          },
          responses: {
            200: { description: 'Role updated.' },
            400: { $ref: '#/components/responses/ValidationError' },
            401: { $ref: '#/components/responses/Unauthorized' },
            403: { $ref: '#/components/responses/Forbidden' },
            404: { $ref: '#/components/responses/NotFound' },
          },
        },
        delete: {
          tags: ['Sharing'],
          summary: 'Remove a member from a document (OWNER only)',
          security: [{ BearerAuth: [] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
            { name: 'memberId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: {
            200: { description: 'Member removed.' },
            401: { $ref: '#/components/responses/Unauthorized' },
            403: { $ref: '#/components/responses/Forbidden' },
            404: { $ref: '#/components/responses/NotFound' },
          },
        },
      },
      // ── Revisions ────────────────────────────────────────────────────────────
      '/documents/{id}/revisions': {
        get: {
          tags: ['Revisions'],
          summary: 'List all revisions for a document (newest first)',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: {
            200: {
              description: 'Revision list (content excluded for performance).',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      data: {
                        type: 'object',
                        properties: {
                          revisions: { type: 'array', items: { $ref: '#/components/schemas/RevisionListItem' } },
                          count: { type: 'integer' },
                        },
                      },
                    },
                  },
                },
              },
            },
            401: { $ref: '#/components/responses/Unauthorized' },
            403: { $ref: '#/components/responses/Forbidden' },
            404: { $ref: '#/components/responses/NotFound' },
          },
        },
      },
      '/documents/{id}/revisions/{revisionId}': {
        get: {
          tags: ['Revisions'],
          summary: 'Get the full content of a specific revision',
          security: [{ BearerAuth: [] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
            { name: 'revisionId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: {
            200: {
              description: 'Full revision content.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      data: {
                        type: 'object',
                        properties: { revision: { $ref: '#/components/schemas/Revision' } },
                      },
                    },
                  },
                },
              },
            },
            401: { $ref: '#/components/responses/Unauthorized' },
            403: { $ref: '#/components/responses/Forbidden' },
            404: { $ref: '#/components/responses/NotFound' },
          },
        },
      },
      '/documents/{id}/revisions/{revisionId}/restore': {
        post: {
          tags: ['Revisions'],
          summary: 'Restore a revision into the live document (EDITOR+ only)',
          description:
            'Applies the revision through a Yjs transaction, persists a new versioned snapshot, and broadcasts the resulting update to connected clients.',
          security: [{ BearerAuth: [] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
            { name: 'revisionId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: {
            200: {
              description: 'Revision restored and a new revision created.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      data: {
                        type: 'object',
                        properties: {
                          revision: { $ref: '#/components/schemas/Revision' },
                          document: {
                            type: 'object',
                            properties: {
                              id: { type: 'string', format: 'uuid' },
                              title: { type: 'string' },
                              content: { type: 'string' },
                              updatedAt: { type: 'string', format: 'date-time' },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
            401: { $ref: '#/components/responses/Unauthorized' },
            403: { $ref: '#/components/responses/Forbidden' },
            404: { $ref: '#/components/responses/NotFound' },
            503: { description: 'The current document could not be saved before restoring.' },
          },
        },
      },
    },
  },
  apis: [], // All spec is inline above
};

export const swaggerSpec = swaggerJsdoc(options);
export default swaggerSpec;
