import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RoomManager, ROOM_TTL_MS, EMPTY_ROOM_TTL_MS } from '../src/rooms.js';
import { RATE_BURST } from '../src/socket.js';
import { startServer, emit, next } from './helpers.js';

function clock(start = 1_000_000) {
  const c = { t: start, now: () => c.t };
  return c;
}

test('authenticate accepts the right token only', () => {
  const rooms = new RoomManager();
  const { room, player } = rooms.create({ name: 'Ana' });
  assert.equal(rooms.authenticate({ code: room.code, playerId: player.id, token: player.token }).player, player);
  for (const bad of [
    { code: room.code, playerId: player.id, token: 'nope' },
    { code: room.code, playerId: player.id, token: `${player.token.slice(0, -1)}x` },
    { code: room.code, playerId: 'someone', token: player.token },
    { code: 'ZZZZ', playerId: player.id, token: player.token },
    { code: room.code, playerId: player.id, token: 42 },
    {},
  ]) {
    assert.throws(() => rooms.authenticate(bad), { code: 'invalid_session' });
  }
});

test('rooms expire after inactivity, and sooner when nobody is connected', () => {
  const c = clock();
  const rooms = new RoomManager({ now: c.now });
  const { room: busy, player: a } = rooms.create({ name: 'A' });
  rooms.connect(busy, a, 's1');
  const { room: empty } = rooms.create({ name: 'B' }); // never connected
  c.t += EMPTY_ROOM_TTL_MS + 1;
  assert.deepEqual(rooms.sweep(), [empty.code]);
  rooms.touch(busy);
  c.t += ROOM_TTL_MS - 1;
  assert.deepEqual(rooms.sweep(), []);
  c.t += 2;
  assert.deepEqual(rooms.sweep(), [busy.code]);
  assert.equal(rooms.rooms.size, 0);
});

test('a disconnected seat is kept; leaving gives it up', () => {
  const rooms = new RoomManager();
  const { room, player: a } = rooms.create({ name: 'A' });
  const { player: b } = rooms.join({ code: room.code, name: 'B' });
  rooms.connect(room, a, 's1');
  rooms.connect(room, b, 's2');
  rooms.disconnect(room, b, 'stale-socket');
  assert.equal(b.connected, true);
  rooms.disconnect(room, b, 's2');
  assert.equal(b.connected, false);
  assert.equal(room.emptySince, null);
  assert.equal(rooms.leave(room, b), false);
  assert.equal(rooms.viewFor(room, a.id).opponent.left, true);
  assert.throws(() => rooms.authenticate({ code: room.code, playerId: b.id, token: 'x' }), { code: 'invalid_session' });
  assert.equal(rooms.leave(room, a), true);
  assert.equal(rooms.rooms.has(room.code), false);
});

test('the host leaving a waiting room removes it', () => {
  const rooms = new RoomManager();
  const { room, player } = rooms.create({ name: 'A' });
  assert.equal(rooms.leave(room, player), true);
  assert.equal(rooms.rooms.size, 0);
});

test('reloading the page rejoins the same game with the token', async () => {
  const ctx = await startServer();
  try {
    const [a, b] = [ctx.client(), ctx.client()];
    const host = await emit(a, 'room:create', { name: 'Ana', boardSize: 12 });
    assert.ok(host.token && host.playerId);
    await emit(b, 'room:join', { code: host.code, name: 'Bob' });
    const room = ctx.server.rooms.get(host.code);
    const aId = host.playerId;
    if (room.game.turn !== aId) {
      await emit(b, 'game:ask', { text: 'Is it a spell?' });
      await emit(a, 'game:answer', { yes: false });
    }
    await emit(a, 'game:flip', { key: room.board[0].key, down: true });
    await emit(a, 'game:ask', { text: 'Is it a troop?' });

    const offline = next(b, 'room:state', (s) => !s.opponent.connected);
    a.disconnect();
    await offline;
    assert.ok(ctx.server.rooms.rooms.has(host.code), 'room kept while a player is away');

    const back = ctx.client();
    const online = next(b, 'room:state', (s) => s.opponent.connected);
    const restored = next(back, 'room:state');
    const res = await emit(back, 'room:rejoin', { code: host.code, playerId: aId, token: host.token });
    assert.equal(res.ok, true);
    const state = await restored;
    await online;
    assert.equal(state.you.name, 'Ana');
    assert.deepEqual(state.game.flipped, [room.board[0].key]);
    assert.equal(state.game.phase, 'answer');
    assert.equal(state.game.question.text, 'Is it a troop?');
    assert.equal(state.game.log.at(-1).text, 'Is it a troop?');
  } finally {
    await ctx.stop();
  }
});

test('a wrong token cannot take a seat', async () => {
  const ctx = await startServer();
  try {
    const [a, thief] = [ctx.client(), ctx.client()];
    const host = await emit(a, 'room:create', { name: 'Ana' });
    const res = await emit(thief, 'room:rejoin', { code: host.code, playerId: host.playerId, token: 'guess' });
    assert.deepEqual([res.ok, res.error], [false, 'invalid_session']);
    assert.equal((await emit(thief, 'game:ask', { text: 'Hi?' })).error, 'not_in_room');
  } finally {
    await ctx.stop();
  }
});

test('opening the game in a second tab moves the seat there', async () => {
  const ctx = await startServer();
  try {
    const [first, second] = [ctx.client(), ctx.client()];
    const host = await emit(first, 'room:create', { name: 'Ana' });
    const replaced = next(first, 'room:replaced');
    await emit(second, 'room:rejoin', { code: host.code, playerId: host.playerId, token: host.token });
    await replaced;
    assert.equal((await emit(first, 'room:leave')).ok, true);
    assert.ok(ctx.server.rooms.rooms.has(host.code), 'the stale tab cannot remove the room');
  } finally {
    await ctx.stop();
  }
});

test('expired rooms are announced to connected players', async () => {
  const c = clock(Date.now());
  const ctx = await startServer({ now: c.now });
  try {
    const a = ctx.client();
    await emit(a, 'room:create', { name: 'Ana' });
    const closed = next(a, 'room:closed');
    c.t += ROOM_TTL_MS + 1;
    ctx.server.sweep();
    await closed;
    assert.equal(ctx.server.rooms.rooms.size, 0);
  } finally {
    await ctx.stop();
  }
});

test('bad payloads and floods are refused', async () => {
  const ctx = await startServer();
  try {
    const a = ctx.client();
    assert.equal((await emit(a, 'room:create', 'not an object')).error, 'invalid_name');
    assert.equal((await emit(a, 'room:create', ['Ana'])).error, 'invalid_name');
    assert.equal((await emit(a, 'room:create', { name: 'Ana', boardSize: '24' })).error, 'invalid_board_size');
    const replies = await Promise.all(
      Array.from({ length: RATE_BURST + 5 }, () => emit(a, 'room:join', { code: 'QQQQ', name: 'A' })),
    );
    assert.ok(replies.some((r) => r.error === 'rate_limited'));
  } finally {
    await ctx.stop();
  }
});
