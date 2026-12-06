# Modules & Internals

> **Status:** Core backend and frontend modules implemented and verified (Auth, Categories, Posts, Comments, Votes, Bookmarks, Real-Time Channel Chat, and 1-on-1 Direct Messaging).

## 1. Backend Modules

### `server/src/modules/auth/`
| File | Responsibility |
| :--- | :--- |
| `auth.routes.js` | Defines `POST /register`, `POST /login`, `GET /me` (protected by `requireAuth`), and `POST /logout`. |
| `auth.controller.js` | Thin HTTP handlers that call validators/services, set/clear the `auth_token` cookie, and send consistent JSON responses. |
| `auth.service.js` | Business logic: duplicate checks, `scrypt` password hashing/verification, enforcing `MEMBER`/`ACTIVE` on registration, verifying active status on login, and user sanitization (`sanitizeUser`). |
| `auth.validator.js` | Input validation for registration (`username`, `email`, `password`, `displayName`) and login (`email`, `password`). Strips/ignores any client-supplied role or status. |

### `server/src/modules/categories/`
| File | Responsibility |
| :--- | :--- |
| `category.routes.js` | Public read-only routes: `GET /` and `GET /:identifier`. |
| `category.controller.js` | Thin HTTP handlers returning consistent JSON responses. |
| `category.service.js` | Queries categories with published post counts (`POST_STATUSES.PUBLISHED`) by list, ID, or slug. |
| `category.validator.js` | Validates positive integer ID or lowercase hyphenated slug. |

### `server/src/modules/posts/`
| File | Responsibility |
| :--- | :--- |
| `post.routes.js` | Public `GET /` and `GET /:id`; protected `POST /`, `PUT /:id`, `DELETE /:id` (`requireAuth`). |
| `post.controller.js` | Thin HTTP handlers delegating validation and business logic to validator/service. |
| `post.service.js` | Published post listing (pagination, category filter, newest-first), safe author projection, slug generation, and author/Admin/Moderator ownership checks. |
| `post.validator.js` | Validates post IDs, pagination query (`page`, `limit <= 50`, `category`), and create/update payloads (stripping client `authorId`/`status`). |

### `server/src/modules/comments/`
| File | Responsibility |
| :--- | :--- |
| `comment.routes.js` | Exports `postCommentRoutes` (`GET /`, `POST /`, `POST /:commentId/replies` mounted at `/api/posts/:postId/comments`) and `commentRoutes` (`PUT /:id`, `DELETE /:id` mounted at `/api/comments`). |
| `comment.controller.js` | Thin HTTP handlers delegating validation and business logic to validator/service. |
| `comment.service.js` | Published-post checks, oldest-first comment + 1-level reply queries, safe author projection, author/Admin/Moderator permissions, and soft-delete placeholder when replies exist. |
| `comment.validator.js` | Validates positive integer IDs and comment content (1–3000 chars), ignoring client-supplied `authorId`, `postId`, `parentId`, or `status`. |

### `server/src/modules/votes/`
| File | Responsibility |
| :--- | :--- |
| `vote.routes.js` | Mounted at `/api/posts/:postId/votes`: `GET /` (`optionalAuth`) and `POST /` (`requireAuth`). |
| `vote.controller.js` | Thin HTTP handlers delegating validation and transactional vote logic to validator/service. |
| `vote.service.js` | Transactional create/update/remove voting on published posts, `P2002` conflict handling, and upvote/downvote/score aggregation. |
| `vote.validator.js` | Validates positive integer `postId` and strict numeric vote value (`1` or `-1`), ignoring client `userId`. |

### `server/src/modules/bookmarks/`
| File | Responsibility |
| :--- | :--- |
| `bookmark.routes.js` | Exports `postBookmarkRoutes` (`GET/POST/DELETE` mounted at `/api/posts/:postId/bookmark`) and `bookmarkRoutes` (`GET /` mounted at `/api/bookmarks`), all protected by `requireAuth`. |
| `bookmark.controller.js` | Thin HTTP handlers returning consistent JSON responses. |
| `bookmark.service.js` | Published-post checks, `req.user.id`-scoped status/create/remove/paginated-list queries, `409`/`P2002` duplicate prevention, and safe author/category projections. |
| `bookmark.validator.js` | Validates positive integer `postId` and pagination query (`page`, `limit <= 50`). |

