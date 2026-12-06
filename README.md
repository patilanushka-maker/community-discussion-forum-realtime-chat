# Community Discussion Forum with Real-Time Chat

A full-stack web application that combines structured community forum discussions with real-time channel chat and 1-on-1 direct messaging. Built with React, Vite, Node.js, Express, Socket.IO, Prisma ORM, and SQLite using a clean, modular architecture that is straightforward to run, test, and maintain.

---

## Executive Summary & Problem Statement

Online developer communities, student cohorts, and project teams frequently rely on disconnected tools: one platform for structured, searchable Q&A discussions and another for live messaging. This project unifies both workflows in a single application with shared authentication, role-aware permissions, and persistent storage.

**Project Goals:**
- Provide a clear architectural boundary between the standalone React frontend (`client/`) and modular Express + Socket.IO backend (`server/`).
- Enforce secure session management using `HttpOnly` JWT cookies (no browser `localStorage` tokens), CSRF protection, and rate limiting.
- Deliver complete forum functionality (categories, posts, 1-level nested comments, voting, and bookmarks) alongside persistent real-time chat (public channels and 1-on-1 direct messages).
- Keep local setup reproducible with zero external infrastructure dependencies (SQLite + Prisma) and automated frontend and backend test coverage.

---

## Key Implemented Features

### Authentication & Account Security
- User registration, login, session persistence (`GET /api/auth/me`), and logout using `HttpOnly` JWT cookies.
- Protected client routes (`/forum/new`, `/forum/posts/:id/edit`, `/bookmarks`, `/chat`, `/account`) with automatic redirect to login.
- Account overview page with user details and quick navigation links.

### Forum Discussions
- **Categories & Posts:** Public category listing with published post counts, paginated post feed with category filtering, post detail view, and authenticated post creation, editing, and deletion (permitted for the post author, `MODERATOR`, or `ADMIN`).
- **Comments & Nested Replies:** Chronological comments with one level of nested replies, inline editing, and deletion. Deleting a parent comment that has visible replies soft-deletes it as `[Comment deleted]` to preserve conversation context.
- **Post Voting:** Public upvote/downvote tallies and net score, paired with authenticated transactional upvote/downvote toggling.
- **Bookmarks:** Save or remove published posts and browse a dedicated paginated Saved Posts page (`/bookmarks`).

### Real-Time Chat & Direct Messaging
- **Public Chat Channels:** Browse public channels, join or leave channels, load paginated chronological message history, and exchange live messages over Socket.IO (`channel:join`, `channel:leave`, `message:send`, `message:new`).
- **1-on-1 Direct Messages:** Search active users (`GET /api/chat/users`), start or reopen a 1-on-1 conversation without duplicates, view conversation previews and chronological history, and exchange live direct messages (`conversation:join`, `conversation:leave`, `direct-message:send`, `direct-message:new`).
- **Real-Time Hardening:** Server-side membership and active-account verification on every socket handshake and event, immediate multi-socket room eviction when a user leaves a channel via REST, client-side message deduplication, and message draft preservation if offline or if a send fails.

### Responsive & Accessible Interface
- Consistent CSS design system supporting desktop, tablet, and mobile viewports (down to `375px`).
- Keyboard skip-to-main-content link, visible `:focus-visible` outlines, active navigation route indicators (`aria-current="page"`), and WCAG AA color contrast tokens.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React (`^19.0.0`), React Router DOM (`^7.5.0`), Vite (`^6.2.0`), `socket.io-client` (`4.8.4`), CSS |
| **Frontend Testing** | Vitest (`^3.1.1`), React Testing Library (`^16.3.0`), `@testing-library/jest-dom`, `jsdom` |
| **Backend** | Node.js (ES Modules), Express (`^5.1.0`), Socket.IO (`^4.8.4`), `jsonwebtoken`, `cookie-parser`, `cors`, `express-rate-limit`, `dotenv` |
| **Database & ORM** | SQLite, Prisma ORM (`6.19.3`), `@prisma/client` (`6.19.3`) |
| **Backend Testing** | Jest (`^29.7.0`), Supertest (`^7.1.0`), `socket.io-client` (`^4.8.4`) |

