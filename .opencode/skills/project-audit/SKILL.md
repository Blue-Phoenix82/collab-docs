---
name: project-audit
description: Audit the repository, understand its architecture, plan safe changes, and verify implementation without disrupting existing functionality.
---

# Project Audit

Before making changes:

1. Inspect the repository structure and relevant source files.
2. Read package.json, configuration files, and README.md.
3. Check Git status before modifying files.
4. Identify existing conventions and dependencies.
5. Determine which components will be affected by the requested change.

## Rules

- Never assume the repository is empty.
- Do not overwrite existing implementations without justification.
- Prefer small, incremental changes over rewrites.
- Do not modify unrelated files.
- Identify risks and assumptions before implementing complex changes.
- Do not expose secrets or environment-variable values.
- Report changed files and explain significant decisions.
- Never claim functionality works without verification.
- Preserve existing architecture unless a change is justified.
