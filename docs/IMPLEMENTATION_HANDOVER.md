# Collaborative Docs — Implementation Handover

Date: 2026-12-05
Repository: `C:\MultiUser Doc SYS`
Status: Phases 0–6 complete, plus Phase 7 (S8), which moved PostgreSQL out of the OS temp directory into a permanent per-user PostgreSQL 16.16 cluster at `C:\Users\suman\AppData\Local\collab-docs\postgres`, preserved the 3 users, 3 documents, 3 memberships, and 2 revisions from `pg-demo2`, and added start/stop/status scripts. The app, server Jest 96/96, Playwright 26/26, and a development UI smoke test pass against the permanent cluster. Docker and GitHub Actions CI remain deferred because Docker is not installed and no Git remote is configured.

## Bottom line

Do **not** run the entire project in one session, and do **not** split it into many parallel sessions either.

A single session will exhaust its context before the project is finished. Many parallel sessions will create merge conflicts and API-contract drift. The right model is **sequential phase sessions with a written handover between each phase**:

- One session owns one phase.
- At the end of the phase, it updates this handover with changed files, commands run, test results, remaining risks, and the exact next task.
- The next session starts fresh, reads only this handover and the files relevant to its phase, and continues.

This keeps context small while preserving ownership and safety.

The repository is small, but the critical defects cross layers:

- WebSocket authorization, Yjs persistence, Prisma schema, and the editor all touch the same document lifecycle.
- API response shapes are mismatched between server controllers and client services.
- Phase 0 added a mandatory isolated-test-database guard; it is complete.
- Git is initialized with a Phase 0 baseline commit, so worktrees and safe merges are now available.

Parallel sessions are reasonable only after Phase 0 is complete, Git is initialized, and the server/client contract is frozen. A fallback split is included at the end.

## Token-aware session strategy

Use one fresh session per phase:

| Session | Scope | Typical size |
|---|---|---|
| S0 | Safety rails, Git baseline, test isolation | Small |
| S1 | WebSocket authorization | Small |
| S2 | Canonical Yjs persistence and sync | Large |
| S3 | Client API contracts, roles, CORS | Medium |
| S4 | Revision restore and XSS protection | Medium |
| S5 | Migrations, secrets, Docker, CI | Medium |
| S6 | End-to-end tests and UX polish | Medium |

Rules for each session:

1. Read this handover first, not the entire audit.
2. Read only the files relevant to the phase.
3. Do not re-audit the whole repository.
4. Run focused tests first; run the full suite only at the end of the phase.
5. Stop after the phase acceptance criteria are met.
6. Append a `Session log` entry below before ending.
7. Do not start the next phase in the same session unless there is ample context left.

If a phase is still too large, split it at a named checkpoint, not at an arbitrary point. For example, split Phase 1 into:

- `1a`: WebSocket authorization and tests.
- `1b`: Yjs load/seed/state-vector sync.
- `1c`: Persistence, flush, and revision throttling.

---

## Preconditions before implementation

1. Switch out of Plan mode into an agent that can modify files.
2. Initialize Git and make a baseline commit before changing code.
3. Create an isolated PostgreSQL test database.
4. Add a mandatory `TEST_DATABASE_URL` guard so tests cannot target the development database.
5. Do not run `prisma migrate reset`, `db:reset`, or the current test suite against the development database.

---

## Recommended execution plan

### Phase 0 — Safety rails

**Goal:** make changes reversible and tests safe.

Tasks:

- Initialize Git; commit the current state as a baseline.
- Refactor `server/src/app.js` so importing the app does not call `listen`.
- Add a separate server entry point for `listen`.
- Fix Jest environment loading order and Prisma client sharing.
- Require `TEST_DATABASE_URL`; refuse to run tests if it is missing or equals `DATABASE_URL`.
- Remove duplicate destructive cleanup from individual test files.
- Add client ESLint configuration and a real `type-check` script.
- Fix existing server lint errors.
- Add a root `verify` script that runs type-check, lint, and tests in the correct order.

**Acceptance:**

- Importing `app.js` in a test does not open a port.
- Tests use only the test database.
- `npm run lint` passes in both workspaces.
- `npm run type-check` exists and passes.
- Git has a clean baseline commit.

### Phase 1 — Server collaboration security and persistence

**Goal:** make the collaborative path secure and durable.

Tasks:

1. Add one server-side document-role resolver reused by REST and WebSocket code.
2. On `join-document`, store the authorized role on the socket.
3. Require a successful prior join before accepting `yjs-update` or `document-save`.
4. Require `OWNER` or `EDITOR` for both write events.
5. Reject malformed `docId`, malformed update payloads, oversized payloads, and excessive update rates.
6. Never create a room for an unauthorized document.
7. Remove token acceptance from the Socket.IO query string.
8. Add canonical persistence:
   - `Document.yjsState` binary state.
   - `Document.contentFormat` marker.
   - Keep a derived snapshot in `Document.content` for search, revisions, and non-collaborative reads.
9. On room creation, load `yjsState`; if absent, seed from legacy `content`.
10. Use `Y.XmlFragment` for TipTap, not `Y.Text`.
11. Implement state-vector exchange on join and reconnect.
12. Apply remote updates with an explicit `remote` origin.
13. Persist with debounce plus maximum wait.
14. Flush on last disconnect and graceful shutdown.
15. Do not destroy a room before its pending save is flushed.
16. Throttle revision creation; do not create a revision every two seconds.

**Acceptance:**

- Viewer and unauthorized socket writes are rejected.
- Editor and owner writes are accepted.
- Content survives a server restart.
- Content survives the last user disconnecting.
- Reloading the browser restores the document.
- Concurrent edits converge without silent loss.
- Reconnect uploads local state that the server does not have.

### Phase 2 — Client integration correctness

**Goal:** make the existing UI actually use the backend correctly.

Tasks:

- Align `documentService`, `sharingService`, and `revisionService` response handling with the server.
- Use `document.userRole` for permissions.
- Set TipTap `editable: false` for viewers.
- Hide rename/share/delete actions that the current role cannot use.
- Fix sharing endpoints and member-ID semantics.
- Fix revision list/detail shapes and field names.
- Fix the Vite/CORS port mismatch.
- Remove or redesign the duplicate REST autosave path.
- Refresh socket authentication when the access token changes.
- Add retry and clear error states for failed saves.
- Add reconnect handling that re-sends local state.

**Acceptance:**

- Dashboard lists documents.
- New document creation navigates to a valid document ID.
- Editor role can edit; viewer role is read-only.
- Sharing UI loads, adds, updates, and removes members.
- Revision history loads.
- REST and WebSocket connections work in development.

### Phase 3 — Revision history and restore

Tasks:

- Add revision version numbers and title snapshots.
- Record reliable author attribution.
- Throttle revisions.
- Add authorized restore endpoint.
- Restore through a Yjs transaction so all clients converge.
- Sanitize stored content server-side.
- Replace raw `dangerouslySetInnerHTML` with a safe renderer.
- Add tests for creation, listing, preview, restore, and permission denial.

**Acceptance:**

- Authorized users can inspect and restore revisions.
- Restore updates the live collaborative document.
- Malicious HTML cannot execute.
- Unauthorized users cannot read or restore revisions.

### Phase 4 — Security and operations hardening

Tasks:

- Reject placeholder secrets in production.
- Hash refresh tokens at rest.
- Add CSRF protection for cookie-based endpoints.
- Tune rate limits for autosave.
- Add socket payload and rate limits.
- Generate and commit the initial Prisma migration.
- Run `prisma migrate deploy` during deployment.
- Fix Docker build-time environment handling and production CORS.
- Add health/readiness checks.
- Add CI.

**Acceptance:**

- Fresh deployment creates the schema.
- Production configuration fails fast on weak secrets.
- Autosave does not trigger 429 responses during normal use.
- Docker deployment works from a clean host.

### Phase 5 — End-to-end quality

Tasks:

- Playwright tests for login, dashboard, editing, sharing, revisions, reconnect.
- Loading, saving, error, and offline UX polish.
- Responsive and accessibility review.

### Phase 6 — Local production readiness

**Goal:** prove the application can be deployed locally without Docker or a remote CI provider.

Tasks:

- Create, migrate, and seed the application database.
- Fix the development entry point so `npm run dev` listens.
- Smoke-test login, editing, persistence, and revisions against the development server.
- Build the production client and server, then smoke-test the production build.
- Run the full verification suite.
- Record deployment gaps that require Docker, GitHub CI, or a durable database.

**Acceptance:**

- A clean local PostgreSQL instance can host the app schema and seed data.
- `npm run dev` serves the API and client.
- The production client build works against the production server.
- Build, lint, type-check, server tests, and Playwright all pass.
- Docker, CI, nginx, backups, and manual QA gaps are documented.

---

## Verification commands

Run from the repository root unless noted.

```bash
# Client and Playwright type checks
npm run type-check

# Lint
npm run lint

# Production build
npm run build

# Prisma schema
npx prisma validate --schema server/prisma/schema.prisma

# Playwright discovery (does not start servers or touch the database)
npm run test:e2e:list

# Server tests — only after TEST_DATABASE_URL is configured
npm test --workspace=server

# Playwright E2E — requires PostgreSQL, a migrated E2E database, and Chromium
npx playwright install chromium
npm run test:e2e
```

Do not claim a command passed unless it was actually executed.

---

## Sequential session prompts

Use one fresh session per phase. Do not start a new phase in the same session unless the previous phase is committed and there is substantial context remaining.

### S0 — Safety rails

