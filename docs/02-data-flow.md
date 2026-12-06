# Data Flow

> **Status:** Core data flows implemented and verified (Authentication, Forum Categories & Posts, Comments & 1-Level Replies, Post Voting, Bookmarks, Real-Time Channel Chat, and 1-on-1 Direct Messaging).

## 1. Request / Response Flow (HTTP / REST)

```text
Browser (React + fetch with credentials: 'include')
  │
  ▼
Express Middleware Stack (server/src/app.js)
  1. cors({ origin: env.trustedOrigins, credentials: true })
  2. cookieParser()
  3. csrfProtection (explicit Origin allowlist + Referer fallback; rejects missing Origin & Referer on cookie-authenticated mutations; blocks simple form Content-Types)
  4. express.json({ limit: '1mb' })
  │
  ▼
Module Router (e.g., /api/auth)
  ├── Auth Rate Limiters (POST /login: 10/15m, POST /register: 15/15m; in-memory, HTTP 429)
  ├── Optional Auth Middleware (requireAuth -> verifies JWT cookie + loads fresh User from SQLite)
  ├── Controller (thin HTTP layer; calls validator + service; sets/clears cookies)
  └── Service (business logic + Prisma ORM queries)
  │
  ▼
Consistent JSON Response:
  Success: { status: "ok", message: "...", data: { ... } }
  Error:   { status: "error", message: "...", errors?: { ... } } (via notFound / errorHandler)
```

## 2. Authentication & Session Flow

1. **Registration (`POST /api/auth/register`):**
   - `auth.validator.js` validates `username`, `email`, `password`, and optional `displayName`, ignoring any client-supplied `role` or `status`.
   - `auth.service.js` checks duplicate `email` and `username`, hashes password with `crypto.scrypt` + random 16-byte salt (`src/utils/password.js`), and inserts a new `User` with `role: "MEMBER"` and `status: "ACTIVE"`.
   - Signs a JWT containing `{ sub: String(user.id) }` using `JWT_SECRET` (`src/utils/jwt.js`), sets it in an `HttpOnly`, `SameSite=Lax` (`Secure` in production) cookie named `auth_token`, and returns the sanitized user (never `passwordHash`).
2. **Login (`POST /api/auth/login`):**
   - Validates `email` and `password`, loads user by email, verifies password via timing-safe `crypto.timingSafeEqual`, verifies `user.status === "ACTIVE"`, signs JWT, and sets the `auth_token` cookie.
3. **Authenticated Requests (`GET /api/auth/me` and protected endpoints):**
   - `requireAuth` reads `req.cookies.auth_token`, verifies signature and expiration, queries SQLite for the user's **current** `role` and `status`, rejects inactive/missing users, and attaches sanitized `req.user`.
4. **Logout (`POST /api/auth/logout`):**
   - Clears `auth_token` with matching cookie attributes and returns `200 OK`.

## 3. Forum Categories & Posts Flow

- **Public Reads (`GET /api/categories`, `GET /api/categories/:identifier`, `GET /api/posts`, `GET /api/posts/:id`):**
  - Return published posts (`status === "PUBLISHED"`) newest-first with safe author fields (`id`, `username`, `displayName`, `avatarUrl`, `role` — never `passwordHash` or `email`) and category metadata.
  - Categories include published post counts (`_count.posts` filtered by `PUBLISHED`).
  - Supports pagination (`page`, `limit` up to 50) and category filtering (`?category=<slug-or-id>`).
- **Authenticated Mutations (`POST /api/posts`, `PUT /api/posts/:id`, `DELETE /api/posts/:id`):**
  - Guarded by `csrfProtection` + `requireAuth` (fresh DB user role & active status).
  - `POST` always sets `authorId = req.user.id` and `status = "PUBLISHED"` (ignoring any client-supplied `authorId` or `status`).
  - `PUT` and `DELETE` check `post.authorId === req.user.id || role in ['ADMIN', 'MODERATOR']`.

## 4. Comments & Nested Replies Flow

- **Public Reads (`GET /api/posts/:postId/comments`):**
  - Verifies the target post exists and has `status === "PUBLISHED"`.
  - Returns top-level comments (`parentId: null`) oldest-first with nested `replies` (one level deep) and safe author projections (`id`, `username`, `displayName`, `avatarUrl`, `role`).
