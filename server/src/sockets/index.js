import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { registerChannelHandlers } from './channelHandlers.js';
import { registerDirectMessageHandlers } from './directMessageHandlers.js';
import { getUserRoomName } from './roomManager.js';
import { authenticateSocket } from './socketAuth.js';

function isOriginAllowed(origin) {
  return !origin || env.trustedOrigins.includes(origin);
}

export function createSocketServer(httpServer, app = null) {
  const io = new Server(httpServer, {
    cors: {
      origin(origin, callback) {
        if (isOriginAllowed(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`Origin not allowed: ${origin}`));
      },
      credentials: true,
    },
    allowRequest(req, callback) {
      const origin = req.headers?.origin;
      if (isOriginAllowed(origin)) {
        return callback(null, true);
      }
      return callback('Untrusted origin', false);
    },
  });

  if (app && typeof app.set === 'function') {
    app.set('io', io);
  }

  io.use(authenticateSocket);

  io.on('connection', (socket) => {
    // Join server-managed per-user room so all sockets for this user can be
    // cleanly evicted from channels or disconnected if suspended.
    socket.join(getUserRoomName(socket.user.id));

    if (env.nodeEnv !== 'test') {
      console.log(
        `Socket connected: socketId=${socket.id} userId=${socket.user.id}`
      );
    }

    socket.emit('connection:ready', {
      status: 'connected',
      user: socket.user,
    });

    socket.on('connection:status', (ack) => {
      if (typeof ack === 'function') {
        ack({
          status: 'connected',
          user: socket.user,
        });
      }
    });

    registerChannelHandlers(io, socket);
    registerDirectMessageHandlers(io, socket);

    socket.on('disconnect', (reason) => {
      if (env.nodeEnv !== 'test') {
        console.log(
          `Socket disconnected: socketId=${socket.id} userId=${socket.user.id} reason=${reason}`
        );
      }
    });
  });

  return io;
}