> You are implementing Phase 0 of the Collaborative Docs project at `C:\MultiUser Doc SYS`. Read `docs/IMPLEMENTATION_HANDOVER.md` first. Do not re-audit the whole repository. Implement only Phase 0: Git baseline, safe test database guard, app/server entry-point split, Jest environment and Prisma-client fixes, client ESLint config, `type-check` script, server lint fixes, and root `verify` script. Do not change collaboration behaviour or client UI in this session. Run the focused verification commands. Update the handover with a Session log entry: changed files, commands run, results, remaining risks, and the exact next task. Stop after Phase 0 acceptance criteria are met.

### S1 — WebSocket authorization

> You are implementing Phase 1a of the Collaborative Docs project at `C:\MultiUser Doc SYS`. Read `docs/IMPLEMENTATION_HANDOVER.md` first. Implement only WebSocket write authorization: one role resolver, authorized-role state on the socket, prior-join requirement, OWNER/EDITOR requirement for `yjs-update` and `document-save`, payload validation, size/rate limits, and no room creation for unauthorized documents. Add regression tests for viewer, non-member, unjoined, editor, and owner cases. Do not change Yjs persistence or client code in this session. Run the focused tests. Update the handover with a Session log entry and the exact next task. Stop after acceptance criteria are met.

### S2 — Yjs persistence and sync

> You are implementing Phase 1b/1c of the Collaborative Docs project at `C:\MultiUser Doc SYS`. Read `docs/IMPLEMENTATION_HANDOVER.md` first. Implement canonical Yjs persistence and synchronisation: Prisma schema fields and migration, load `yjsState` on room open, seed legacy `content`, use `Y.XmlFragment`, state-vector exchange on join and reconnect, remote origin tagging, debounced plus maximum-wait saves, flush on last disconnect and graceful shutdown, and revision throttling. Do not modify client UI except where strictly required for the sync protocol. Add integration tests for persistence across restart, disconnect flush, reconnect, and concurrent edits. Run the focused tests. Update the handover with a Session log entry and the exact next task. Stop after acceptance criteria are met.

### S3 — Client integration

> You are implementing Phase 2 of the Collaborative Docs project at `C:\MultiUser Doc SYS`. Read `docs/IMPLEMENTATION_HANDOVER.md` first. Implement only client integration correctness: align document/sharing/revision service response handling, use `document.userRole`, enforce TipTap read-only mode, hide unauthorized actions, fix sharing endpoints and member-ID semantics, fix revision fields, fix CORS/port configuration, remove duplicate REST autosave, refresh socket authentication, and add reconnect/save-error handling. Do not modify server production code or the Prisma schema. Run client type-check and lint. Update the handover with a Session log entry and the exact next task. Stop after acceptance criteria are met.

### S4 — Revision restore and XSS

> You are implementing Phase 3 of the Collaborative Docs project at `C:\MultiUser Doc SYS`. Read `docs/IMPLEMENTATION_HANDOVER.md` first. Implement only revision history improvements: version numbers, title snapshots, author attribution, revision throttling, authorized restore through a Yjs transaction, server-side sanitisation, and safe revision rendering. Add tests for creation, listing, preview, restore, permissions, and malicious HTML. Do not start operations hardening or UI polish. Run focused tests. Update the handover with a Session log entry and the exact next task. Stop after acceptance criteria are met.

### S5 — Security and operations

> You are implementing Phase 4 of the Collaborative Docs project at `C:\MultiUser Doc SYS`. Read `docs/IMPLEMENTATION_HANDOVER.md` first. Implement only security and operations hardening: production secret validation, hashed refresh tokens, CSRF protection, autosave-safe rate limits, socket limits, initial Prisma migration, deployment migration command, Docker build-time environment handling, production CORS, health checks, and CI. Do not change document-editing behaviour. Run the relevant verification commands. Update the handover with a Session log entry and the exact next task. Stop after acceptance criteria are met.

### S6 — End-to-end quality

> You are implementing Phase 5 of the Collaborative Docs project at `C:\MultiUser Doc SYS`. Read `docs/IMPLEMENTATION_HANDOVER.md` first. Implement only end-to-end tests and UX polish: Playwright coverage for login, dashboard, editing, sharing, revisions, reconnect; loading/saving/error/offline states; responsive and accessibility review. Do not change server contracts unless a test exposes a real defect; if it does, document it and fix the smallest cause. Run the full verification suite. Update the handover with a Session log entry and final status.

---

## Session log template

Append this at the end of each session:

```md
### Session log — S<N> — <date>

Status: complete / partial / blocked

Changed files:
- ...

Commands run:
- `...` → pass/fail (exact summary)

Tests added:
- ...

Known issues / remaining risks:
- ...

Next session:
- S<N+1>: <exact first task>
- Read: <specific files>
```

---

## Fallback: parallel sessions

Use only if the user explicitly wants parallel work. Complete Phase 0 and freeze the API contract first.

### Session A — Server collaboration owner

**Owns:**

- `server/src/websocket/**`
- `server/src/services/document.service.js`
- `server/src/services/revision.service.js`
- `server/src/controllers/document.controller.js`
- `server/src/controllers/revision.controller.js`
- `server/prisma/**`
- `server/src/middleware/authorize.js`

**Prompt:**

> You are the server collaboration owner for the Collaborative Docs project at `C:\MultiUser Doc SYS`. Read `docs/IMPLEMENTATION_HANDOVER.md` and the audit findings first. Implement Phase 1 only: WebSocket authorization, canonical Yjs persistence, load/seed on room open, state-vector sync, debounced plus maximum-wait saves, flush on disconnect/shutdown, and revision throttling. Do not modify client files. Do not run destructive database commands. Add integration tests using the isolated test database. Run the server type/lint/test commands and report exact results. Do not claim success without execution.

### Session B — Client integration owner

**Owns:**

- `client/src/services/**`
- `client/src/hooks/useCollaboration.ts`
- `client/src/pages/**`
- `client/src/components/Editor/**`
- `client/src/components/Sharing/**`
- `client/src/utils/permissions.ts`
- `client/vite.config.ts`

**Prompt:**

> You are the client integration owner for the Collaborative Docs project at `C:\MultiUser Doc SYS`. Read `docs/IMPLEMENTATION_HANDOVER.md` and the audit findings first. Implement Phase 2 only: align API response handling, use `userRole`, enforce read-only editor state, fix sharing and revision service contracts, fix CORS/port configuration, remove duplicate autosave, and handle socket token refresh. Do not modify server files or the Prisma schema. Do not change the frozen API contract without coordinating with Session A. Run the client type-check and lint commands and report exact results.

### Session C — Verification owner

**Owns:**

- `server/tests/**`
- root verification scripts
- CI configuration
- test documentation

**Prompt:**

> You are the verification owner for the Collaborative Docs project at `C:\MultiUser Doc SYS`. Read `docs/IMPLEMENTATION_HANDOVER.md`. Do not modify production application code. First make the test harness safe: require `TEST_DATABASE_URL`, prevent app import from listening, and ensure the API and test helpers share one Prisma client. Then write regression tests for WebSocket viewer/unauthorized writes, persistence across restart, disconnect flush, reconnect sync, concurrent edits, revision restore, and XSS handling. Run only against the isolated test database. Report exact command results and any remaining untested scenarios.

### Integration order

1. Session A completes and freezes the server contract.
2. Session B integrates against that contract.
3. Session C verifies the merged result.
4. A final review session runs the full verification suite and checks for regressions.

### File ownership rules

- Never edit files owned by another session.
- Never change the API contract in Session B.
- Never change production code in Session C.
- If a shared contract must change, stop and update the handover first.
- Use separate Git branches or worktrees once Git is initialized.

---

## First implementation task

**Make WebSocket collaboration writes fail closed.** — completed in S1; see the session log below.

This is the smallest high-severity change:

- Add a role resolver and socket membership state.
- Require prior authorized join for `yjs-update` and `document-save`.
- Require `OWNER` or `EDITOR`.
- Validate payloads and limit size/rate.
- Add regression tests for viewer, non-member, and unjoined writes.
- Do not combine it with persistence changes.

After that, proceed to canonical Yjs persistence.

---

## Session log

### Session log — S0 — 2026-10-29

Status: complete

Changed files:

- `package.json` — added `type-check` and `verify` scripts.
- `client/package.json` — added `type-check` script.
- `client/.eslintrc.cjs` — added ESLint configuration.
- `client/src/components/Dashboard/DocumentCard.tsx` — removed an unused eslint-disable directive.
- `server/package.json` — server entry point changed to `src/server.js`; Jest `setupFiles` added (Jest ESM config and binary path were corrected in S1).
- `server/src/app.js` — no longer starts listening or owns process lifecycle.
- `server/src/server.js` — new process entry point with listen and graceful shutdown.
- `server/nodemon.json` — updated to run `src/server.js`.
- `server/tests/env.cjs` — new test environment guard requiring `TEST_DATABASE_URL`.
- `server/tests/setup.js` — reuses the app Prisma client; env setup moved to `tests/env.cjs`; duplicate cleanup removed from test files.
- `server/tests/auth.test.js`, `document.test.js`, `permissions.test.js`, `collaboration.test.js` — removed duplicate cleanup and unused imports.
- `.env.example` — documented `TEST_DATABASE_URL`.
- `docs/IMPLEMENTATION_HANDOVER.md` — this handover.

Commands run:

- `npm run lint` (root) → pass.
- `npm run type-check` (root) → pass.
- `npm run build` (client) → pass; Vite reported a CSS `@import` order warning and a chunk-size warning.
- `prisma validate` → pass.
- `prisma generate` → pass.
- Imported `server/src/app.js` and checked `httpServer.listening` → `false`.
- `node -e "require('./tests/env.cjs')"` → failed with the expected guard: `TEST_DATABASE_URL is required to run tests.`

Tests added:

- None yet. Test database is not configured locally.

Known issues / remaining risks:

- `TEST_DATABASE_URL` is not set in the local environment, so the server test suite has not been executed.
- PostgreSQL is not reachable at `localhost:5432` in this environment.
- The Vite CSS import-order warning and large bundle warning are pre-existing and not part of Phase 0.
- Root `npm run build` still invokes a server build script that does not exist; client build was verified directly.

