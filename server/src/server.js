import http from 'node:http';
import app from './app.js';
import { env } from './config/env.js';
import { createSocketServer } from './sockets/index.js';

const httpServer = http.createServer(app);
createSocketServer(httpServer, app);

httpServer.listen(env.port, () => {
  console.log(
    `Server listening on http://localhost:${env.port} (${env.nodeEnv})`
  );
});