### `server/src/modules/chat/`
| File | Responsibility |
| :--- | :--- |
| `chat.routes.js` | Mounted at `/api/chat` (all protected by `requireAuth`): channel routes (`GET /channels`, `GET /channels/:channelId`, `GET /channels/:channelId/messages`, `POST /channels/:channelId/join`, `DELETE /channels/:channelId/leave`, `GET /my-channels`) and direct messaging routes (`POST /conversations`, `GET /conversations`, `GET /conversations/:conversationId/messages`, `GET /users`). |
| `chat.controller.js` | Thin HTTP handlers returning consistent JSON responses; triggers `evictUserFromChannelRoom` via `req.app.get('io')` on REST channel leave. |
| `chat.service.js` | Channel discovery, membership management, shared `assertActiveUserAndChannelMembership`, paginated chronological `listChannelMessages` (`conversationId: null`), and `createChannelMessage`. |
| `directMessage.service.js` | `startOrGetConversation` (prevents self-chat & duplicates), `listUserConversations` (safe `otherParticipant` + `lastMessage`), `assertActiveUserAndConversationMembership`, paginated chronological `listConversationMessages` (`channelId: null`), and transactional `createDirectMessage`. |
| `chat.validator.js` | Validates positive integer `:channelId` & `:conversationId`, `recipientId`, message content (1–2000 chars), pagination query (`page`, `limit <= 50`), and user search query (`validateUserSearchQuery`, max 50 chars, `limit <= 25`). |

### `server/src/sockets/`
| File | Responsibility |
| :--- | :--- |
| `index.js` | `createSocketServer(httpServer, app)` — attaches `io` via `app.set('io', io)`, enforces `env.trustedOrigins` (CORS + `allowRequest`), joins each socket to `user:<userId>`, registers `authenticateSocket`, `registerChannelHandlers`, and `registerDirectMessageHandlers`. |
| `socketAuth.js` | `parseCookieHeader` & `authenticateSocket` — extracts `auth_token` cookie, verifies JWT via `verifyAuthToken`, validates user existence & `ACTIVE` status in SQLite, and attaches safe `socket.user`. |
| `roomManager.js` | Channel, conversation, and user room helpers, eviction/disconnect utilities, `broadcastChannelMessage`, and `broadcastDirectMessage` (batch-verifying active status & membership of all recipients before delivery). |
| `channelHandlers.js` | Handles `channel:join`, `channel:leave`, and `message:send` with server-side verification, persistence, ack callbacks, and guarded `broadcastChannelMessage`. |
| `directMessageHandlers.js` | Handles `conversation:join`, `conversation:leave`, and `direct-message:send` with server-side verification, persistence, ack callbacks, and guarded `broadcastDirectMessage`. |

## 2. Backend Middleware & Shared Utilities

| File | Responsibility |
| :--- | :--- |
| `server/src/config/env.js` | Loads and validates `NODE_ENV`, `PORT`, `CLIENT_ORIGIN`, `DATABASE_URL`, `JWT_SECRET` (≥ 32 chars), and `JWT_EXPIRES_IN`. |
| `server/src/config/constants.js` | Frozen role, status, vote, notification, and report constants for SQLite application-level validation. |
| `server/src/config/prisma.js` | Reusable Prisma Client singleton. |
| `server/src/middleware/auth.js` | `requireAuth` (verifies JWT cookie + loads fresh `role`/`status` from DB), `optionalAuth` (populates `req.user` if valid active session, else `null`), and `requireRole(...roles)`. |
| `server/src/middleware/csrfProtection.js` | Validates `Origin` against `env.trustedOrigins` (with `Referer` fallback), rejects cookie-authenticated state-changing requests missing both `Origin` and `Referer` (`403`), and rejects simple form `Content-Type`s (`application/x-www-form-urlencoded`, `multipart/form-data`, `text/plain`) (`415`). Safe methods (`GET`, `HEAD`, `OPTIONS`) pass through. |
| `server/src/middleware/rateLimiters.js` | In-memory `express-rate-limit` limiters (`loginRateLimiter`: 10/15m, `registerRateLimiter`: 15/15m) returning HTTP `429` JSON errors. Suitable for single-instance/local setups only (not shared across multiple production server instances). |
| `server/src/middleware/notFound.js` & `errorHandler.js` | Centralized JSON 404 and error formatting (hides 5xx stack details in production). |
| `server/src/utils/password.js` | Single `crypto.scrypt` password hashing (`randomBytes(16)` salt) and `timingSafeEqual` verification, shared by auth service and `prisma/seed.js`. |
| `server/src/utils/jwt.js` | Signs and verifies JWTs (`sub: String(userId)`) via `jsonwebtoken`. |
| `server/src/utils/cookies.js` | `HttpOnly`, `SameSite=Lax`, `Secure` (production) cookie helpers for `auth_token`. |
| `server/src/utils/AppError.js` | Custom operational error class with HTTP status code and optional field `errors`. |