Next session:

- S1: WebSocket write authorization only.
- Read: `server/src/websocket/handlers/collaboration.handler.js`, `server/src/websocket/rooms.js`, `server/src/middleware/authorize.js`, `server/tests/collaboration.test.js`.

### Session log — S1 — 2026-10-29

Status: partial — implementation complete; integration tests written but not executed because no test database is available.

Changed files:

- `server/src/services/document-access.service.js` — new canonical `resolveDocumentAccess()` and `hasRoleAtLeast()` shared by REST and Socket.IO.
- `server/src/middleware/authorize.js` — now uses the shared resolver; no duplicate role logic.
- `server/src/websocket/handlers/collaboration.handler.js` — stores the authorized role on the socket at join; requires a prior authorized join and OWNER/EDITOR for `yjs-update` and `document-save`; validates doc IDs and update payloads; enforces a 1 MiB update limit and 100-updates-per-5-seconds rate limit; rejects null/non-object payloads; never creates a room from a write path; skips pending saves when the room is already gone; uses an explicit remote origin for Yjs updates.
- `server/src/websocket/rooms.js` — added `getRoomDocIfExists()` so write paths cannot create rooms.
- `server/src/websocket/index.js` — removed query-string token acceptance; tokens must use `handshake.auth.token`.
- `server/tests/collaboration.test.js` — added write-authorization, payload, size, rate-limit, and query-token regression tests.
- `server/package.json` — fixed the Phase 0 Jest configuration: removed the invalid `extensionsToTreatAsEsm: ['.js']` option and corrected the hoisted Jest binary path from `../../` to `../`.
- `docs/IMPLEMENTATION_HANDOVER.md` — this session log and status updates.

Commands run:

- `npm run lint` (root) → pass.
- `npm run type-check` (root) → pass.
- Imported `server/src/app.js` and checked `httpServer.listening` → `false`.
- `jest --listTests` → pass; discovers all 4 server test suites.
- Temporary in-memory Socket.IO/Prisma harness → pass, 31 assertions covering resolver roles, viewer denial, editor/owner acceptance, unjoined denial, non-member denial, no room creation, malformed payloads, oversized payloads, and the REST middleware.
- `npm test --workspace=server` → fails safely at the test-database guard: 4 suites failed, 0 tests run, `TEST_DATABASE_URL is required to run tests.` PostgreSQL and Docker are unavailable in this environment.
- `npm test -- --runInBand tests/collaboration.test.js` with a deliberately unreachable `TEST_DATABASE_URL` → 15 tests discovered and loaded; all failed at `prisma.$connect()` with `Can't reach database server at localhost:5432`. No import or syntax errors.

Tests added:

- Valid JWT connects; missing, invalid, and query-string-only tokens are rejected.
- VIEWER `yjs-update` is rejected and is not persisted or relayed.
- VIEWER `document-save` is rejected.
- Unjoined EDITOR writes are rejected without creating a room.
- Non-member join and writes are rejected without creating a room.
- EDITOR and OWNER `yjs-update` and `document-save` are accepted.
- Malformed, null, and oversized update payloads are rejected.
- Excessive `yjs-update` events are rate-limited.

Known issues / remaining risks:

- The integration suite has not run against a real PostgreSQL test database. Run it before treating Phase 1a as fully verified.
- The authorized role is cached at join time. Revoking a membership does not affect an already-connected socket until it rejoins or reconnects. Revalidation/revocation handling remains open.
- `cursor-update` and `awareness-update` still lack a join/role check; they are not document writes but can be injected into a room by any authenticated socket. Address in Phase 2/4.
- `document-save` is not rate-limited; Phase 4.
- Pending saves are still lost when the last user disconnects; Phase 1b must flush before deleting the room.
- `persistDocument()` still uses `Y.Text('content')` while TipTap uses `Y.XmlFragment('content')`; no `yjsState` load/seed exists yet. Phase 1b.
- Every save still creates a revision; revision throttling remains Phase 1b/3.

Next session:

- S2: canonical Yjs persistence and sync.
- First task: add `Document.yjsState` and `Document.contentFormat` to the Prisma schema, create a migration, load/seed room state on join, and switch TipTap/server content to `Y.XmlFragment('content')`.
- Read: `server/prisma/schema.prisma`, `server/src/websocket/handlers/collaboration.handler.js`, `server/src/websocket/rooms.js`, `client/src/hooks/useCollaboration.ts`, `server/src/services/revision.service.js`.

### Session log — S2 — 2026-10-29

Status: implementation complete; integration tests written but not executed because no test database is available.

Changed files:

- `server/prisma/schema.prisma` — added `Document.yjsState` (`Bytes?`) and `Document.contentFormat` (default `"legacy"`).
- `server/prisma/migrations/20261029200000_init/migration.sql` — initial baseline migration generated from the full schema, including the new Yjs columns. `migration_lock.toml` added.
- `server/src/services/collaboration-persistence.service.js` — new canonical persistence layer: legacy-content seeding, `Y.XmlFragment` text snapshots, debounced 2s saves with a 10s maximum wait, flush/retry handling, revision throttling (30s), and shutdown flush.
- `server/src/websocket/handlers/collaboration.handler.js` — loads/seeds the room before joining, sends a state-vector diff plus the server state vector, accepts client state vectors, marks rooms dirty after updates, flushes on explicit save, and flushes before deleting an empty room.
- `server/src/websocket/rooms.js` — rooms now carry load/dirty/save/revision state; `removeUserFromRoom()` no longer deletes a room before its save can flush; added `getRoom()` and `getRoomIds()`.
- `server/src/server.js` — flushes all active collaboration rooms during graceful shutdown.
- `client/src/hooks/useCollaboration.ts` — sends its state vector on join/reconnect, applies initial and incremental updates with the `remote` origin, uploads missing local state using the server state vector, avoids emitting while disconnected/unjoined, and sends binary Yjs updates instead of number arrays.
- `server/tests/collaboration.test.js` — switched test updates to `Y.XmlFragment`, and added persistence/reload, disconnect-flush, reconnect/state-vector, concurrent-edit, and revision-throttle tests.
- `docs/IMPLEMENTATION_HANDOVER.md` — this session log and status updates.

Commands run:

- `npm run lint` (root) → pass.
- `npm run type-check` (root) → pass.
- `prisma validate` → pass.
- `prisma generate` → pass.
- Imported `server/src/app.js` and checked `httpServer.listening` → `false`.
- WebSocket authorization harness → pass, 31 assertions.
- Persistence harness (mocked Prisma, real Yjs/rooms/handler) → pass, 11 assertions covering legacy seeding, `yjsState` persistence, derived content, eviction/reload, state-vector diff, disconnect flush, and empty-room deletion.
- `npm test --workspace=server` → not run against a real database; `TEST_DATABASE_URL` is unset and PostgreSQL/Docker are unavailable.

Tests added:

- Canonical Yjs state and derived content survive room eviction and reload.
- Pending edits are flushed when the last user disconnects.
- Reconnect exchanges state vectors in both directions and uploads offline edits.
- Concurrent edits from two clients converge in both clients and the stored snapshot.
- Rapid saves create only one revision within the throttle window.

Known issues / remaining risks:

- The integration suite has still not run against PostgreSQL. Run it before treating Phase 1b as fully verified.
- The committed migration is a full initial baseline. An existing development database that was created with `prisma db push` must be baselined with `prisma migrate resolve --applied 20261029200000_init` (after confirming its schema matches), or recreated; do not run destructive commands without approval.
- `Document.content` is now a derived plain-text snapshot, not sanitized HTML. Revision rendering/sanitization remains Phase 3.
- The REST `PATCH /documents/:id` path can still overwrite the derived `content` snapshot while `yjsState` remains canonical. Remove the duplicate REST autosave in Phase 2.
- The authorized role is cached at join time; revocation of an already-connected socket remains open.
- `cursor-update` and `awareness-update` still lack join/role checks.
- `document-save` is not rate-limited.
- The browser sync flow is type-checked but not runtime-tested; Playwright coverage remains Phase 5.

Next session:

- S3: client integration correctness (Phase 2).
- First task: align document/sharing/revision service response handling, use `document.userRole`, enforce read-only TipTap mode for viewers, fix sharing/revision contracts, and remove the duplicate REST autosave.
- Read: `client/src/services/document.service.ts`, `sharing.service.ts`, `revision.service.ts`, `client/src/pages/DocumentPage.tsx`, `client/src/components/Editor/CollaborativeEditor.tsx`, `client/src/hooks/useCollaboration.ts`, `server/src/controllers/**`, `server/src/services/document.service.js`, `server/src/services/sharing.service.js`.

### Session log — S3 — 2026-10-29

Status: implementation complete (commit `0c95908`); client static verification and production build pass. Integration tests remain blocked by the missing test database.

Changed files:

