---
name: backend-development
description: Implement secure backend APIs, authentication, document permissions, validation, and real-time access control.
---

# Backend Development

## Architecture

- Inspect the existing backend before modifying it.
- Follow existing routing, service, and data-access conventions.
- Separate responsibilities when doing so improves maintainability.
- Use asynchronous error handling consistently.
- Validate all untrusted request data.
- Return appropriate HTTP status codes and safe error messages.

## Security

- Enforce authentication where required.
- Check document permissions on the server for every protected operation.
- Distinguish document owners, editors, and viewers.
- Prevent insecure direct object reference vulnerabilities.
- Never rely solely on frontend access controls.
- Authorise WebSocket room joins and document mutations.
- Protect secrets and sensitive information in logs.
- Consider rate limits and payload-size limits.

## Testing

Test successful requests, malformed input, unauthorised access, forbidden operations, and unexpected failures.

Never claim an endpoint is secure merely because the frontend hides it from unauthorised users.
