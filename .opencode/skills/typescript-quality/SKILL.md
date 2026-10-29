---
name: typescript-quality
description: Write maintainable, type-safe TypeScript following the repository's conventions and appropriate error-handling practices.
---

# TypeScript Quality

## Coding standards

- Follow the existing project formatting and naming conventions.
- Prefer explicit, useful types over unnecessary any.
- Avoid unsafe type assertions and non-null assertions unless justified.
- Use interfaces and type aliases appropriately.
- Keep functions focused and avoid duplicated business logic.
- Handle asynchronous errors correctly.
- Validate untrusted input at application boundaries.
- Avoid unnecessary abstractions and dependencies.
- Respect strict TypeScript compiler settings.
- Do not suppress compiler errors merely to make a build pass.

## Verification

After making changes, run the relevant existing type-check, lint, and build commands when available.

Report commands that were not run and explain any failures.