- `client/src/services/document.service.ts` — matches the server's `{ documents, count }` list payload and `{ document }` create/get/update payloads; creation supplies `userRole: OWNER` when the server omits it; metadata updates are title-only.
- `client/src/services/sharing.service.ts` — uses `/api/documents/:id/share`, returns `{ members }` / `{ member }`, and uses the DocumentMember `id` for role updates and removal.
- `client/src/services/revision.service.ts` — matches `{ revisions, count }` and `{ revision }`; uses the server's `author` field.
- `client/src/types/index.ts` — added `Document.userRole`, corrected `DocumentMember` to `{ id, role, user, createdAt? }`, and corrected `DocumentRevision` to `{ id, documentId?, content?, author, createdAt }`.
- `client/src/pages/DocumentPage.tsx` — removed the duplicate REST autosave path; uses `document.userRole`; passes read-only state into collaboration; shows a “View only” indicator.
- `client/src/hooks/useCollaboration.ts` — accepts `readOnly`, configures TipTap `editable`, keeps `setEditable()` in sync, marks reconnects that upload offline state as saving, surfaces save/auth/rate-limit errors, and keeps token refreshes from tearing down the in-memory Y.Doc.
- `client/src/components/Editor/CollaborativeEditor.tsx` — prevents focusing a read-only editor.
- `client/src/components/Editor/SaveStatus.tsx` — shows a Retry action when a save fails.
- `client/src/components/Editor/RevisionHistory.tsx` — uses `author`, no longer assumes a version field, and renders revision text safely as text instead of `dangerouslySetInnerHTML`.
- `client/src/components/Sharing/MemberList.tsx` — uses member IDs for role changes/removal and `member.user.id` for self-detection.
- `client/src/components/Sharing/ShareModal.tsx` — role-based owner check, member-ID semantics, upsert-safe member list updates, and an explicit owner row.
- `client/src/components/Dashboard/DocumentCard.tsx` — hides rename/share/delete actions that the current `userRole` cannot use.
- `client/src/services/api.ts` — skips refresh for auth endpoints, rejects queued requests when refresh fails, and avoids refresh loops.
- `client/src/services/socket.service.ts` — reuses the existing socket, resolves the newest access token on every connection attempt, and refreshes an expired token once before reconnecting.
- `client/vite.config.ts` — dev port is now 5173 to match `CLIENT_ORIGIN`, with `strictPort` to prevent silent CORS-breaking fallback.
- `client/src/index.css` — moved the font `@import` before Tailwind to remove the Vite CSS warning.
- `client/src/components/Editor/TitleEditor.tsx` — title input length aligned with the server's 500-character limit.
- `server/src/controllers/document.controller.js` and `server/src/services/document.service.js` — REST PATCH is now title-only and rejects `content`; document creation returns `userRole: OWNER`.
- `server/src/services/collaboration-persistence.service.js` and `server/src/websocket/index.js` — emit and broadcast `document-saved` after a successful debounced flush so clients can leave the saving state.
- `server/tests/document.test.js` and `server/tests/permissions.test.js` — editor updates now use titles, and a regression test asserts direct REST content writes are rejected.
- `server/package.json` — added a real `build` script (`prisma generate`) so the root build no longer targets a missing script.
- `docs/IMPLEMENTATION_HANDOVER.md` — this session log and status update.

Commands run:

- `npm run type-check` (root) → pass.
- `npm run lint` (root) → pass (client and server).
- `npm run build` (root) → pass; client `tsc && vite build` succeeded and server `prisma generate` succeeded. Only the pre-existing >500 kB chunk-size warning remains.
- `prisma validate` → pass.
- WebSocket authorization harness → pass, 31 assertions.
- Persistence harness (mocked Prisma, real Yjs/rooms/handler) → pass, 12 assertions, including the new `document-saved` event after a successful flush.
- `npm test` (root) → blocked before execution: `TEST_DATABASE_URL is required...`; all 4 suites fail at the guard. No database-backed tests were executed.

Tests added or updated:

- Server tests now assert editor title updates and reject direct REST `content` writes.
- Existing WebSocket persistence, reconnect, concurrent-edit, and revision-throttle tests remain in place but were not executed against PostgreSQL.

Known issues / remaining risks:

- Integration tests still cannot run: `TEST_DATABASE_URL` is unset and PostgreSQL/Docker are unavailable.
- The Phase 2 prompt said not to modify server production code. Three small server changes were necessary and are documented above: title-only REST updates to protect canonical Yjs state, a save-confirmation broadcast required by the client save indicator, and `userRole` on create responses for contract consistency.
- Revision version numbers, title snapshots, restore, and server-side sanitization remain Phase 3. Revision content is currently plain text and is rendered as text, not HTML.
- Revision list/detail authorization verifies the parent document but does not verify that the revision belongs to the `:id` document in the URL. This is not a data leak for users with access to both documents, but it should be tightened in Phase 3.
- The authorized socket role is cached at join time; revoking a connected user's membership still requires a rejoin/reconnect.
- `cursor-update` and `awareness-update` still lack join/role checks.
- `document-save` is not rate-limited.
- The client is type-checked and production-built, but the browser sync flow was not runtime-tested; Playwright coverage remains Phase 5.
- The Vite dev server now requires port 5173 to be free (`strictPort`); `CLIENT_ORIGIN` must remain `http://localhost:5173`.

Next session:

- S4: revision history and restore (Phase 3).
- First task: add revision version/title snapshots and author attribution, add an authorized restore endpoint that applies the restored text through a Yjs transaction, sanitize stored content, and add tests for restore permissions and malicious HTML.
- Read: `server/prisma/schema.prisma`, `server/src/services/revision.service.js`, `server/src/controllers/revision.controller.js`, `server/src/services/collaboration-persistence.service.js`, `server/src/websocket/handlers/collaboration.handler.js`, `client/src/components/Editor/RevisionHistory.tsx`, `client/src/services/revision.service.ts`.

### Session log — S4 — 2026-10-29

Status: implementation complete (commit `2543d37`); static checks, production build, and a mocked-Prisma restore harness pass. Integration tests remain blocked by the missing test database.

Changed files:

- `server/prisma/schema.prisma` — added `Document.revisionVersion` (document-scoped counter) and `DocumentRevision.version`, `title`, and optional `yjsState`; added `@@unique([documentId, version])`.
- `server/prisma/migrations/20261029210000_revision_history/migration.sql` — additive migration that backfills versions oldest-first per document, copies the current document title into existing rows, advances each document counter, then enforces the unique version constraint.
- `server/src/utils/sanitizeContent.js` — new `sanitizePlainText()`, `sanitizeRevisionContent()`, and `sanitizeTitle()` helpers; strips HTML comments, dangerous blocks, and tags while preserving comparisons such as `2 < 3 and 4 > 1`.
- `server/src/services/revision-snapshot.service.js` — shared revision selects, sanitized row construction, and `createRevisionInTransaction()` which increments the document counter and creates the versioned revision atomically.
- `server/src/services/revision.service.js` — versioned listing (newest first, capped at 100), sanitized previews, document-scoped revision lookup to block cross-document IDOR, authorized restore, and empty-room cleanup after REST restores.
- `server/src/services/collaboration-persistence.service.js` — automatic revisions now store version, title, sanitized content, Yjs state, and last-editor attribution; added `applyRevisionToDoc()`, Yjs snapshot cloning, plain-text fallback for legacy revisions, and restore-aware flushes.
- `server/src/websocket/rooms.js` — added `restorePromise` to the room model.
- `server/src/websocket/handlers/collaboration.handler.js` — `yjs-update` waits for an active restore before applying an edit.
- `server/src/websocket/index.js` — broadcasts `document-restored` with the resulting Yjs update and source revision.
- `server/src/controllers/revision.controller.js` and `server/src/routes/revision.routes.js` — added `POST /api/documents/:id/revisions/:revisionId/restore`; list/detail now use `requireDocumentAccess('VIEWER')`, restore uses `('EDITOR')`, and detail passes the URL document ID to the service.
- `server/src/api-docs/swagger.js` — documented version/title fields, sanitized content, and the restore endpoint.
- `server/tests/revisions.test.js` — new suite for creation, listing, preview, cross-document denial, restore, broadcast convergence, permissions, and malicious HTML.
- `server/tests/collaboration.test.js` — throttle test now asserts revision version, title snapshot, and author attribution.
- `client/src/types/index.ts` — `DocumentRevision` now includes `version` and `title`; added `RevisionRestoreResult`.
- `client/src/services/revision.service.ts` — added `restoreRevision()`.
- `client/src/components/Editor/RevisionHistory.tsx` — displays version/title, offers restore to OWNER/EDITOR only, renders revision content strictly as text, and reloads the list after a restore.
- `client/src/pages/DocumentPage.tsx` — passes `canRestore={canEdit(userRole)}`.
- `client/src/hooks/useCollaboration.ts` — applies `document-restored` updates with the `remote` origin.
- `README.md` — documented revision version/title/Yjs fields, the restore endpoint, and the restore scope.
- `docs/IMPLEMENTATION_HANDOVER.md` — this session log and status update.

Commands run:

- `prisma validate` → pass.
- `prisma generate` → pass.
- `npm run lint --workspace=server` → pass.
- `npm run type-check --workspace=client` → pass.
- `npm run lint --workspace=client` → pass.
- `npm run build` (root) → pass; client `tsc && vite build` and server `prisma generate` succeeded. Only the pre-existing >500 kB chunk-size warning remains.
- Imported `server/src/app.js` and checked `httpServer.listening` → `false`.
- Mocked-Prisma restore harness (real Yjs/rooms/services) → pass, 21 assertions covering viewer denial, version increments, title/author snapshots, Yjs restore, broadcast convergence, sanitized legacy restore, and empty-room cleanup.
- `npm test --workspace=server` → blocked before execution: `TEST_DATABASE_URL is required...`; all 5 suites failed at the guard, 0 tests ran. No database-backed tests were executed.

Tests added but not executed:

- Revision creation stores document-scoped versions, title snapshots, and author attribution.
- Revision listing is newest-first and omits content; detail returns sanitized content.
- A revision ID from another document returns 404 through the wrong document URL.
- Restore applies the snapshot through the canonical Yjs room, persists canonical state, advances the version, and creates a new revision.
- Connected collaborators receive `document-restored` and converge on the restored content.
- VIEWER can preview but cannot restore; non-members cannot list, preview, or restore; unauthenticated restore returns 401; OWNER can restore.
- Malicious HTML is stripped when stored, when read, and when restored.
- The collaboration throttle test asserts version 1, title snapshot, and author attribution.

Known issues / remaining risks:

- Integration tests still cannot run: `TEST_DATABASE_URL` is unset and PostgreSQL/Docker are unavailable. The new migration has not been applied or verified against a real database.
- An existing development database created with `prisma db push` must be baselined with `prisma migrate resolve --applied 20261029200000_init` after confirming its schema, or recreated; do not run destructive commands without approval.
- The restore update is broadcast before the database transaction commits. If persistence fails, the room is marked dirty and retried, but clients have already converged on the restored content; there is no rollback broadcast.
- Restore serialization uses an in-process `room.restorePromise`; it does not coordinate multiple server processes (the Yjs rooms are already single-process).
- Sanitization is deliberately regex-based and conservative. It strips any well-formed tag-like text from the derived plain-text snapshot; the canonical Yjs state is unchanged, so editor formatting survives.
- Restoring a revision replaces content only. The title snapshot is shown for context, but the current document title is preserved.
- Revision listing is capped at 100 entries; pagination remains future work.
- The authorized socket role is cached at join time; revoking membership on an already-connected socket still requires a rejoin/reconnect.
- `cursor-update` and `awareness-update` still lack join/role checks; `document-save` is not rate-limited. These remain Phase 4 concerns.
- The client restore path is type-checked and production-built, but the browser flow was not runtime-tested; Playwright coverage remains Phase 5.

Next session:

- S5: security and operations hardening (Phase 4).
- First task: reject placeholder secrets in production, hash refresh tokens at rest, add CSRF protection for cookie-based endpoints, and tune autosave/socket rate limits. Then verify migrations, production CORS, health/readiness checks, Docker, and CI.
- Read: `server/src/config/env.js`, `server/src/services/auth.service.js`, `server/src/middleware/rateLimiter.js`, `server/src/websocket/handlers/collaboration.handler.js`, `server/prisma/migrations/**`, `Dockerfile`/`docker-compose.yml` if present, and `.github/workflows/**` if present.

### Session log — S5 — 2026-10-29

Status: implementation complete (commit `d4ad875`); static checks, production build, CSRF unit tests, environment-validation tests, and the mocked-Prisma restore harness pass. Database-backed integration tests and Docker remain unverified because PostgreSQL and Docker are unavailable.

Changed files:

- `server/src/config/env.js` — validates `NODE_ENV`, requires explicit 32+ character JWT/cookie secrets in production, rejects known placeholders and low-variety secrets, requires distinct access/refresh secrets, requires `COOKIE_SECRET` in production, parses comma-separated `CLIENT_ORIGIN` origins, rejects wildcards and origins with paths, adds `TRUST_PROXY`, and raises the general API limit default to 1000.
- `server/src/utils/hash.js` — added `hashRefreshToken()` using HMAC-SHA256 keyed by `JWT_REFRESH_SECRET`.
- `server/src/services/auth.service.js` — stores, looks up, and revokes refresh tokens by hash; refresh rotation now uses a conditional `updateMany` so a replayed token cannot win a concurrent rotation.
- `server/prisma/schema.prisma` — `RefreshToken.token` renamed to `tokenHash @map("token")`; the index now references `tokenHash`. The database column name is unchanged.
- `server/src/middleware/csrf.js` — new double-submit CSRF helpers and `requireCsrf` middleware with timing-safe comparison.
- `server/src/controllers/auth.controller.js` — signs the refresh cookie, sets/rotates the readable `csrfToken` cookie on register/login/refresh, and clears both cookies on logout.
- `server/src/routes/auth.routes.js` — applies `authLimiter` only to register/login/refresh/logout and requires CSRF on refresh/logout.
- `server/src/app.js` — configurable trust proxy, multi-origin CORS with `X-CSRF-Token`, and a database-backed `/health/ready` endpoint.
- `server/src/websocket/index.js` — multi-origin Socket.IO CORS and an explicit 1 MiB `maxHttpBufferSize`.
- `server/src/websocket/handlers/collaboration.handler.js` — join (20/10s) and manual-save (10/10s) per-socket limits in addition to the existing update limit.
- `server/src/websocket/handlers/presence.handler.js` — presence events require a joined room, sanitize cursors/colors/positions/status, bound awareness payloads, and rate-limit cursors (50/5s) and awareness (20/5s).
- `server/src/api-docs/swagger.js` — documented the CSRF header and 403 responses for refresh/logout.
- `client/src/services/api.ts` — production defaults to same-origin URLs, injects `X-CSRF-Token` on refresh/logout, and sends the CSRF header on the raw refresh call.
- `client/src/services/socket.service.ts` — production defaults to a same-origin Socket.IO URL.
- `server/package.json` — moved `prisma` to runtime dependencies, added `db:deploy`, and added `--runInBand` so DB-backed suites do not clean the same test database concurrently.
- `server/Dockerfile`, `client/Dockerfile`, `docker-compose.yml`, `.dockerignore` — both images now build from the repository root so `npm ci` can use the workspace lockfile; the server entrypoint applies `prisma migrate deploy`; compose waits for database/server health, forces `TRUST_PROXY=1`, requires `POSTGRES_PASSWORD`, and keeps client API/socket traffic same-origin through nginx.
- `server/docker-entrypoint.sh` — new migration-then-start entrypoint.
- `.github/workflows/ci.yml` — installs, validates/generates Prisma, applies migrations to an isolated PostgreSQL service, lints, type-checks, builds, and runs the server tests.
- `server/tests/auth.test.js` — signed-cookie parsing, CSRF header/403 cases, refresh rotation/replay, and hashed-token storage assertions.
- `server/tests/collaboration.test.js` — save rate limit, unjoined presence drop, sanitized awareness relay, and cursor rate limit.
- `server/tests/csrf.test.js` — new unit suite for token generation and double-submit validation.
- `server/tests/env-validation.test.js` and `server/tests/fixtures/load-env.mjs` — new child-process regression tests for production secret/origin validation.
- `server/tests/health.test.js` — new liveness/readiness tests.
- `server/tests/env.cjs` — deterministic test cookie secret and client origin.
- `.env.example`, `README.md` — documented secret rules, CSRF, hashed refresh tokens, health probes, migrations, Docker build context, and testing requirements.

Commands run:

- `npm install --package-lock-only --offline --no-audit --no-fund` → pass (`up to date`). The first online attempt exceeded 180s; the resulting lockfile diff was the intended 1 insertion / 7 deletions (Prisma moved from dev to runtime).
- `prisma validate` → pass.
- `prisma generate` → pass.
- `npm run lint --workspace=server` → pass.
- `npm run type-check --workspace=client` → pass.
- `npm run lint --workspace=client` → pass.
- `npm run build` (root) → pass; client `tsc && vite build` and server `prisma generate` succeeded. Only the pre-existing 819 kB chunk-size warning remains.
- Imported `server/src/app.js` → pass (`httpServer.listening === false`).
- Targeted Jest: `tests/env-validation.test.js tests/csrf.test.js --runInBand` → 15/15 tests passed.
- Mocked-Prisma revision restore harness → pass, 21 assertions.
- `npm test --workspace=server` → blocked before execution: `TEST_DATABASE_URL is required...`; all 8 suites failed at the guard, 0 tests ran. PostgreSQL is also unreachable at `localhost:5432`.
- `docker --version` / `docker compose version` → unavailable on this host; images and compose were not built or run.

Tests added but not executed:

- Register/login set signed refresh and CSRF cookies.
- Refresh succeeds with matching CSRF header and rotates both cookies.
- Refresh/logout return 403 without or with a mismatched CSRF header.
- A replayed refresh token returns 401 after rotation.
- The database stores a 64-character keyed hash, not the raw refresh token.
- Logout clears both cookies and revokes the stored token.
- `/health` is live without the database; `/health/ready` reports the database up.
- Manual saves and cursor updates are rate-limited; unjoined sockets cannot relay presence; awareness payloads are sanitized.
- The full auth/document/permission/revision/collaboration suites.

Known issues / remaining risks:

- Database-backed tests still cannot run locally: `TEST_DATABASE_URL` is unset and PostgreSQL/Docker are unavailable. The Phase 3 and Phase 4 migrations have not been applied to a real database in this session.
- Docker images and the new root-context builds were not executed because Docker is unavailable. The Dockerfiles now depend on the repository root as build context; building with `context: ./server` or `./client` will fail.
- Existing refresh tokens stored as raw JWTs will stop validating after deployment; users must log in again. Existing CSRF-less sessions also require re-login.
- The CSRF cookie rotates on every refresh. Concurrent refreshes in multiple tabs can race; the losing tab may be redirected to login. The single-tab refresh queue prevents this within one tab.
- CSRF and refresh cookies use `SameSite=Strict` in production. Cross-site frontend/API deployments must use the documented same-origin nginx setup (or change the cookie policy deliberately).
- The production origin validator warns, but does not fail, when `CLIENT_ORIGIN` contains localhost. `.env.example` includes both Vite and Docker localhost origins for clean-host convenience; replace them with the public origin before a real deployment.
- The authorized socket role is still cached at join time; revoking membership requires a rejoin/reconnect.
- Yjs rooms remain single-process; rate limits and presence state are per socket in one process.
- CI was added but not executed on GitHub in this session. It uses an isolated PostgreSQL service and `prisma migrate deploy`.
- Browser/Playwright coverage remains Phase 5.

Next session:

- S6: end-to-end quality (Phase 5).
- Add Playwright coverage for login, dashboard, editing, sharing, revisions, and reconnect; polish loading/saving/error/offline UX; review responsive layout and accessibility; run the full verification suite.
- Do not change server contracts unless a test exposes a real defect; if it does, fix the smallest cause and document it.

### Session log — S6 — 2026-10-30

Status: Phase 5 implementation complete (commit `eb2a8f0`). Static checks, the production build, the E2E type-check, and Playwright test discovery pass. The 26-test Playwright suite was not executable at the time of this entry because PostgreSQL was unreachable; runtime verification is recorded in S6b below.

