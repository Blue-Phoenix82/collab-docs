---
name: database-design
description: Design and maintain reliable database schemas, relationships, constraints, indexes, migrations, and document persistence.
---

# Database Design

## Before changing the database

1. Inspect the current schema and migration history.
2. Understand existing relationships and application queries.
3. Identify compatibility and data-loss risks.
4. Follow the existing ORM and migration workflow.

## Design principles

- Represent users, documents, ownership, and permissions consistently.
- Use foreign keys and constraints where appropriate.
- Add indexes based on actual query patterns.
- Use transactions for operations requiring atomicity.
- Avoid unnecessary duplicate data.
- Consider concurrent updates and document revision history.
- Keep schema changes compatible with the application.
- Never expose database credentials.

## Migration safety

- Do not execute destructive migrations without explicit approval.
- Do not delete existing data to make development easier.
- Do not edit previously applied migrations without understanding their consequences.
- Never claim a migration ran successfully unless its result was verified.

Explain significant schema changes and their effects on existing data.