---

## System Architecture

The frontend (`client/`) and backend (`server/`) are completely independent Node.js applications with their own `package.json` files. The backend follows a **modular monolith** design where REST endpoints and Socket.IO handlers share one HTTP server, Prisma client, and authentication/authorization layer.

```text
Browser (React + Vite SPA on http://localhost:5173)
  |-- REST API (fetch with credentials: 'include') --> Express App (server/src/app.js)
  |                                                      |-- CORS + cookieParser + csrfProtection
  |                                                      |-- Rate Limiters (auth routes)
  |                                                      |-- Modular Routes -> Controllers -> Services
  |                                                      +-- Prisma ORM --> SQLite (server/prisma/dev.db)
  |
  +-- WebSockets (socket.io-client, withCredentials) -> Socket.IO Server (server/src/sockets/)
                                                         |-- Origin allowlist + auth_token cookie check
                                                         |-- Channel & Direct Message handlers
                                                         +-- Room manager (active-user & membership guards)
```

Detailed technical documentation (architecture, data flows, module reference, database models, and execution history) is available in [`docs/`](./docs/README.md).

---

## Project Folder Structure

```text
.
|-- .github/
|   +-- workflows/               # Reserved for CI workflow definitions
|-- client/                      # Standalone React + Vite frontend
|   |-- .env.example             # Frontend environment variable template
|   |-- package.json
|   +-- src/
|       |-- features/            # Domain UI & helpers (auth, forum, chat)
|       |-- hooks/               # Custom React hooks (useAuth)
|       |-- layouts/             # MainLayout (navigation, skip link, footer)
|       |-- pages/               # Route pages (Home, Forum, PostDetail, Chat, Bookmarks, Account, Auth, 404)
|       |-- services/            # REST API wrappers and Socket.IO client
|       |-- styles/              # Global CSS design system
|       +-- tests/               # Vitest + React Testing Library suites
|-- server/                      # Standalone Express + Prisma + Socket.IO backend
|   |-- .env.example             # Backend environment variable template
|   |-- package.json
|   |-- prisma/                  # schema.prisma, migrations/, seed.js (dev.db is gitignored)
|   |-- src/
|   |   |-- config/              # Environment validation, Prisma singleton, role/status constants
|   |   |-- middleware/          # auth, csrfProtection, rateLimiters, errorHandler, notFound
|   |   |-- modules/             # Domain modules (auth, categories, posts, comments, votes, bookmarks, chat)
|   |   |-- sockets/             # Socket.IO server, handshake auth, roomManager, channel & DM handlers
|   |   |-- utils/               # password (scrypt), jwt, cookies, AppError
|   |   |-- app.js               # Express app factory (used by server.js and Supertest)
|   |   +-- server.js            # HTTP + Socket.IO entry point
|   +-- tests/                   # Jest + Supertest + Socket.IO + DB integration suites
|-- docs/                        # Technical documentation
|-- images/                      # Application screenshots (upload images here)
|-- .editorconfig                # Shared editor formatting rules
|-- .gitignore                   # Git exclusion rules
+-- README.md
```

---

## Database Overview

The database uses **SQLite** managed through **Prisma ORM** (`server/prisma/schema.prisma`, initial migration `20261206084935_init`).

- **11 actively used models:** `User`, `Category`, `Post`, `Comment`, `Vote`, `Bookmark`, `ChatChannel`, `ChannelMember`, `Conversation`, `ConversationMember`, `Message`.
- **3 schema-ready models (reserved for future phases):** `Tag`, `Notification`, `Report`.
- Application-level role and status constants are centralized in `server/src/config/constants.js`, and database indexes/constraints enforce uniqueness (such as one vote per user/post, one bookmark per user/post, and unique channel/conversation memberships).

See [`docs/04-data-and-models.md`](./docs/04-data-and-models.md) for the complete schema reference.

---

## Screenshots

Screenshots are linked directly from the [`images/`](./images/) folder. To display your own screenshots on GitHub, save PNG files with the exact names listed below inside the `images/` directory and commit them.

