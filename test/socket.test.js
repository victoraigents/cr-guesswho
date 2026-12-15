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

test('a full game over sockets, then a rematch with a new board', async () => {
  const ctx = await startServer();
  try {
    const [a, b] = [ctx.client(), ctx.client()];
    const { code } = await emit(a, 'room:create', { name: 'Ana', boardSize: 12 });
    const started = next(a, 'room:state', (s) => s.game);
    await emit(b, 'room:join', { code, name: 'Bob' });
    const first = await started;
    const [asker, answerer] = first.game.turn === 'you' ? [a, b] : [b, a];

    const asked = next(answerer, 'room:state', (s) => s.game.phase === 'answer');
    assert.equal((await emit(answerer, 'game:ask', { text: 'Spell?' })).error, 'not_your_turn');
    assert.equal((await emit(asker, 'game:ask', { text: 'Is it a spell?' })).ok, true);
    const pending = await asked;
    assert.deepEqual(pending.game.question, { text: 'Is it a spell?', by: 'opponent' });

    const answered = next(asker, 'room:state', (s) => s.game.phase === 'ask');
    assert.equal((await emit(answerer, 'game:answer', { yes: true })).ok, true);
    assert.equal((await answered).game.turn, 'opponent');

    // The answerer now plays: flip a card, then guess right.
    const room = ctx.server.rooms.get(code);
    const answererId = room.players.find((p) => p.socketId === answerer.id).id;
    const askerId = room.players.find((p) => p.socketId === asker.id).id;
    const flipped = next(asker, 'room:state', (s) => s.game.opponentRemaining === 11);
    await emit(answerer, 'game:flip', { key: first.board[0].key, down: true });
    await flipped;
    assert.equal((await emit(answerer, 'game:guess', { key: 'not-a-card' })).error, 'invalid_card');
    const over = next(asker, 'room:state', (s) => s.game.phase === 'over');
    await emit(answerer, 'game:guess', { key: room.game.secrets[askerId] });
    const end = await over;
    assert.equal(end.game.winner, 'opponent');
    assert.equal(end.game.opponentSecret, room.game.secrets[answererId]);

    const oldBoard = end.board.map((c) => c.key).join();
    const rematch = next(a, 'room:state', (s) => s.game.phase === 'ask');
    await emit(a, 'game:rematch');
    await emit(b, 'game:rematch');
    const fresh = await rematch;
    assert.equal(fresh.board.length, 12);
    assert.notEqual(fresh.board.map((c) => c.key).join(), oldBoard);
    assert.deepEqual(fresh.game.log, []);
  } finally {
    await ctx.stop();
  }
});
