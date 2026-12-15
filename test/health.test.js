import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.js';

test('GET /healthz responds ok', async () => {
  const server = createServer();
  const port = await server.listen(0);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/healthz`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
  } finally {
    await server.close();
  }
});

test('serves the page shell', async () => {
  const server = createServer();
  const port = await server.listen(0);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(res.status, 200);
    assert.match(await res.text(), /<title>Card Sleuth<\/title>/);
  } finally {
    await server.close();
  }
});