Changed files:

- `playwright.config.ts` — isolated E2E API (`5001`) and client (`5174`) servers, single worker for deterministic real-time tests, Chromium project, HTML/list reporters, failure traces/screenshots/videos, and CI retries.
- `e2e/support/env.ts` — port parsing, shared base URLs, and a safety guard that rejects an E2E database whose name does not contain `e2e`/`test` or that matches `DATABASE_URL`.
- `e2e/support/start-api.mjs` — refuses to use the application database from the environment, `server/.env`, or root `.env`; applies `prisma migrate deploy`; starts the API with test-only secrets, high rate limits, `REVISION_MIN_INTERVAL_MS=0`, and short Socket.IO ping intervals.
- `e2e/support/api.ts` — unique user/document helpers, auth/document/share API helpers, and polling helpers for persisted content, title, and absence of restored content.
- `e2e/support/ui.ts` — UI login/register/logout, editor readiness, save-cycle and connection/presence waits, toasts, and horizontal-overflow assertions.
- `e2e/auth.spec.ts` — guest redirects, registration, inline validation plus server error, logout, authenticated redirects, and login.
- `e2e/dashboard.spec.ts` — owned-document listing, create, search/clear, keyboard rename menu, delete cancel/confirm, and retryable list-load failure.
- `e2e/editing.spec.ts` — autosave plus reload persistence, title rename, two-browser real-time sync, and presence.
- `e2e/sharing.spec.ts` — invite viewer/read-only enforcement, viewer-to-editor promotion plus rejoin, share-dialog focus trap/Escape/focus restoration, and server-side 403 for viewer rename.
- `e2e/revisions.spec.ts` — v1/v2 creation, preview, restore to v3, persisted restored content after reload, and drawer focus management.
- `e2e/reconnect.spec.ts` — offline banner, offline editing, reconnection, server convergence, and reload persistence.
- `e2e/resilience.spec.ts` — retryable document-metadata failure and unauthorized-document redirect/toast.
- `e2e/responsive.spec.ts` — 390 px login, dashboard action-menu/overflow behavior, and editor controls/presence visibility.
- `tsconfig.e2e.json` — strict type-checking for Playwright specs and configuration; wired into the root `type-check` script.
- `client/src/components/UI/Modal.tsx`, `ConfirmDialog.tsx` — portal focus trap, Escape handling, body-scroll lock, focus restoration, `aria-modal`, labels, and accessible confirmation dialogs.
- `client/src/components/Dashboard/DocumentCard.tsx` — keyboard action menu, focus return, arrow navigation, mobile-always-visible action button, and `window.document` use where the prop shadows the global.
- `client/src/pages/DashboardPage.tsx` — retryable inline list error, refresh state, responsive topbar, and accessible sections/actions.
- `client/src/pages/DocumentPage.tsx` — retryable metadata-load error, read-only title/editor behavior, connection/save status, responsive actions, and accessible history/share triggers.
- `client/src/components/Editor/CollaborativeEditor.tsx` — explicit editor loading, offline banner, connection error with reload action, and read-only behavior.
- `client/src/components/Editor/SaveStatus.tsx` — `status`/`alert` semantics, live-region labels, retry action, and screen-reader connection text.
- `client/src/components/Editor/TitleEditor.tsx` — read-only heading, focused rename input, labels, and busy state.
- `client/src/components/Editor/RevisionHistory.tsx` — drawer focus trap, Escape handling, focus restoration, retryable load error, accessible preview, restore confirmation, and busy states.
- `client/src/components/Sharing/ShareModal.tsx`, `MemberList.tsx` — labeled invite controls, loading/error/retry states, role labels, focus behavior, and accessible member actions.
- `client/src/components/Editor/PresenceBar.tsx` — responsive presence, keyboard tooltips, and accessible user labels.
- `client/src/pages/LoginPage.tsx`, `RegisterPage.tsx` — labeled fields, `aria-invalid`/`aria-describedby`, inline alerts, busy states, and responsive layout.
- `client/src/hooks/useCollaboration.ts` — return `null` until the Yjs editor is ready, report offline/saving states accurately, and keep socket authentication current.
- `client/src/hooks/useDocument.ts` — `fetchOnMount` option for create-only consumers, explicit load errors, and refresh state.
- `client/src/context/AuthContext.tsx` — one shared bootstrap promise prevents React StrictMode's double mount effect from racing refresh-token rotation and signing the user out.
- `client/src/index.css` — global `:focus-visible` styling and reduced-motion support.
- `client/vite.config.ts` — configurable dev host/port/API proxy target for isolated E2E runs; defaults remain `localhost:5173` and `http://localhost:5000`.
- `server/src/services/collaboration-persistence.service.js` — configurable revision interval; production default remains 30 seconds.
- `server/src/websocket/index.js` — configurable Socket.IO ping interval/timeout; production defaults remain 10 seconds/30 seconds.
- `package.json`, `package-lock.json` — `@playwright/test@1.64.1`, `test:e2e`, `test:e2e:list`, `test:e2e:type-check`, and E2E type-checking in root `type-check`.
- `.gitignore` — Playwright report/artifact/cache directories.
- `.env.example`, `README.md` — E2E database/ports, safety guard, one-time setup, commands, and coverage.
- `.github/workflows/ci.yml` — new isolated E2E job (PostgreSQL service, Prisma generation, E2E type-check, Chromium, Playwright run, artifact upload); the existing verify job now runs root type-checking.

Commands run:

- `npm run build` → pass. Client built 1,984 modules; only the pre-existing 833.28 kB chunk-size warning remains. Server `prisma generate` passed.
- `npm run lint` → pass (client and server).
- `npm run type-check` → pass (client and E2E specs).
- `npx tsc --noEmit -p tsconfig.e2e.json` → pass.
- `npx playwright test --list` → pass; 26 tests in 8 files.
- `npx playwright install chromium` → pass after one 30-second download timeout and retry. Chrome for Testing 156.0.8078.4, FFmpeg, Chrome Headless Shell, and Winldd are installed.
- `Test-NetConnection 127.0.0.1:5432` → `TcpTestSucceeded=False`.
- `Get-Command psql, pg_isready` → not found.
- `git diff --check` → pass.
- `npm run test:e2e` → not run because no PostgreSQL server/database is available.

Tests added but not executed:

- Guest routes redirect to login; register/login/logout work through the UI; invalid credentials show an accessible server alert; authenticated users are redirected away from auth pages.
- Dashboard lists owned documents, creates one, filters/clears search, renames through the keyboard menu, cancels and confirms deletion, and retries a failed list load.
- Autosave persists content and survives reload; title rename persists; two browsers converge in real time and show presence.
- Owner invites a viewer; viewer is read-only in the editor and receives 403 from the API; promotion to editor works after rejoin.
- Revisions v1/v2 are created, v1 previews correctly, restore creates v3, restored content survives reload, and the drawer manages focus.
- Offline edits are retained, shown as offline, synced after reconnect, and survive reload.
- Metadata-load failure is retryable; inaccessible documents redirect to the dashboard with a toast.
- Mobile login/dashboard/editor fit 390 px without horizontal overflow; dashboard actions are visible on touch layouts; desktop-only presence is hidden.

Defects found and fixed:

- React StrictMode invoked the auth bootstrap twice. Because refresh tokens rotate and the old token is revoked conditionally, the second refresh could revoke the first and clear the session. `AuthContext` now shares a single bootstrap promise across effect invocations.
- The new CI E2E job initially did not generate the Prisma client or type-check the E2E specs. Both steps were added; the verify job now runs root `type-check`.
- No server API contract was changed. The only server changes are test-configurable timing knobs whose production defaults are unchanged.
- E2E determinism required waiting for `Saving…` before `Saved`, failing every StrictMode-duplicated load request until retry, and closing the revision drawer with its button after the confirmation dialog unmounts.

Known issues / remaining risks:

- The Playwright suite has not run against a real database, API, or browser. The browser is installed, but the suite still requires PostgreSQL and an existing `collab_docs_e2e` database; the launcher applies migrations but cannot create the database.
- The CI E2E job has not run on GitHub. It may still expose runtime or timing defects.
- Database-backed Jest suites remain blocked: `TEST_DATABASE_URL` is unset and PostgreSQL is unavailable. Phase 3/4 migrations have not been applied to a real database in this environment.
- E2E data is not cleaned between runs. Unique users/titles avoid collisions, but the E2E database grows over time.
- E2E uses high rate limits, a zero revision interval, and short socket ping intervals. These settings are confined to `e2e/support/start-api.mjs`.
- The E2E suite runs against the Vite development server and proxy, not the production build or nginx setup.
- Responsive coverage is a single 390 px viewport; tablet, landscape, zoom, and manual screen-reader testing remain.
- Accessibility work is structural/automated (labels, live regions, focus traps, keyboard menus); no manual screen-reader audit was performed.
- The multi-tab refresh-token rotation race documented in S5 remains; the single-tab queue and StrictMode bootstrap fix do not coordinate separate tabs.
- Yjs rooms remain single-process; socket roles are cached at join; Docker images/compose remain unbuilt and unrun.
- The pre-existing large client chunk warning remains.

Next session:

- Provision PostgreSQL, create `collab_docs_e2e`, then run `npm run test:e2e` and fix failures without weakening assertions.
- Set `TEST_DATABASE_URL` to a separate test database, run `npm test --workspace=server`, and verify the Phase 3/4 migrations against a real database.
- Push and run the CI verify and E2E jobs; capture and fix any CI-only failures.
- Build and run the Docker images/compose from a clean host, then perform manual screen-reader and tablet/landscape checks.

### Session log — S6b — 2026-10-30 (runtime verification)

