// Deterministic RNG for tests (mulberry32).
export function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

import { io as connect } from 'socket.io-client';
import { createServer } from '../src/server.js';

/** Starts a server on a random port. Call `stop()` when done. */
export async function startServer(options) {
  const server = createServer(options);
  const port = await server.listen(0);
  const clients = [];
  return {
    server,
    port,
    client() {
      const socket = connect(`http://127.0.0.1:${port}`, { transports: ['websocket'], forceNew: true });
      clients.push(socket);
      return socket;
    },
    async stop() {
      clients.forEach((c) => c.disconnect());
      await server.close();
    },
  };
}

export function emit(socket, event, payload) {
  return new Promise((resolve) => socket.emit(event, payload, resolve));
}

/** Resolves with the next payload of `event` that matches `predicate`. */
export function next(socket, event, predicate = () => true) {
  return new Promise((resolve) => {
    const listener = (payload) => {
      if (!predicate(payload)) return;
      socket.off(event, listener);
      resolve(payload);
    };
    socket.on(event, listener);
  });
}
