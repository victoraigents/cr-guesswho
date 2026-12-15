import { createServer as createHttpServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { RoomManager } from './rooms.js';
import { attachSocketHandlers } from './socket.js';

const publicDir = fileURLToPath(new URL('../public', import.meta.url));

export const SWEEP_INTERVAL_MS = 60 * 1000;

export function createServer({ rng = Math.random, now = Date.now } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.get('/healthz', (_req, res) => res.json({ ok: true }));
  app.use(express.static(publicDir, { maxAge: '1h' }));

  const httpServer = createHttpServer(app);
  // Every message is small; refuse anything bigger.
  const io = new Server(httpServer, { serveClient: true, maxHttpBufferSize: 16 * 1024 });
  const rooms = new RoomManager({ rng, now });
  const sweep = attachSocketHandlers(io, rooms, { now });
  const sweepTimer = setInterval(sweep, SWEEP_INTERVAL_MS);
  sweepTimer.unref();

  return {
    app,
    io,
    rooms,
    sweep,
    httpServer,
    listen(port = 0) {
      return new Promise((resolve) => {
        httpServer.listen(port, () => resolve(httpServer.address().port));
      });
    },
    close() {
      clearInterval(sweepTimer);
      return new Promise((resolve) => io.close(() => resolve()));
    },
  };
}