- **Authenticated Mutations (`POST /api/posts/:postId/comments`, `POST /api/posts/:postId/comments/:commentId/replies`, `PUT /api/comments/:id`, `DELETE /api/comments/:id`):**
  - Enforces `authorId = req.user.id` and `status = COMMENT_STATUSES.VISIBLE` on creation.
  - Replies verify parent belongs to `:postId`, is `VISIBLE`, and is a top-level comment (`parentId === null`, capping nesting at one level).
  - `PUT` and `DELETE` allow only the comment author, `ADMIN`, or `MODERATOR`.
  - Deleting a parent comment that has visible replies soft-deletes it (`status = REMOVED`, `content = "[Comment deleted]"`, `author = null`) to preserve the discussion thread; deleting a leaf comment removes it directly.

## 5. Post Voting Flow

- **Public Reads (`GET /api/posts/:postId/votes`):**
  - Uses `optionalAuth` so guests receive `{ postId, upvotes, downvotes, score, userVote: null }` and active authenticated users receive their current `userVote` (`1`, `-1`, or `null`).
  - Returns `404` for missing or non-published posts.
- **Authenticated Voting (`POST /api/posts/:postId/votes`):**
  - Guarded by `csrfProtection` + `requireAuth`; accepts only `{ value: 1 }` or `{ value: -1 }` (ignoring any client `userId`).
  - Runs inside `prisma.$transaction`: creates a vote if none exists, updates it if switched (`1 ↔ -1`), or deletes it if the same vote is submitted again, returning consistent updated counts and `userVote`. Handles concurrent `P2002` constraint races safely with HTTP `409`.

## 6. Bookmarks Flow

- **All Bookmark Endpoints Require `requireAuth` (`req.user.id` ownership):**
  - `GET /api/posts/:postId/bookmark`: Verifies post is `PUBLISHED` (`404` otherwise) and returns `{ postId, bookmarked }`.
  - `POST /api/posts/:postId/bookmark`: Verifies post is `PUBLISHED`, ignores any client `userId`, creates bookmark, and rejects duplicates with HTTP `409` (including `P2002` race handling).
  - `DELETE /api/posts/:postId/bookmark`: Deletes strictly by `{ userId: req.user.id, postId }`, safely returning `200` with `removed: false` if already removed.
  - `GET /api/bookmarks`: Returns paginated `PUBLISHED` bookmarked posts for `req.user.id` ordered newest-bookmarked first, with safe author/category fields.

## 7. Client State & Persistence Flow

- Authentication state lives in React memory (`client/src/features/auth/AuthContext.jsx`); **no tokens are stored in `localStorage` or `sessionStorage`**.
- On initial page load, `AuthProvider` calls `GET /api/auth/me` with `credentials: 'include'` to hydrate the current session from the `HttpOnly` cookie.
- `ProtectedRoute` guards `/forum/new`, `/forum/posts/:id/edit`, `/bookmarks`, `/chat`, and `/account`, redirecting unauthenticated visitors to `/login`.

## 8. Real-Time Chat Flow (WebSockets / Socket.IO Foundation)

1. **HTTP + Socket.IO Server (`server/src/server.js`):** Express `app` is wrapped in `http.createServer(app)` and shared with `createSocketServer(httpServer)` (`server/src/sockets/index.js`).
2. **Origin Enforcement:** Both Socket.IO `cors` and `allowRequest` validate `req.headers.origin` against `env.trustedOrigins` (rejecting untrusted origins before handshake completion).
3. **Handshake Authentication (`server/src/sockets/socketAuth.js`):**
   - Reads the `auth_token` `HttpOnly` cookie from `socket.handshake.headers.cookie` (ignoring any client-supplied `auth.userId` or `auth.role`).
   - Verifies JWT signature and expiration via `verifyAuthToken`.
   - Queries SQLite via `prisma.user.findUnique` to confirm the user exists and has `status === "ACTIVE"`.
   - Attaches only safe fields (`id`, `username`, `displayName`, `avatarUrl`, `role`) to `socket.user`.
