# Data, Schemas & Models

> **Status:** Phase 3 — SQLite (`3.46.0`) + Prisma ORM (`6.19.3`) schema implemented, migrated, seeded, and verified.

## 1. Database Overview

- **Engine:** SQLite `3.46.0` stored at `server/prisma/dev.db` (excluded from Git via `.gitignore`).
- **ORM:** Prisma `6.19.3` & `@prisma/client` `6.19.3`.
- **Schema file:** `server/prisma/schema.prisma`
- **Reusable client:** `server/src/config/prisma.js`
- **App-level enum constants:** `server/src/config/constants.js` (SQLite stores roles, statuses, and types as `String` columns, validated in application code).

## 2. Entity Summary (14 Models)

> **Implementation note:** 11 models (`User`, `Category`, `Post`, `Comment`, `Vote`, `Bookmark`, `ChatChannel`, `ChannelMember`, `Conversation`, `ConversationMember`, `Message`) are actively used by implemented backend and frontend features. The remaining 3 models (`Tag`, `Notification`, `Report`) are defined in `schema.prisma` and seeded for future phases.

| Model | Purpose | Key Constraints & Indexes |
| :--- | :--- | :--- |
| `User` | Core account identity (no plaintext passwords, minimal PII) | `@unique(username)`, `@unique(email)`, `@@index([role])`, `@@index([status])` |
| `Category` | Top-level forum discussion categories | `@unique(name)`, `@unique(slug)` |
| `Tag` | Reusable topic tags (many-to-many with `Post`) | `@unique(name)`, `@unique(slug)` |
| `Post` | Forum discussion threads | `@unique(slug)`, `@@index([authorId])`, `@@index([categoryId])`, `@@index([status, createdAt])`, `@@index([isPinned, createdAt])` |
| `Comment` | Discussion replies with optional nested `parentId` | `@@index([postId, createdAt])`, `@@index([authorId])`, `@@index([parentId])` |
| `Vote` | Upvote (`1`) / downvote (`-1`) on posts | `@@unique([userId, postId])`, `@@index([postId])` |
| `Bookmark` | Saved posts per user | `@@unique([userId, postId])`, `@@index([userId, createdAt])` |
| `ChatChannel` | Public or private real-time chat channels | `@unique(name)`, `@unique(slug)`, `@@index([isPublic])`, `@@index([createdById])` |
| `ChannelMember` | User membership & role inside a `ChatChannel` | `@@unique([channelId, userId])`, `@@index([userId])` |
| `Conversation` | Direct message conversation container | `@@index([updatedAt])` |
| `ConversationMember` | User participation in a `Conversation` | `@@unique([conversationId, userId])`, `@@index([userId])` |
| `Message` | Chat message belonging to either a `ChatChannel` or a `Conversation` | `@@index([channelId, createdAt])`, `@@index([conversationId, createdAt])`, `@@index([senderId])` |
| `Notification` | User notifications (comments, replies, votes, DMs, moderation) | `@@index([userId, isRead, createdAt])` |
| `Report` | Moderation reports targeting a post, comment, message, or user | `@@index([status, createdAt])`, `@@index([targetType])`, `@@index([reporterId])`, `@@index([reviewedById])` |

## 3. Entity Relationships & Deletion Rules

- **Forum core:**
  - `User` 1→N `Post` (`onDelete: Cascade`), `Category` 1→N `Post` (`onDelete: Restrict` to prevent accidental category deletion while posts exist).
  - `Post` M↔N `Tag` (Prisma implicit join table `_PostToTag`).
  - `Post` 1→N `Comment` (`onDelete: Cascade`); `Comment` self-relation `parent` / `replies` (`onDelete: SetNull` so deleting a parent comment does not break or silently drop child replies).
  - `User` + `Post` → `Vote` and `Bookmark` (`onDelete: Cascade`, unique on `(userId, postId)`).
- **Real-time chat:**
  - `ChatChannel` 1→N `ChannelMember` (`onDelete: Cascade`, unique on `(channelId, userId)`) and `User` 1→N `ChatChannel` as creator (`onDelete: Restrict`).
  - `Conversation` 1→N `ConversationMember` (`onDelete: Cascade`, unique on `(conversationId, userId)`).
  - `Message` belongs to `sender` (`User`, `onDelete: Cascade`) and either `ChatChannel` (`onDelete: Cascade`) or `Conversation` (`onDelete: Cascade`). Application services must enforce XOR (`channelId` XOR `conversationId`).
- **Notifications & moderation:**
  - `Notification` links recipient `user` (`Cascade`) and optional `actor` (`SetNull`).
  - `Report` links `reporter` (`Cascade`), optional `reviewedBy` (`SetNull`), and one target (`post`, `comment`, `message` with `Cascade`, or `reportedUser` with `SetNull`). Application services must validate that the target foreign key matches `targetType`.

## 4. Application-Level Constants (`server/src/config/constants.js`)

- `USER_ROLES`: `MEMBER`, `MODERATOR`, `ADMIN`
- `USER_STATUSES`: `ACTIVE`, `SUSPENDED`, `BANNED`
- `POST_STATUSES`: `DRAFT`, `PUBLISHED`, `LOCKED`, `ARCHIVED`, `REMOVED`
- `COMMENT_STATUSES`: `VISIBLE`, `HIDDEN`, `REMOVED`
- `VOTE_VALUES`: `UPVOTE (1)`, `DOWNVOTE (-1)`
- `CHANNEL_MEMBER_ROLES`: `MEMBER`, `MODERATOR`, `OWNER`
- `NOTIFICATION_TYPES`: `POST_COMMENT`, `COMMENT_REPLY`, `POST_VOTE`, `DIRECT_MESSAGE`, `CHANNEL_MENTION`, `MODERATION_ACTION`
- `REPORT_TARGET_TYPES`: `POST`, `COMMENT`, `MESSAGE`, `USER`
- `REPORT_STATUSES`: `OPEN`, `UNDER_REVIEW`, `RESOLVED`, `DISMISSED`

## 5. Migrations & Seed Commands

Run from `server/` (with `DATABASE_URL="file:./dev.db"` in `.env`):

```bash
npm run db:validate   # Validate prisma/schema.prisma
npm run db:generate   # Generate @prisma/client
npm run db:migrate    # Run Prisma migrations (initial: 20261206084935_init)
npm run db:seed       # Seed fictional sample data (idempotent / repeatable)
npm run db:studio     # Inspect local SQLite database in Prisma Studio
```

### Development-Only Seed Accounts

All seed accounts use entirely fictional `@example.com` emails and `scrypt`-hashed passwords (never plaintext). For local development testing only, the seed password before hashing is `DevPass123!`:

| Username | Email | Role |
| :--- | :--- | :--- |
| `alice_admin` | `alice.admin@example.com` | `ADMIN` |
| `maya_mod` | `maya.mod@example.com` | `MODERATOR` |
| `liam_dev` | `liam.dev@example.com` | `MEMBER` |
| `priya_ui` | `priya.ui@example.com` | `MEMBER` |

## 6. Datasets & ML Models

This project is a full-stack community forum and real-time chat application and does not include ML training datasets or machine learning models.
