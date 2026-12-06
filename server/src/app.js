import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { env } from './config/env.js';
import { csrfProtection } from './middleware/csrfProtection.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import authRoutes from './modules/auth/auth.routes.js';
import bookmarkRoutes, {
  postBookmarkRoutes,
} from './modules/bookmarks/bookmark.routes.js';
import categoryRoutes from './modules/categories/category.routes.js';
import chatRoutes from './modules/chat/chat.routes.js';
import commentRoutes, {
  postCommentRoutes,
} from './modules/comments/comment.routes.js';
import postRoutes from './modules/posts/post.routes.js';
import voteRoutes from './modules/votes/vote.routes.js';

const app = express();

app.use(
  cors({
    origin(origin, callback) {
      // Allow requests without an Origin header (e.g., curl, health probes, Supertest)
      if (!origin || env.trustedOrigins.includes(origin)) {
        return callback(null, true);
      }

      const corsError = new Error(`CORS policy blocked origin: ${origin}`);
      corsError.statusCode = 403;
      return callback(corsError);
    },
    credentials: true,
  })
);

app.use(cookieParser());
app.use(csrfProtection);
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    message: 'Server is healthy',
    data: {
      service: 'community-forum-server',
      environment: env.nodeEnv,
      timestamp: new Date().toISOString(),
      uptime: Number(process.uptime().toFixed(2)),
    },
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/posts/:postId/comments', postCommentRoutes);
app.use('/api/posts/:postId/votes', voteRoutes);
app.use('/api/posts/:postId/bookmark', postBookmarkRoutes);
app.use('/api/posts', postRoutes);
app.use('/api/comments', commentRoutes);
app.use('/api/bookmarks', bookmarkRoutes);
app.use('/api/chat', chatRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