Status: Phase 5 runtime verification complete. The full Playwright suite passes 26/26 and the full server Jest suite passes 96/96 against a real PostgreSQL 16.14 instance. Build, lint, type-check, and `git diff --check` also pass. No server API contract was changed.

Environment:

- Temporary portable PostgreSQL 16.14 cluster at `C:\Users\suman\AppData\Local\Temp\opencode\pg-embed`, listening on `127.0.0.1:5432`.
- Databases `collab_docs_e2e` and `collab_docs_test` created; migrations applied by the E2E launcher and the test setup.
- E2E ran through the Vite development server on `5174` and the isolated API on `5001`, with Chromium 156.0.8078.4.

Changed files:

- `server/src/utils/jwt.js` — refresh tokens now include a unique `jti`.
- `server/tests/auth.test.js` — unit coverage for unique refresh tokens and a regression test for immediate rotation after login.
- `client/src/services/auth.service.ts` — `getMe()` accepts an explicit access token for bootstrap.
- `client/src/context/AuthContext.tsx` — passes the freshly refreshed token to `/api/auth/me` instead of relying on the not-yet-populated store.
- `server/src/websocket/index.js` — Socket.IO `maxHttpBufferSize` now leaves 64 KiB of headroom above `MAX_YJS_UPDATE_BYTES`, so oversized updates reach the handler and receive a structured `UPDATE_TOO_LARGE` error.
- `client/src/hooks/useCollaboration.ts` — removed the nonfunctional `CollaborationCursor` configuration that crashed editor creation; the server relays presence but not Yjs awareness state.
- `client/src/components/Editor/TitleEditor.tsx` — constrained the title flex child so long titles truncate instead of causing horizontal overflow on mobile.
- `e2e/support/fixtures.ts` — shared fixture that blocks external Google Fonts; exported helper also used by manually created browser contexts.
- `e2e/support/ui.ts` — `loginViaUi` waits for the dashboard shell instead of the document-list heading, which is hidden during the retryable error state.
- All eight `e2e/*.spec.ts` files — use the shared fixture; editing/sharing manual contexts block external fonts.
- `README.md` — presence description no longer claims colored cursor positions.
- `docs/IMPLEMENTATION_HANDOVER.md` — this verification log and status update.

Commands run and results:

- `npm run test:e2e` → **26 passed** (2.7 minutes), 8 spec files, Chromium, single worker.
- `$env:TEST_DATABASE_URL='postgresql://postgres:postgres@127.0.0.1:5432/collab_docs_test?schema=public'; npm test --workspace=server` → **96 passed**, 8 suites (102.279 seconds).
- `npm run build` → pass; client built 1,983 modules (828.52 kB chunk-size warning remains), server Prisma client generated.
- `npm run lint` → pass (client and server).
- `npm run type-check` → pass (client and E2E specs).
- `git diff --check` → pass (only Git's expected LF→CRLF notices).
- Focused checks: auth spec 6/6; editing autosave + dashboard retry 2/2; responsive spec 3/3.

Defects found and fixed:

- Refresh tokens generated in the same second were byte-identical because JWT `iat` has second precision. Refresh rotation stores token hashes under a unique constraint, so the duplicate caused immediate-rotation failures and sign-outs. Added `jti` plus unit and integration regressions.
- Auth bootstrap refreshed the access token but called `/api/auth/me` before writing it to the store, so the request interceptor sent no credentials and the session was cleared. The refreshed token is now passed explicitly.
- Socket.IO's transport limit equaled the application's Yjs update limit. Frames just over the limit were dropped by the transport before the handler could emit `UPDATE_TOO_LARGE`. Added bounded headroom above the application limit.
- Creating the Tiptap editor crashed in `awarenessStatesToArray` because `CollaborationCursor` was configured with a stub awareness provider lacking `states`. The server does not relay Yjs awareness, so the nonfunctional cursor extension was removed; presence remains available through the server presence list.
- Long document titles overflowed the 390 px editor header because the truncating span was a flex item with the default `min-width: auto`. Added `min-w-0`/width constraints to the title control.
- The dashboard retry test failed in its login helper because the “My Documents” heading is intentionally hidden while the list is in an error state. The helper now waits for the persistent dashboard shell.
- External Google Fonts could delay the page `load` event in restricted/offline environments. The shared Playwright fixture aborts those requests for every context, including manually created collaborator/viewer contexts.

Known issues / remaining risks:

- The GitHub CI E2E job has still not run; local Windows results may not capture Linux CI timing or service-container behavior.
- Docker images/compose remain unbuilt and unrun.
- Remote cursor rendering is not implemented. The server relays cursor/awareness events, but the client has no Yjs awareness transport; only the presence list is shown. Implementing it requires a deliberate client/server awareness design rather than the removed stub.
- E2E data is not cleaned between runs; unique users/titles avoid collisions but the database grows. The PostgreSQL cluster used here is temporary and lives under the OS temp directory.
- E2E runs against the Vite development server and proxy, not the production build or nginx.
- Responsive coverage is one 390 px Chromium viewport; tablet, landscape, zoom, Firefox/WebKit, and manual screen-reader testing remain.
- The multi-tab refresh-token rotation race from S5 remains; Yjs rooms are single-process and socket roles are cached at join.
- The pre-existing large client chunk warning remains.

Next session:

- Push the verification fixes and run the CI verify and E2E jobs; fix any CI-only failures.
- Build and run Docker images/compose from a clean host.
- Perform manual screen-reader and tablet/landscape checks.
- If remote cursors are required, design and test a real awareness transport instead of re-enabling the removed stub.

### Session log — S7 — 2026-10-31 (Phase 6 local production readiness)

Status: complete for the local-only scope. Docker and GitHub Actions CI were explicitly deferred because Docker is not installed and no Git remote is configured.

Environment:

- Local PostgreSQL 16.14 on `127.0.0.1:5432`, using the temporary portable cluster at `C:\Users\suman\AppData\Local\Temp\opencode\pg-embed`.
- Databases: `collab_docs` (application), `collab_docs_e2e` (Playwright), and `collab_docs_test` (Jest).
- Node.js v24.14.1; repository root `C:\MultiUser Doc SYS`.

Changed files:

- `server/nodemon.json` — removed the stale `"exec": "node src/app.js"` override. Nodemon was starting `src/app.js`, which only exports the server, so it exited without listening. `npm run dev` now starts `src/server.js`.
- `.env`, `server/.env` — local-only and Git-ignored. `DATABASE_URL` password changed from `password` to `postgres` to match the local cluster.
- `docs/IMPLEMENTATION_HANDOVER.md` — this log, the Phase 6 plan, and the status update.

Database setup:

- Created the missing `collab_docs` database.
- `npm run db:deploy --workspace=server` → both migrations applied (`20261029200000_init`, `20261029210000_revision_history`).
- `npm run db:seed --workspace=server` → demo users `alice@example.com`, `bob@example.com`, `carol@example.com` (password `password123`) and documents “Project Proposal” and “Research Notes”.

Commands run and results:

- `npm run build` → pass. Client `tsc && vite build` built 1,983 modules; the pre-existing 828.52 kB chunk-size warning remains. Server `prisma generate` passed.
- `npm run lint` → pass (client and server).
- `npm run type-check` → pass (client and E2E specs).
- `git diff --check` → pass (only Git's expected LF→CRLF notice).
- `$env:TEST_DATABASE_URL='postgresql://postgres:postgres@127.0.0.1:5432/collab_docs_test?schema=public'; npm test --workspace=server` → **96 passed**, 8 suites (49.752 seconds).
- `npm run test:e2e` → **26 passed** (1.6 minutes), 8 spec files, Chromium, single worker, isolated API on `5001` and Vite on `5174`, database `collab_docs_e2e`.
- Development smoke test (`npm run dev`, `http://localhost:5173`) → login, dashboard, open “Project Proposal”, edit/save, reload persistence, and revision drawer passed with no page errors.
- Production smoke test → API started with `NODE_ENV=production` on `5000` with temporary strong secrets; `client/dist` served over HTTPS on `8443` through a temporary Vite preview proxy (self-signed certificate, `/api` and `/socket.io` proxied to the API). Login, edit/save, reload persistence through the secure refresh cookie, and the revision drawer passed with no page errors.

Defects found and fixed:

- `server/nodemon.json` overrode the entry point with `src/app.js`. Nodemon started the module, which does not call `listen`, then reported a clean exit. Removed the override so the documented `npm run dev` flow works.
- The local Git-ignored `.env` files used the wrong database password for the local cluster. Corrected them; no tracked secret was changed.
- Production configuration correctly rejected the development `JWT_ACCESS_SECRET` as a placeholder. The smoke test supplied temporary strong secrets; `server/.env` remains development-only.

Known issues / remaining risks:

- Docker is not installed, so `docker-compose.yml` and both Dockerfiles were not built or run.
- No Git remote is configured, so `.github/workflows/ci.yml` was not executed on GitHub.
- The local PostgreSQL cluster is temporary and lives under the OS temp directory; it is not a durable deployment or backup target.
- The production smoke test used Vite's HTTPS preview proxy, not the committed nginx configuration. nginx SPA fallback, static caching, and WebSocket proxying remain unverified.
- The production smoke test used a self-signed certificate and temporary secrets. It did not test public DNS, a real TLS certificate, backups, or migration rollback.
- E2E data is not cleaned between runs. `collab_docs_e2e` had accumulated 126 users, 84 documents, and 15 revisions at the last check; unique fixtures avoid collisions, but retention remains future work.
- The multi-tab refresh-token rotation race, single-process Yjs rooms, join-time cached socket roles, remote cursor rendering, manual screen-reader testing, tablet/landscape checks, and Firefox/WebKit coverage remain as previously documented.
- The pre-existing large client bundle warning remains.

Next session:

- Adopt a durable PostgreSQL instance (Neon, Supabase, or a permanent local cluster) and set `DATABASE_URL`, `TEST_DATABASE_URL`, and `E2E_DATABASE_URL`; keep test database names containing `e2e` or `test`.
- Install Docker or provide a Docker host, then build and run the compose stack and verify nginx, `/health/ready`, REST, and Socket.IO.
- Add a Git remote and run the CI verify and E2E jobs; fix Linux-only failures.
- Perform manual screen-reader, tablet/landscape, and Firefox/WebKit checks.

### Session log - S8 - 2026-12-05 (permanent local PostgreSQL)

Status: complete. PostgreSQL now runs from a permanent, per-user installation instead of the OS temp directory. The users, documents, memberships, and revisions found in the surviving `pg-demo2` cluster were preserved. Development smoke tests, server Jest 96/96, Playwright 26/26, build, lint, and type-check all pass.

Environment:

- PostgreSQL 16.16 portable install at `C:\Users\suman\AppData\Local\collab-docs\postgres\16`.
- Cluster data at `...\postgres\data`, logs at `...\postgres\logs\postgres.log`.
- One-time recovery export at `...\postgres\backup\collab_docs-export-2026-12-05T09-53-21-080Z.json`.
- Databases: `collab_docs` (application), `collab_docs_test` (Jest), and `collab_docs_e2e` (Playwright).
- Listens on `127.0.0.1:5432` only. No Windows service, administrator rights, Docker, or cloud database is required.
- The superuser password and all connection URLs live only in the Git-ignored `.env` files.

Recovery and migration:

- The original `pg-embed` cluster under `%TEMP%\opencode` had lost its `PG_VERSION` and data files; it was unrecoverable.
- An intact `pg-demo2` cluster (PostgreSQL 19 beta) still contained `collab_docs`. It was started read-only for inspection and then exported.
- The public application tables were exported to JSON: 3 users, 3 documents, 3 memberships, and 2 revisions. `bytea` values such as `documents.yjs_state` were preserved as base64. Refresh tokens were intentionally excluded.
- The new 16.16 cluster was initialized, the three databases were created, both Prisma migrations were applied, and the rows were imported in foreign-key order.
- Verification confirmed the counts, the three demo accounts, all document titles, both revisions, and the 1,275-byte Yjs state for “Project Proposal” (`content_format = yjs-xml-fragment`, `revision_version = 2`).
- Because refresh tokens were skipped, all users must sign in again.
- `pg-demo2` and the JSON export are retained until the new cluster is fully accepted and cleanup is approved.

Changed files:

- `scripts/pg-common.ps1`, `scripts/pg-start.ps1`, `scripts/pg-stop.ps1`, `scripts/pg-status.ps1` - new lifecycle scripts for the portable cluster.
- `package.json` - added `db:start`, `db:stop`, and `db:status`.
- `e2e/support/start-api.mjs` - resolves `E2E_DATABASE_URL` from the environment or the Git-ignored `server/.env` / root `.env` instead of requiring the old hard-coded credentials.
- `.env`, `server/.env` - local-only and Git-ignored; point `DATABASE_URL`, `TEST_DATABASE_URL`, and `E2E_DATABASE_URL` at the new cluster.
- `README.md` - documents the portable PostgreSQL lifecycle, data locations, and E2E configuration.
- `docs/IMPLEMENTATION_HANDOVER.md` - this log and status update.

Commands run and results:

- `npm run db:status` → running; `npm run db:start` → already running; `npm run db:stop` then `npm run db:start` → clean restart with all preserved rows intact.
- `npm test --workspace=server` → **96 passed**, 8 suites (42.9 seconds), using `TEST_DATABASE_URL` from `server/.env`.
- `npm run test:e2e` → **26 passed** (1.3 minutes), 8 spec files, Chromium, single worker; the launcher resolved `E2E_DATABASE_URL` from `server/.env` and applied migrations.
- Development UI smoke test (`npm run dev`, `http://localhost:5173`) → signed in as `alice@example.com`; opened “Project Proposal”, “Research Notes”, and “Cloud Migration Plan”; created a temporary document, saved an edit, verified it after reload, then deleted it; no page errors.
- `npm run build` → pass; client built 1,983 modules. The pre-existing 828.52 kB chunk-size warning remains.
- `npm run lint` → pass (client and server).
- `npm run type-check` → pass (client and E2E specs).
- `git diff --check` → pass (only Git's expected LF→CRLF notices).

Known issues / remaining risks:

- The cluster does not start automatically after a reboot; run `npm run db:start`.
- There is no scheduled backup yet. The JSON export is a one-time recovery artifact, not a backup policy.
- E2E data still accumulates in `collab_docs_e2e`; unique fixtures avoid collisions.
- `pg-demo2` still occupies space under `%TEMP%\opencode` until cleanup is approved.
- Remote cursor rendering, socket role revalidation, the multi-tab refresh-token race, single-process Yjs rooms, Docker, and CI remain open as previously documented.

Next session:

- Resume the collaboration roadmap: remote cursors/awareness first, then socket role revalidation, then the multi-tab refresh-token fix.
- Or move to production deployment once a database host, Docker, and a Git remote are available.
- Optionally remove `pg-demo2` and the temporary export after accepting the permanent cluster, and add a scheduled `pg_dump` backup.

### Session log - S9 - 2026-12-05 (Neon cloud database and Render production prep)

Status: **deployed and verified in production** at https://collab-docs-0dzb.onrender.com. Neon hosts the database, Render runs the single-origin app, and GitHub Actions is green.

Cloud database:

- Neon project in `us-east-2` (PostgreSQL 18.7). Databases created: `collab_docs` (production), `collab_docs_test`, and `collab_docs_e2e`.
- Both Prisma migrations were applied to all three databases.
- A data-only local dump was restored into `collab_docs`: 4 users, 3 documents, 4 memberships, and 12 revisions. `refresh_tokens` and `_prisma_migrations` were excluded.
- Verification: all three documents are present with their Yjs state (`Project Proposal` 1,974 bytes, `Research Notes` 691 bytes, `Cloud Migration Plan` 1,265 bytes). Refresh-token count is 0, so users sign in again.
- `server/.env` now points `DATABASE_URL` at the Neon direct endpoint. `TEST_DATABASE_URL` and `E2E_DATABASE_URL` stay on the isolated local databases because the Jest suite's 5-second per-test timeout is too short for the India-to-us-east-2 round trip and the suite is destructive. CI continues to use an ephemeral PostgreSQL service.

Production serving and release:

- `server/src/app.js` serves `client/dist` with an SPA fallback only when `NODE_ENV=production`. `/api`, `/socket.io`, and `/health` are excluded. Hashed `/assets` are immutable for one year; `index.html` is `no-cache`.
- `server/src/config/env.js` falls back to `RENDER_EXTERNAL_URL` when `CLIENT_ORIGIN` is unset.
- Added `render.yaml` (Ohio, free plan, Node 24.14.1, health check `/health/ready`) and `.node-version`.
- Build command explicitly includes dev dependencies so Vite and TypeScript are available during the Render build.
- `.gitignore` now covers `.env.*`, database dumps, and backup directories while keeping `.env.example` tracked.
- Commit `f2442ae` was pushed to the public repository https://github.com/Blue-Phoenix82/collab-docs. GitHub Actions `verify` and `e2e` both passed, and passed again for the deployment-record commit `3abc514`.
- Render web service `srv-dca24j97lnhs73a46bp0` (Ohio, free, Node 24.23.0, auto-deploy from `main`) builds with `npm ci --include=dev && npm run build` and starts with `npm run db:deploy --workspace=server && node server/src/server.js`.
- First deploy failed with `P1012: Environment variable not found: DATABASE_URL`. The manual service had **no environment variables at all**. Added `NODE_ENV`, `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `COOKIE_SECRET`, `TRUST_PROXY`, `JWT_ACCESS_EXPIRY`, `JWT_REFRESH_EXPIRY`, and `LOG_LEVEL`; the next deploy went live.
- The service was created manually, so Render's health check path is empty. Set **Settings → Health Check Path** to `/health/ready` if you want Render to gate deploys on readiness.

Verification run:

- Local: `npm run build`, `npm run lint`, `npm run type-check` - pass; Jest **96/96**; Playwright **26/26**.
- Production HTTPS on `https://collab-docs-0dzb.onrender.com`: `/health/ready` reports `database: up`; `/` and an arbitrary client route return the built app; `/assets/index-*.js` returns `public, max-age=31536000, immutable`; `index.html` is `no-cache`; `/api/does-not-exist` returns JSON 404; login as `alice@example.com` returns `HttpOnly; Secure; SameSite=Strict` refresh and CSRF cookies; all three documents load.
- Authenticated Socket.IO over the `websocket` transport succeeded (not just polling): joined `Project Proposal` and received the preserved Yjs state of exactly 1,974 bytes and a 27-byte state vector.

Known issues / remaining work:

- The current service is connected as a **public repository**, so GitHub pushes do not trigger deploys. Commit `3abc514` was deployed with **Manual Deploy**. Connect the Render GitHub App or keep deploying manually.
- `/health/ready` is not configured as the Render health check because the service was created manually; the blueprint would set it.
- The Neon direct connection from this network was intermittently slow; production queries are acceptable but the full Jest suite is not reliable against Neon from here.
- `@neon/config`, `@neon/env`, and `neon.ts` appeared in the working tree during this session and are not part of the deployment commit.
- Free-tier caveats remain: Render sleeps after inactivity and Neon can suspend when idle; no backup schedule or uptime monitor yet.
- The local PostgreSQL cluster is still running and still required for tests.

Next session:

- Set the Render health check path to `/health/ready`.
- Add a Neon backup/PITR policy and an uptime monitor for the public URL.
- Resume the collaboration roadmap: remote cursors/awareness, socket role revalidation, and the multi-tab refresh-token race.