### Home Page
![Home Page](./images/home.png)

### Forum Listing & Post Detail
![Forum Listing and Post Detail](./images/forum.png)

### Real-Time Channel Chat
![Real-Time Channel Chat](./images/chat-channels.png)

### Direct Messages
![Direct Messages](./images/direct-messages.png)

### Mobile Responsive View
![Mobile Responsive View](./images/mobile-view.png)

---

## Prerequisites

- **Node.js:** `v20+` recommended (verified on `v24.12.0`)
- **npm:** Included with Node.js (verified on `v11.6.2`)

No external database server, Redis instance, or Docker container is required for local development.

---

## Local Setup Instructions

### 1. Clone the Repository

```bash
git clone <your-repository-url>
cd "Community Discussion Forum with Real-Time Chat"
```

### 2. Configure Backend Environment Variables (`server/.env`)

Copy `server/.env.example` to `server/.env`:

- **macOS / Linux / Git Bash:**
  ```bash
  cp server/.env.example server/.env
  ```
- **Windows PowerShell:**
  ```powershell
  Copy-Item server\.env.example server\.env
  ```

Open `server/.env` and set a random `JWT_SECRET` of **at least 32 characters**:

```env
NODE_ENV=development
PORT=5000
CLIENT_ORIGIN=http://localhost:5173
DATABASE_URL="file:./dev.db"
JWT_SECRET=replace-with-a-random-secret-key-at-least-32-characters-long
JWT_EXPIRES_IN=1d
```

Note: `.env` files are listed in `.gitignore` and must never be committed to GitHub.

### 3. Install Backend Dependencies, Migrate, and Seed the Database

```bash
cd server
npm install
npm run db:generate
npm run db:migrate
npm run db:seed
```

- `npm run db:generate`: Generates the Prisma Client.
- `npm run db:migrate`: Creates `server/prisma/dev.db` and applies database migrations.
- `npm run db:seed`: Inserts fictional sample categories, posts, comments, votes, bookmarks, channels, and a sample direct conversation. The seed script is idempotent and safe to re-run.

#### Development-Only Seed Accounts

All seed accounts use fictional `@example.com` email addresses and `scrypt`-hashed passwords. For local testing only, the seed password before hashing is `DevPass123!`:

| Username | Email | Role |
| :--- | :--- | :--- |
| `alice_admin` | `alice.admin@example.com` | `ADMIN` |
| `maya_mod` | `maya.mod@example.com` | `MODERATOR` |
| `liam_dev` | `liam.dev@example.com` | `MEMBER` |
| `priya_ui` | `priya.ui@example.com` | `MEMBER` |

### 4. Configure Frontend Environment Variables (`client/.env`)

From the project root, copy `client/.env.example` to `client/.env`:

- **macOS / Linux / Git Bash:**
  ```bash
  cp client/.env.example client/.env
  ```
- **Windows PowerShell:**
  ```powershell
  Copy-Item client\.env.example client\.env
  ```

Default contents of `client/.env`:

```env
VITE_API_URL=http://localhost:5000/api
```

### 5. Install Frontend Dependencies

```bash
cd client
npm install
```

---

## Running the Application

Open two terminal windows and start both servers:

**Terminal 1: Backend Server (`http://localhost:5000`)**
```bash
cd server
npm run dev
```

**Terminal 2: Frontend Server (`http://localhost:5173`)**
```bash
cd client
npm run dev
```

Verify the backend health endpoint at `http://localhost:5000/api/health`, then open `http://localhost:5173` in your browser.

### Available Scripts

