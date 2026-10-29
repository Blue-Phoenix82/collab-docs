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
| 👥 **Presence Indicators** | See who's online + colored cursor positions |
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
| `JWT_ACCESS_SECRET` | JWT signing secret (32+ chars) | random string |
| `JWT_REFRESH_SECRET` | Refresh token secret (32+ chars) | different random string |
| `JWT_ACCESS_EXPIRY` | Access token lifetime | `15m` |
| `JWT_REFRESH_EXPIRY` | Refresh token lifetime | `7d` |
| `PORT` | Server port | `5000` |
| `CLIENT_ORIGIN` | CORS allowed origin | `http://localhost:5173` |
| `NODE_ENV` | Environment | `development` |

---

## 🐳 Docker Setup

```bash
# Copy and configure environment
cp .env.example .env
# Edit POSTGRES_PASSWORD and all secrets in .env

# Build and start all services
docker-compose up --build

# Services:
#   Frontend  → http://localhost:80
#   Backend   → http://localhost:5000
#   Postgres  → localhost:5432
```

---

## 🧪 Testing

```bash
# Backend tests (Jest + Supertest)
cd server
npm test

# With coverage
npm run test:coverage

# Frontend type check
cd client
npm run type-check
```

Test coverage includes:
- Authentication (register, login, invalid credentials, protected routes)
- Document CRUD
- Role-based permission enforcement
- Socket.IO collaboration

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
