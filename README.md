# Collaborative Docs Platform

<div align="center">

![Collaborative Docs](https://img.shields.io/badge/version-1.0.0-blue)
![License](https://img.shields.io/badge/license-MIT-green)
![Node](https://img.shields.io/badge/node-24.x-brightgreen)
![React](https://img.shields.io/badge/react-18.x-61dafb)
![PostgreSQL](https://img.shields.io/badge/postgresql-16-336791)

**A production-quality, multi-user collaborative document management and real-time editing platform.**

Simplified Google Docs-style platform with real-time collaboration, role-based access control, presence indicators, version history, and auto-save.

</div>

---

## ✨ Features

| Feature | Description |
|---------|-------------|
| 🔐 **Secure Auth** | JWT + bcrypt, HttpOnly refresh tokens, protected routes |
| 📝 **Rich Text Editing** | TipTap editor with Bold, Italic, Underline, Headings, Lists, Links |
| 🔄 **Real-Time Collaboration** | Y.js CRDT over Socket.IO — conflict-free concurrent editing |
| 👥 **Presence Indicators** | See who's online with colored presence indicators |
| 🔒 **Role-Based Access** | OWNER / EDITOR / VIEWER permissions enforced server-side |
| 📤 **Document Sharing** | Share with any user, assign or change roles, revoke access |
| 💾 **Auto-Save** | Debounced 2-second auto-save with status indicator |
| 📜 **Version History** | Browse and preview previous document revisions |
| 🐳 **Docker Ready** | Multi-stage Dockerfiles + Docker Compose for all services |
| 📊 **Swagger API Docs** | Interactive OpenAPI 3.0 docs at `/api/docs` |
| 📋 **Structured Logging** | Winston JSON logs — ready for log aggregation |

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────┐
│                  FRONTEND                    │
│  React + Vite + TypeScript + Tailwind CSS    │
│  TipTap Editor + Y.js + Socket.IO Client    │
└──────────────────┬──────────────────────────┘
                   │  REST API (axios)
                   │  WebSocket (Socket.IO + Y.js)
┌──────────────────▼──────────────────────────┐
│                  BACKEND                     │
│  Express.js + Socket.IO + Y.js Server       │
│  ┌──────────┐ ┌──────────┐ ┌─────────────┐  │
│  │  Routes  │ │  Srvces  │ │ Controllers │  │
│  └──────────┘ └──────────┘ └─────────────┘  │
│  ┌──────────┐ ┌──────────┐ ┌─────────────┐  │
│  │  Middle  │ │WebSocket │ │   Config    │  │
│  │   ware  │ │ Handlers │ │   + Utils   │  │
│  └──────────┘ └──────────┘ └─────────────┘  │
└──────────────────┬──────────────────────────┘
                   │  Prisma ORM
┌──────────────────▼──────────────────────────┐
│               PostgreSQL 16                  │
└─────────────────────────────────────────────┘
```

### Future AI Layer

The backend is designed so an AI microservice can be added **without modifying existing code**:

```
Backend ──► /api/ai/* ──► AI Microservice (FastAPI / Node)
                              ├── Document Summarization
                              ├── Q&A over Documents (RAG)
                              ├── Grammar Improvement
                              ├── Semantic Search (embeddings)
                              └── Auto-categorization
```

---

## 🗃️ Technology Stack

### Frontend
| Tool | Purpose |
|------|---------|
| React 18 | UI framework |
| TypeScript | Type safety |
| Vite | Build tool |
| Tailwind CSS | Styling |
| React Router v6 | Client-side routing |
| TipTap v2 | Rich text editor |
| Y.js | CRDT for real-time collaboration |
| Socket.IO Client | WebSocket communication |
| Zustand | State management |
| axios | HTTP client |
| react-hot-toast | Notifications |

### Backend
| Tool | Purpose |
|------|---------|
| Node.js 24 | Runtime |
| Express.js | Web framework |
| Socket.IO | WebSocket server |
| Y.js | CRDT sync server-side |
| Prisma | ORM |
| PostgreSQL | Database |
| JWT (jsonwebtoken) | Authentication |
| bcryptjs | Password hashing |
| Zod | Input validation |
| Winston | Structured logging |
| Helmet | Security headers |
| express-rate-limit | Rate limiting |
| swagger-jsdoc | API documentation |

---

## 🗄️ Database Schema

```
users
  id (UUID PK)
  name
  email (UNIQUE)
  password_hash
  created_at, updated_at

documents
  id (UUID PK)
  title
  content (derived plain-text snapshot)
  yjs_state (canonical Yjs state)
  content_format
  owner_id (FK → users)
  revision_version (latest revision number)
  created_at, updated_at

document_members
  id (UUID PK)
  document_id (FK → documents)
  user_id (FK → users)
  role (OWNER | EDITOR | VIEWER)
  created_at
  UNIQUE(document_id, user_id)

document_revisions
  id (UUID PK)
  document_id (FK → documents)
  version (document-scoped, UNIQUE with document_id)
  title (snapshot at creation time)
  content (sanitized plain-text snapshot)
  yjs_state (optional canonical snapshot for restore)
  created_by (FK → users)
  created_at

refresh_tokens
  id (UUID PK)
  token (UNIQUE)
  user_id (FK → users)
  expires_at
  revoked
  created_at
```

---

## 📡 API Documentation

Interactive Swagger UI is available at: `http://localhost:5000/api/docs`

### Auth Endpoints
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/auth/register` | ❌ | Register new user |
| POST | `/api/auth/login` | ❌ | Login + get tokens |
| POST | `/api/auth/refresh` | ❌ | Refresh access token |
| POST | `/api/auth/logout` | ✅ | Invalidate refresh token |
| GET | `/api/auth/me` | ✅ | Get current user |

### Document Endpoints
| Method | Endpoint | Auth | Role Required |
|--------|----------|------|---------------|
| POST | `/api/documents` | ✅ | Any |
| GET | `/api/documents` | ✅ | Any |
| GET | `/api/documents/:id` | ✅ | VIEWER+ |
| PATCH | `/api/documents/:id` | ✅ | EDITOR+ |
| DELETE | `/api/documents/:id` | ✅ | OWNER |

### Sharing Endpoints
| Method | Endpoint | Auth | Role Required |
|--------|----------|------|---------------|
| GET | `/api/documents/:id/share` | ✅ | VIEWER+ |
| POST | `/api/documents/:id/share` | ✅ | OWNER |
| PATCH | `/api/documents/:id/share/:userId` | ✅ | OWNER |
| DELETE | `/api/documents/:id/share/:userId` | ✅ | OWNER |

### Revision Endpoints
| Method | Endpoint | Auth | Role Required |
|--------|----------|------|---------------|
| GET | `/api/documents/:id/revisions` | ✅ | VIEWER+ |
| GET | `/api/documents/:id/revisions/:revId` | ✅ | VIEWER+ |
| POST | `/api/documents/:id/revisions/:revId/restore` | ✅ | EDITOR+ |

---

## 🔌 WebSocket Architecture

```
Client connects with JWT in socket handshake:
  io({ auth: { token: '<JWT>' } })

Events (Client → Server):
  join-document     { documentId }
  leave-document    { documentId }
  yjs-update        { documentId, update: Uint8Array }
  awareness-update  { documentId, awareness: Uint8Array }
  cursor-update     { documentId, cursor }

Events (Server → Client):
  yjs-sync          { update: Uint8Array }  — full state on join
  yjs-update        { update: Uint8Array }  — incremental updates
  awareness-update  { states: Map }         — presence state
  users-changed     { users: User[] }       — presence list
  document-saved    { savedAt: string }
  error             { message: string }
```

---

## 🚀 Local Setup

### Prerequisites
- Node.js 18+
- PostgreSQL 14+
- npm 8+

### Portable local PostgreSQL (Windows)

This workspace uses a per-user PostgreSQL 16.16 install at
`%LOCALAPPDATA%\collab-docs\postgres`. It does not require administrator rights
and does not install a Windows service. The scripts in `scripts/` manage the
cluster:

```powershell
npm run db:start    # start the cluster and wait until it accepts connections
npm run db:status   # show status, data directory, and log path
npm run db:stop     # stop the cluster
```

Binaries live in `%LOCALAPPDATA%\collab-docs\postgres\16`, cluster data in
`%LOCALAPPDATA%\collab-docs\postgres\data`, and logs in
`%LOCALAPPDATA%\collab-docs\postgres\logs\postgres.log`. Set
`COLLAB_DOCS_PG_ROOT` or `COLLAB_DOCS_PG_PORT` to override the defaults.

The cluster does not start automatically after a reboot. Run `npm run db:start`
before `npm run dev`, tests, or Prisma commands.

### 1. Clone and install

```bash
git clone <repo-url>
cd collaborative-docs

# Install root + all workspace dependencies
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
# Edit .env with your PostgreSQL credentials and secret keys
```

### 3. Set up database

```bash
cd server

# Generate Prisma client
npm run db:generate

# Run migrations
npm run db:migrate

# (Optional) Seed demo data
npm run db:seed
```

### 4. Start development servers

```bash
# From root (starts both client and server)
npm run dev

# Or individually:
cd server && npm run dev   # → http://localhost:5000
cd client && npm run dev   # → http://localhost:5173
```

---

## 🔑 Environment Variables

Copy `.env.example` to `.env` and configure:

| Variable | Description | Example |
|----------|-------------|---------|
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://postgres:pass@localhost:5432/collab_docs` |
| `TEST_DATABASE_URL` | Isolated database used by tests; must differ from `DATABASE_URL` | `.../collab_docs_test` |
| `E2E_DATABASE_URL` | Isolated database used by Playwright; must differ from `DATABASE_URL` | `.../collab_docs_e2e` |
| `JWT_ACCESS_SECRET` | Access-token signing secret (32+ chars, unique) | random string |
| `JWT_REFRESH_SECRET` | Refresh-token signing secret (32+ chars, unique) | different random string |
| `JWT_ACCESS_EXPIRY` | Access token lifetime | `15m` |
| `JWT_REFRESH_EXPIRY` | Refresh token lifetime | `7d` |
| `COOKIE_SECRET` | Signs the HttpOnly refresh cookie (required in production) | random string |
| `PORT` | Server port | `5000` |
| `CLIENT_ORIGIN` | Allowed browser origin(s), comma-separated | `http://localhost:5173` |
| `TRUST_PROXY` | Express trust-proxy hops; set to `1` behind one reverse proxy | `1` |
| `RATE_LIMIT_MAX` | General API requests per IP per window | `1000` |
| `AUTH_RATE_LIMIT_MAX` | Auth requests per IP per window | `20` |
| `NODE_ENV` | Environment | `development` |

### Production configuration rules

The server validates configuration at startup and exits instead of running with
unsafe defaults:

- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `COOKIE_SECRET` must be
  explicitly provided, at least 32 characters, and must not contain known
  placeholders such as `change-me`.
- The access and refresh secrets must be different.
- `CLIENT_ORIGIN` must be a bare `http`/`https` origin. Wildcards are rejected;
  multiple origins may be comma-separated.
- `COOKIE_SECRET` is mandatory when `NODE_ENV=production`.

Generate secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

### Security and operations notes

- Refresh tokens are stored as keyed HMAC-SHA256 hashes, never as raw JWTs.
  Deploying this change invalidates sessions created by earlier versions, so
  users must log in again once.
- The refresh cookie is HttpOnly and signed. `/api/auth/refresh` and
  `/api/auth/logout` additionally require a double-submit CSRF token: the
  readable `csrfToken` cookie must match the `X-CSRF-Token` header.
- The general API limit is intentionally generous because normal editing also
  performs document reads and metadata updates. Auth endpoints use a separate,
  stricter limit.
- WebSocket events have payload bounds and per-socket rate limits for joins,
  updates, saves, cursors, and awareness updates.
- `GET /health` is a liveness probe. `GET /health/ready` checks the database
  with `SELECT 1` and returns `503` when it is unavailable.

---

## ☁️ Cloud Deployment (Neon + Render)

Production runs as **one Render web service**: Express serves the REST API,
Socket.IO, and the built React app from the same origin. Neon hosts PostgreSQL.

### 1. Cloud database (Neon)

- Create a Neon project and database.
- Copy the **direct** connection string (the host without `-pooler`) and keep
  `sslmode=require`. Migrations and a long-lived Node process work best on the
  direct endpoint.
- Apply the committed migrations:

```bash
$env:DATABASE_URL='postgresql://.../collab_docs?sslmode=require'
npm run db:deploy --workspace=server
```

- To copy existing data, take a data-only dump and restore it after the
  migrations have run:

```bash
pg_dump --no-owner --no-privileges --data-only \
  --exclude-table=_prisma_migrations \
  --exclude-table=refresh_tokens \
  --format=custom --file=collab_docs.dump "$LOCAL_DATABASE_URL"

pg_restore --no-owner --no-privileges --data-only \
  --dbname="$NEON_DATABASE_URL" collab_docs.dump
```

`refresh_tokens` is intentionally excluded, so every user signs in once.
`_prisma_migrations` stays owned by `prisma migrate deploy`.

- Tests delete every row. Keep `TEST_DATABASE_URL` and `E2E_DATABASE_URL`
  pointed at isolated databases; never point them at the production database.

### 2. Render web service

`render.yaml` contains the blueprint. Create a **Web Service** from the GitHub
repository, branch `main`, runtime Node, region Ohio (close to the Neon
`us-east-2` project), and the free plan.

```text
Build:  npm ci --include=dev && npm run build
Start:  npm run db:deploy --workspace=server && node server/src/server.js
Health: /health/ready
```

Set these environment variables in Render:

| Variable | Value |
|----------|-------|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Neon direct connection string |
| `JWT_ACCESS_SECRET` | random 48-byte secret |
| `JWT_REFRESH_SECRET` | different random 48-byte secret |
| `COOKIE_SECRET` | another random 48-byte secret |
| `TRUST_PROXY` | `1` |

`CLIENT_ORIGIN` is optional on Render: when it is unset, the server falls back
to Render's `RENDER_EXTERNAL_URL`. Set it explicitly only for a custom domain
or a comma-separated list of extra origins.

If you create the service manually instead of applying the blueprint, add every
variable above before the first deploy. The start command runs
`prisma migrate deploy`, which fails with `P1012: Environment variable not found:
DATABASE_URL` when `DATABASE_URL` is missing. Also set **Settings → Health Check
Path** to `/health/ready`; it is not configured automatically on manual
services.

### Live deployment

| Item | Value |
|------|-------|
| Public URL | **https://collab-docs-0dzb.onrender.com** |
| Render service | `srv-dca24j97lnhs73a46bp0` (Ohio, free plan) |
| Repository | https://github.com/Blue-Phoenix82/collab-docs |
| Database | Neon `collab_docs`, `us-east-2`, PostgreSQL 18.7 |
| CI | GitHub Actions `verify` + `e2e` |

Both migrations run automatically before each start. The production URL serves
the React app, REST API, and Socket.IO over HTTPS from the same origin.

This service was connected as a public repository, so a GitHub push does **not**
start a deploy automatically. Use **Manual Deploy → Deploy latest commit** in
Render, or connect the Render GitHub App for your account to enable
push-to-deploy. The Blueprint configuration in `render.yaml` enables it by
default when Render can manage the repository.

### 3. Production behavior

- `server/src/app.js` serves `client/dist` and the SPA fallback only when
  `NODE_ENV=production`. `/api`, `/socket.io`, and `/health` are never handled
  by the fallback.
- Hashed files under `/assets` are cached for one year; `index.html` is
  `no-cache`.
- The API applies `prisma migrate deploy` before the server starts.
- Render free services sleep after inactivity; the first request after a wake
  can take about a minute. Neon free databases can also suspend when idle.

Never commit `.env` files, database dumps, or generated secrets. They are
covered by `.gitignore`.

---

## 🐳 Docker Setup

```bash
# Copy and configure environment
cp .env.example .env
# Edit POSTGRES_PASSWORD, JWT secrets, COOKIE_SECRET, and CLIENT_ORIGIN.
# CLIENT_ORIGIN must include the URL used in the browser (http://localhost
# for the bundled nginx frontend, http://localhost:5173 for Vite dev).

# Build and start all services
docker compose up --build

# Services:
#   Frontend  → http://localhost:80
#   Backend   → http://localhost:5000
#   Postgres  → localhost:5432
```

Both images build from the repository root so they can use the workspace
lockfile. The server container applies pending Prisma migrations with
`prisma migrate deploy` before starting, so a fresh host gets a complete
schema. The client is built for same-origin API and Socket.IO requests; nginx
proxies `/api` and `/socket.io` to the server container. Set the
`VITE_API_URL`/`VITE_WS_URL` build args only when the API lives on a different
origin.

For an external deployment, terminate TLS in front of the client and set
`CLIENT_ORIGIN` to the public HTTPS origin. Set `TRUST_PROXY` to the number of
proxies in front of Express so rate limiting sees real client IPs.

---

## 🧪 Testing

```bash
# Backend tests require an isolated PostgreSQL database.
# Start PostgreSQL, then set TEST_DATABASE_URL in server/.env or the
# environment. It must point at a database other than DATABASE_URL.
npm run db:start
cd server
npm test

# With coverage
npm run test:coverage

# Frontend type check
cd client
npm run type-check
```

Test coverage includes:
- Authentication (register, login, refresh rotation, CSRF enforcement, hashed
  refresh tokens, invalid credentials, protected routes)
- Document CRUD
- Role-based permission enforcement
- Socket.IO collaboration, payload limits, and rate limits
- Health and readiness endpoints
- Production environment validation

### End-to-end tests (Playwright)

The Playwright suite runs against real API, client, Socket.IO, and PostgreSQL
processes. It is deliberately isolated from development data:

- The API runs on `5001`, the client on `5174`, and the browser suite uses a
  dedicated database. `E2E_DATABASE_URL` is read from the environment,
  `server/.env`, or the root `.env`; if none is set, the fallback is
  `postgresql://postgres:postgres@127.0.0.1:5432/collab_docs_e2e?schema=public`.
- `e2e/support/start-api.mjs` refuses to start if the E2E database name does not
  contain `e2e` or `test`, or if it matches `DATABASE_URL` in the environment,
  `server/.env`, or the root `.env`.
- The launcher applies `prisma migrate deploy` before the API starts, but it
  cannot create the database itself.

One-time setup:

```bash
# Start the local cluster and create the isolated database (example using psql).
npm run db:start
createdb -h 127.0.0.1 -U postgres collab_docs_e2e

# Install the Chromium browser used by the suite.
npx playwright install chromium
```

Run the suite:

```bash
# From the repository root. Override E2E_DATABASE_URL, E2E_API_PORT, or
# E2E_CLIENT_PORT in the environment if needed.
npm run test:e2e

# List tests without starting servers or touching the database.
npm run test:e2e:list

# Type-check the Playwright specs and configuration.
npm run test:e2e:type-check
```

The suite covers guest/auth flows, dashboard CRUD/search/rename/delete,
autosave and reload persistence, two-browser real-time sync, sharing and role
changes, revision preview/restore, offline edits and reconnect, retryable load
errors, mobile overflow, keyboard menus, and dialog focus management. Failure
traces, screenshots, and videos are written to `test-results/`; the HTML report
is written to `playwright-report/`. Both are gitignored.

---

## ⚠️ Known Limitations

1. **Y.js in-memory state**: The Y.js document state lives in memory per server process. Multi-process/multi-server deployments need `y-redis` or a shared persistence layer.

2. **Revision storage**: Full content snapshots (not diffs). For large documents with frequent edits, a `diff-match-patch` approach would reduce storage.

3. **Revision restore scope**: Restoring a revision replaces document content through the live Yjs document and creates a new versioned snapshot. The title snapshot is displayed for context but the current title is preserved.

4. **WebSocket token refresh**: JWT is verified on Socket.IO connection. Long-lived connections (>15 min) don't handle token expiry on the socket channel (acceptable for MVP).

---

## 🤖 Future AI Architecture

The backend is designed so an AI service can be integrated without modifying existing architecture:

```
POST /api/ai/summarize     { documentId } → { summary }
POST /api/ai/ask           { documentId, question } → { answer }
POST /api/ai/grammar       { text } → { corrected }
POST /api/ai/search        { query } → { documents[] }
POST /api/ai/categorize    { documentId } → { tags[] }
```

The AI microservice would:
1. Read document content from the database
2. Use embeddings (OpenAI/Google) for semantic search via pgvector
3. Use RAG (Retrieval-Augmented Generation) for Q&A
4. Be deployable as an independent FastAPI or Node.js service

---

## 📄 License

MIT License — see [LICENSE](LICENSE) for details.

---

## 👤 Author

Built as a portfolio/internship project demonstrating production-quality full-stack development with real-time collaboration architecture.
