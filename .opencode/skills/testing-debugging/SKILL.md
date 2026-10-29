---
name: testing-debugging
description: Reproduce bugs, investigate root causes, write regression tests, and verify changes using the repository's existing testing tools.
---

# Testing and Debugging

## Workflow

1. Reproduce the reported problem when practical.
2. Inspect the relevant implementation and error output.
3. Identify the likely root cause.
4. Make the smallest appropriate fix.
5. Add or update regression tests.
6. Run relevant tests and checks.
7. Report the results accurately.

## Test coverage

For the collaborative document system, consider:

- Authentication and authorisation.
- Owner, editor, and viewer permissions.
- Simultaneous document edits.
- Concurrent change resolution.
- Autosaving and persistence.
- Disconnects and reconnections.
- Revision history and restoration.
- Invalid requests and boundary conditions.

## Rules

- Do not hide failures by weakening tests.
- Do not claim tests passed unless they were actually executed.
- Distinguish pre-existing failures from regressions where possible.
- Do not modify unrelated functionality to fix a local problem.
- Report untested scenarios and remaining risks.
