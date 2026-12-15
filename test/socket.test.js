import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, emit, next } from './helpers.js';

test('create and join a room over sockets; both get the same board', async () => {
  const ctx = await startServer();
  try {
    const host = ctx.client();
    const guest = ctx.client();
    const created = await emit(host, 'room:create', { name: 'Ana', boardSize: 20 });
    assert.equal(created.ok, true);
    assert.match(created.code, /^[A-Z]{4}$/);

    const hostPlaying = next(host, 'room:state', (s) => s.status === 'playing');
    const guestPlaying = next(guest, 'room:state', (s) => s.status === 'playing');
    const joined = await emit(guest, 'room:join', { code: created.code, name: 'Bob' });
    assert.equal(joined.ok, true);

    const [a, b] = await Promise.all([hostPlaying, guestPlaying]);
    assert.equal(a.board.length, 20);
    assert.deepEqual(a.board, b.board);
    assert.equal(a.opponent.name, 'Bob');
    assert.equal(b.opponent.name, 'Ana');
  } finally {
    await ctx.stop();
  }
});

test('join errors are reported in the ack', async () => {
  const ctx = await startServer();
  try {
    const [a, b, c] = [ctx.client(), ctx.client(), ctx.client()];
    assert.equal((await emit(a, 'room:join', { code: 'QQQQ', name: 'A' })).error, 'room_not_found');
    const { code } = await emit(a, 'room:create', { name: 'A' });
    await emit(b, 'room:join', { code, name: 'B' });
    const full = await emit(c, 'room:join', { code, name: 'C' });
    assert.deepEqual([full.ok, full.error], [false, 'room_full']);
    assert.equal((await emit(a, 'room:create', { name: 'A' })).error, 'already_in_room');
  } finally {
    await ctx.stop();
  }
});

test('the opponent sees a disconnection', async () => {
  const ctx = await startServer();
  try {
    const [a, b] = [ctx.client(), ctx.client()];
    const { code } = await emit(a, 'room:create', { name: 'A' });
    await emit(b, 'room:join', { code, name: 'B' });
    const gone = next(a, 'room:state', (s) => s.opponent && !s.opponent.connected);
    b.disconnect();
    assert.equal((await gone).opponent.name, 'B');
  } finally {
    await ctx.stop();
  }
});