4. **Connection Lifecycle:** Emits `connection:ready` with `{ status: "connected", user: socket.user }`, supports `connection:status` acknowledgement callbacks, and logs non-sensitive connect/disconnect events.
5. **Chat Channels & Membership REST Flow (`/api/chat/*`, all `requireAuth`):**
   - `GET /api/chat/channels` returns public channels (`isPublic: true`) with `memberCount` and `isMember` for `req.user.id` (never exposing private channels).
   - `GET /api/chat/channels/:channelId` returns safe channel details and creator info; rejects non-members on private channels (`403`).
   - `POST /api/chat/channels/:channelId/join` adds `req.user.id` as `MEMBER` to public channels, rejecting duplicates (`409`) and private channel joins (`403`).
   - `DELETE /api/chat/channels/:channelId/leave` removes only `req.user.id`'s membership, blocks sole `OWNER` departure (`400`), and handles already-left public channels safely (`200`, `left: false`).
   - `GET /api/chat/my-channels` lists all channels (public & private) the authenticated user belongs to.
   - `GET /api/chat/channels/:channelId/messages` verifies active user + channel membership, filters `conversationId: null`, paginates (`limit <= 50`), and returns messages in chronological display order (`oldest -> newest`) with safe sender fields.
6. **Real-Time Channel Messaging & Room Access Hardening (`server/src/sockets/channelHandlers.js`, `roomManager.js`):**
   - Every authenticated socket joins a server-managed per-user room (`user:<userId>`).
   - `channel:join` / `channel:leave`: Server verifies active account + `ChannelMember` row before joining `channel:<channelId>`.
   - **REST Leave Room Eviction:** When `DELETE /api/chat/channels/:channelId/leave` removes membership, the controller accesses `req.app.get('io')` and calls `evictUserFromChannelRoom(io, userId, channelId)` (`io.in('user:<userId>').socketsLeave('channel:<channelId>')`), immediately evicting all active sockets for that user.
   - `message:send`: Validates `channelId` and `content` (1–2000 chars), re-verifies active account + channel membership, persists `Message` (`senderId = socket.user.id`, `conversationId = null`), and calls `broadcastChannelMessage` — which batch-verifies every connected recipient in `channel:<channelId>` is still `ACTIVE` and a `ChannelMember`, immediately disconnecting suspended users and evicting former members before emitting `message:new`.
7. **Frontend Channel Chat Flow (`client/src/pages/ChatPage.jsx`):**
   - Protected by `ProtectedRoute` at `/chat`. Connects via `socket.io-client` (`withCredentials: true`, zero `localStorage` tokens).
   - Loads joined (`/api/chat/my-channels`) and public (`/api/chat/channels`) channels, joins the selected joined channel's Socket.IO room (`channel:join`), and loads chronological history (`GET /api/chat/channels/:channelId/messages`).
   - Sends messages via `message:send` with ack callback (clearing draft only on `status === 'ok'`, preventing empty/>2000-char/pending-duplicate sends), deduplicates incoming `message:new` broadcasts by `message.id`, and cleans up listeners + disconnects on unmount.
8. **Direct Messaging Flow (`server/src/modules/chat/directMessage.service.js`, `server/src/sockets/directMessageHandlers.js`):**
   - `POST /api/chat/conversations` creates or returns the existing 1-on-1 conversation between `req.user.id` and `recipientId` (rejecting self-chat and inactive/missing recipients, preventing duplicate conversations across both directions).
   - `GET /api/chat/conversations` returns only conversations where `req.user.id` is a `ConversationMember`, including safe `otherParticipant` info and `lastMessage`.
   - `GET /api/chat/conversations/:conversationId/messages` enforces active account + conversation membership, filters `channelId: null`, and returns paginated chronological messages (default `25`, max `50`).
   - Socket.IO `conversation:join`, `conversation:leave`, and `direct-message:send` verify active account + `ConversationMember`, persist `Message` (`channelId: null`) + bump `conversation.updatedAt` in a transaction, and emit `direct-message:new` via `broadcastDirectMessage` only to verified active conversation members.
   - Frontend `DirectMessagesPanel.jsx` (under `/chat` → **Direct Messages** tab) queries `GET /api/chat/users` (excluding self and private fields) to start/open conversations, shares the existing `HttpOnly`-cookie Socket.IO connection, listens to `direct-message:new` independently from channel `message:new`, deduplicates by `message.id`, and emits `conversation:leave` / cleans up listeners on conversation switch or tab unmount.
