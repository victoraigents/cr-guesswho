import { createServer as createHttpServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';

const publicDir = fileURLToPath(new URL('../public', import.meta.url));

export function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.get('/healthz', (_req, res) => res.json({ ok: true }));
  app.use(express.static(publicDir, { maxAge: '1h' }));

  const httpServer = createHttpServer(app);
  const io = new Server(httpServer, { serveClient: true });

  return {
    app,
    io,
    httpServer,
    listen(port = 0) {
      return new Promise((resolve) => {
        httpServer.listen(port, () => resolve(httpServer.address().port));
      });
    },
    close() {
      return new Promise((resolve) => io.close(() => resolve()));
    },
  };
}
