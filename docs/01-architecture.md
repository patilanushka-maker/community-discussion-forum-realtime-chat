# System Architecture

> **Status:** Core application complete (Phases 1–12 implemented, UI polished, and verified).

## 1. High-Level Overview

The application is a full-stack **Community Discussion Forum with Real-Time Chat** structured with a strict separation between the frontend (`client/`) and backend (`server/`):

- **Frontend (`client/`):** A React + Vite single-page application organized using a feature-based directory structure, with React Router for client-side routing, `AuthContext` + `ProtectedRoute` for cookie-based authentication (no `localStorage` tokens), forum pages (categories, posts, comments, voting, bookmarks), real-time Channel Chat & Direct Messages (`socket.io-client`), responsive accessible CSS, and Vitest + React Testing Library for unit/UI tests.
- **Backend (`server/`):** A single modular Node.js (ES Modules) + Express.js + Socket.IO server with validated environment configuration (`src/config/env.js`, requiring `JWT_SECRET` ≥ 32 chars), application-level role/status constants (`src/config/constants.js`), a reusable Prisma Client singleton (`src/config/prisma.js`), SQLite database (`server/prisma/dev.db`, gitignored), `cookie-parser`, origin-restricted CORS with credentials, CSRF protection middleware, `express-rate-limit` on auth routes, `crypto.scrypt` password hashing, JWT authentication (`/api/auth/*`), forum REST modules (`/api/categories`, `/api/posts`, `/api/comments`, `/api/bookmarks`), real-time chat & direct messaging (`/api/chat/*` + Socket.IO handlers with room access hardening), `GET /api/health`, centralized 404/error middleware, and Jest + Supertest + Socket.IO + Prisma integration tests.

## 2. Technology Stack & Installed Versions

| Layer | Technology & Installed Version |
| :--- | :--- |
| **Runtime** | Node.js `v24.12.0`, npm `v11.6.2` |
| **Frontend Core** | React `19.3.1`, React DOM `19.3.1`, React Router DOM `7.18.7`, Vite `6.4.6`, `@vitejs/plugin-react` `4.7.0`, `socket.io-client` `4.8.4`, CSS |
| **Frontend Testing** | Vitest `3.2.7`, jsdom `26.1.0`, `@testing-library/react` `16.3.3`, `@testing-library/jest-dom` `6.9.1` |
| **Backend Core** | Express `5.3.0`, CORS `2.8.6`, dotenv `16.6.1`, cookie-parser `1.4.7`, jsonwebtoken `9.0.3`, express-rate-limit `8.7.5`, socket.io `4.8.4` |
| **Database & ORM** | SQLite `3.46.0`, Prisma `6.19.3`, `@prisma/client` `6.19.3` |
| **Backend Testing** | Jest `29.7.0`, Supertest `7.3.2`, socket.io-client `4.8.4` |
| **Future Phases** | Tags API/UI, Notifications, Moderation & Reports, Public User Profiles |

## 3. Directory & Project Structure

```text
.
├── .github/
│   └── workflows/               # CI workflows (added when test/lint scripts exist)
│
├── client/                      # Standalone React + Vite frontend (own package.json)
│   ├── public/                  # Static public assets
│   └── src/
│       ├── components/          # Shared reusable UI components
│       ├── features/            # Feature-based domain folders
│       │   ├── auth/
│       │   ├── forum/           # Posts, categories, tags, comments, votes, bookmarks
│       │   ├── chat/
│       │   ├── notifications/
│       │   ├── moderation/
│       │   └── users/
│       ├── hooks/               # Shared custom React hooks
│       ├── layouts/             # Shared page layouts
│       ├── pages/               # Route-level page components
│       ├── services/            # HTTP API and Socket.IO client setup
│       ├── styles/              # Global CSS and theme tokens
│       ├── utils/               # Frontend utility helpers
│       ├── tests/               # Vitest setup and shared test utilities
│       ├── App.jsx              # Root application component and route definitions
│       └── main.jsx             # React/Vite entry point
│
├── server/                      # Standalone Express + Socket.IO backend (own package.json)
│   ├── prisma/                  # Prisma schema, migrations, seed script, local SQLite DB (gitignored)
│   ├── src/
│   │   ├── config/              # Env, Prisma client, CORS, JWT configuration
│   │   ├── middleware/          # Auth, role/moderation, validation, error handling
│   │   ├── modules/             # Modular domain folders (routes, controller, service)
│   │   │   ├── auth/
│   │   │   ├── users/
│   │   │   ├── categories/
│   │   │   ├── tags/
│   │   │   ├── posts/
│   │   │   ├── comments/
│   │   │   ├── votes/
│   │   │   ├── bookmarks/
│   │   │   ├── chat/
│   │   │   ├── notifications/
│   │   │   └── moderation/
│   │   ├── sockets/             # Socket.IO setup, socket auth, real-time event handlers
│   │   ├── utils/               # Shared backend helpers
│   │   ├── app.js               # Express app factory (importable by Supertest)
│   │   └── server.js            # HTTP + Socket.IO server entry point
│   └── tests/                   # Jest + Supertest test suites
│
├── docs/                        # Single source of truth for technical documentation
├── screenshots/                 # Portfolio UI screenshots
├── .editorconfig                # Consistent editor formatting rules
├── .gitignore                   # Git exclusion rules
└── README.md                    # Portfolio project overview
```

## 4. Key Architectural Decisions

1. **Clear Frontend/Backend Separation:** `client/` and `server/` are completely independent with separate `package.json` files (no monorepo workspace tooling overhead).
2. **Modular Monolith Backend:** All backend domains live inside `server/src/modules/` under a single Express + Socket.IO server rather than splitting into multiple microservices.
3. **Lean Infrastructure:** Uses SQLite + Prisma directly without Redis, Meilisearch, BullMQ, or Docker to keep local setup simple and beginner-friendly.
4. **Test-Friendly Server Split:** Separating `server/src/app.js` (Express configuration) from `server/src/server.js` (HTTP + Socket.IO listener) allows Supertest to test routes cleanly without binding network ports.