## 3. Frontend Modules

| File | Responsibility |
| :--- | :--- |
| `client/src/services/apiConfig.js` | Resolves and validates `VITE_API_URL`. |
| `client/src/services/authService.js` | Cookie-credentialed `fetch` wrappers for `/auth/register`, `/auth/login`, `/auth/me`, and `/auth/logout`. |
| `client/src/features/auth/AuthContext.jsx` | Provides `user`, `isAuthenticated`, `isLoading`, `register`, `login`, and `logout` via React Context. |
| `client/src/features/auth/ProtectedRoute.jsx` | Redirects unauthenticated users to `/login` while preserving target path. |
| `client/src/hooks/useAuth.js` | Convenience hook consuming `AuthContext`. |
| `client/src/pages/RegisterPage.jsx`, `LoginPage.jsx`, `AccountPage.jsx` | Authentication forms and protected account view. |
| `client/src/services/forumService.js` | Cookie-credentialed `fetch` wrappers for `/categories` and `/posts` CRUD endpoints. |
| `client/src/services/commentService.js` | Cookie-credentialed `fetch` wrappers for `/posts/:postId/comments`, replies, and `/comments/:id`. |
| `client/src/services/voteService.js` | Cookie-credentialed `fetch` wrappers for `/posts/:postId/votes`. |
| `client/src/services/bookmarkService.js` | Cookie-credentialed `fetch` wrappers for `/posts/:postId/bookmark` and `/bookmarks`. |
| `client/src/services/chatService.js` | Cookie-credentialed `fetch` wrappers for `/chat/channels`, `/chat/my-channels`, join/leave, channel message history, `/chat/conversations`, DM history, and `/chat/users`. |
| `client/src/services/socketService.js` | Creates authenticated `socket.io-client` connection (`withCredentials: true`) targeting `apiConfig.socketUrl`. |
| `client/src/features/chat/chatUtils.js` | `MAX_MESSAGE_LENGTH` (`2000`), `appendUniqueMessage` deduplication by `id`, and `formatMessageTime`. |
| `client/src/features/chat/DirectMessagesPanel.jsx` | Direct messaging UI (user search/start conversation, conversation list with previews, chronological DM history, real-time `conversation:join`/`leave` & `direct-message:send`/`new` with cleanup). |
| `client/src/pages/ChatPage.jsx` | Protected `/chat` interface with **Channel Chat** and **Direct Messages** tabs, sharing a single authenticated Socket.IO connection. |
| `client/src/features/forum/forumUtils.js` | Frontend `canModifyPost(user, post)` permission helper and `formatPostDate` utility. |
| `client/src/features/forum/CommentsSection.jsx` | Reusable comments & 1-level replies UI with guest login prompt, inline edit, and confirmed delete. |
| `client/src/features/forum/VoteControls.jsx` | Reusable upvote/downvote control bar with active state highlight, guest login prompt, pending submission lock, and error feedback. |
| `client/src/features/forum/BookmarkButton.jsx` | Reusable bookmark toggle button with active highlight, guest login prompt, pending lock, and error feedback. |
| `client/src/pages/BookmarksPage.jsx` | Protected Saved Posts page (`/bookmarks`) with pagination, empty/loading/error states, and inline remove action. |
| `client/src/pages/ForumPage.jsx`, `PostDetailPage.jsx`, `CreatePostPage.jsx`, `EditPostPage.jsx` | Forum listing with category filter & pagination, post detail with confirmed delete, and protected create/edit forms. |
| `client/src/layouts/MainLayout.jsx` | Sticky navigation bar with skip-to-main-content link, `<NavLink>` active states (Home, Forum, Chat, Saved, Account, Login/Register), and Log Out button. |