| Scope | Command | Purpose |
| :--- | :--- | :--- |
| Frontend (`client/`) | `npm run dev` | Start Vite development server (`http://localhost:5173`) |
| Frontend (`client/`) | `npm run build` | Build production bundle into `client/dist/` |
| Frontend (`client/`) | `npm run preview` | Preview the production build locally |
| Frontend (`client/`) | `npm test` | Run Vitest + React Testing Library test suite |
| Backend (`server/`) | `npm run dev` | Start Express + Socket.IO server with `node --watch` |
| Backend (`server/`) | `npm start` | Start Express + Socket.IO server normally |
| Backend (`server/`) | `npm test` | Run Jest + Supertest + Socket.IO + DB integration tests |
| Backend (`server/`) | `npm run db:validate` | Validate `prisma/schema.prisma` |
| Backend (`server/`) | `npm run db:generate` | Generate Prisma Client |
| Backend (`server/`) | `npm run db:migrate` | Apply Prisma migrations to local SQLite database |
| Backend (`server/`) | `npm run db:seed` | Populate development seed data (repeatable) |
| Backend (`server/`) | `npm run db:studio` | Open Prisma Studio to inspect local SQLite data |

---

## Testing & Verification

Run the automated test suites and production build:

```bash
# Frontend tests (from client/)
npm test

# Frontend production build (from client/)
npm run build

# Backend tests (from server/)
npm test
```

**Verified Results:**
- **Frontend (`client/`, Vitest):** `8/8` test files passed, `37/37` tests passed.
- **Frontend Production Build (`client/`, Vite):** Built cleanly into `client/dist/`.
- **Backend (`server/`, Jest + Supertest + Socket.IO):** `13/13` test suites passed, `94/94` tests passed.

---

## Security Measures

- **Password Hashing:** `crypto.scrypt` with a unique 16-byte random salt per user and constant-time comparison (`crypto.timingSafeEqual`). Passwords and hashes are never returned by any endpoint.
- **Cookie-Based JWT Sessions:** Tokens are signed with `JWT_SECRET` (validated to be at least 32 characters) and stored in `HttpOnly`, `SameSite=Lax` (`Secure` in production) cookies (`auth_token`). No authentication tokens are stored in `localStorage` or `sessionStorage`.
- **Fresh Account & Role Verification:** Authenticated REST requests and Socket.IO handshakes/events verify the user's current `role` and `ACTIVE` status in SQLite, preventing suspended or banned users from continuing to interact.
- **CORS & CSRF Protection:** Strict `CLIENT_ORIGIN` allowlist for HTTP CORS and Socket.IO handshakes. `csrfProtection` middleware checks `Origin`/`Referer` headers on cookie-authenticated state-changing requests and blocks simple form `Content-Type` submissions.
- **Authentication Rate Limiting:** `express-rate-limit` throttles `POST /api/auth/login` (10 requests per 15 minutes) and `POST /api/auth/register` (15 requests per 15 minutes).
- **Socket Room Hardening:** Leaving a channel via REST immediately evicts all active sockets for that user from the channel room, and every broadcast verifies recipient membership and active account status prior to delivery.
- **Safe Public Projections:** Public user and author responses include only non-sensitive fields (`id`, `username`, `displayName`, `avatarUrl`, `role`) and never expose `email` or `passwordHash`.

---

## Current Limitations

- **SQLite Storage:** Ideal for local development and single-instance deployments; high-concurrency production environments would benefit from PostgreSQL.
- **In-Memory Rate Limiting:** `express-rate-limit` uses an in-memory store that is not shared across multiple server instances.
- **Single-Instance Socket.IO:** Room state is stored in memory on one Node.js process (no Redis adapter).
- **Plain-Text Content:** Forum posts, comments, and chat messages currently support plain text without file uploads or image attachments.

---

## Future Improvements

The following enhancements are not yet implemented and are planned for future iterations:

- **Post Tags & Full-Text Search:** Tagging discussions (`Tag` model) and searching across posts and comments.
- **Notifications:** Real-time and persistent notifications (`Notification` model) for replies, votes, and direct messages.
- **Moderation & Reporting Tools:** Content reporting and moderator review workflows (`Report` model).
- **Public User Profiles & Channel Management UI:** Dedicated profile pages and UI for creating or managing channels.
- **Group Direct Messages & Presence Indicators:** Multi-user DMs, unread counters, and typing indicators.
- **CI/CD & Production Scaling:** GitHub Actions workflow in `.github/workflows/`, PostgreSQL support, and Redis-backed rate limiting and Socket.IO adapter.
