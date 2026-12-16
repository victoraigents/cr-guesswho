import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickBoard } from '../src/cards.js';
import { createGame, choose, ask, answer, guess, flip, requestRematch, gameViewFor, cleanOptions } from '../src/game.js';
import { RoomManager } from '../src/rooms.js';
import { seededRng, startServer, emit, next } from './helpers.js';

function setup(options = { faceToFace: true }, seed = 4) {
  const board = pickBoard(12, seededRng(seed));
  return createGame({ board, playerIds: ['ana', 'bob'], rng: seededRng(seed + 50), options });
}

test('faceToFace is an option like the others', () => {
  assert.equal(cleanOptions({ faceToFace: true }).faceToFace, true);
  assert.equal(cleanOptions({ faceToFace: 1 }).faceToFace, false);
  assert.equal(cleanOptions({}).faceToFace, false);
});

test('face to face: play phase, no questions or answers', () => {
  const game = setup();
  assert.equal(game.phase, 'play');
  for (const id of ['ana', 'bob']) {
    assert.throws(() => ask(game, id, 'Is it a spell?'), { code: 'face_to_face' });
    assert.throws(() => answer(game, id, true), { code: 'face_to_face' });
  }
  flip(game, 'ana', game.keys[0], true);
  assert.equal(gameViewFor(game, 'bob').opponentRemaining, 11);
});

test('face to face: either player can guess at any time', () => {
  for (const guesser of ['ana', 'bob']) {
    const right = setup();
    const other = guesser === 'ana' ? 'bob' : 'ana';
    guess(right, guesser, right.secrets[other]);
    assert.deepEqual([right.phase, right.winner], ['over', guesser]);

    const wrong = setup();
    const card = wrong.keys.find((k) => k !== wrong.secrets[other]);
    guess(wrong, guesser, card);
    assert.deepEqual([wrong.phase, wrong.winner], ['play', null]);
    assert.deepEqual(gameViewFor(wrong, guesser).wrongGuesses, [card]);
    assert.equal(gameViewFor(wrong, other).opponentRemaining, 11);
    assert.throws(() => guess(wrong, guesser, card), { code: 'already_guessed' });
    guess(wrong, other, wrong.secrets[guesser]);
    assert.deepEqual([wrong.phase, wrong.winner], ['over', other]);
  }
});

test('face to face with chosen cards: choose first, then play', () => {
  const game = setup({ faceToFace: true, chooseSecret: true });
  assert.equal(game.phase, 'choose');
  assert.throws(() => guess(game, 'ana', game.keys[0]), { code: 'choosing' });
  choose(game, 'ana', game.keys[1]);
  choose(game, 'bob', game.keys[2]);
  assert.equal(game.phase, 'play');
  guess(game, 'bob', game.keys[1]);
  assert.equal(game.winner, 'bob');
  assert.equal(requestRematch(game, 'ana'), false);
});

test('the normal mode still enforces turns', () => {
  const game = setup({});
  assert.equal(game.phase, 'ask');
  const waiting = game.turn === 'ana' ? 'bob' : 'ana';
  assert.throws(() => guess(game, waiting, game.keys[0]), { code: 'not_your_turn' });
});

test('a rematch keeps face-to-face mode', () => {
  const rooms = new RoomManager({ rng: seededRng(3) });
  const { room } = rooms.create({ name: 'A', options: { faceToFace: true } });
  rooms.join({ code: room.code, name: 'B' });
  assert.equal(room.game.phase, 'play');
  const [a, b] = room.players.map((p) => p.id);
  guess(room.game, a, room.game.secrets[b]);
  requestRematch(room.game, a);
  if (requestRematch(room.game, b)) rooms.deal(room);
  assert.equal(room.game.phase, 'play');
});

test('face to face over sockets: the player without the turn can guess', async () => {
  const ctx = await startServer();
  try {
    const [a, b] = [ctx.client(), ctx.client()];
    const host = await emit(a, 'room:create', { name: 'Ana', boardSize: 12, options: { faceToFace: true } });
    const dealt = next(b, 'room:state', (s) => s.game);
    await emit(b, 'room:join', { code: host.code, name: 'Bob' });
    const state = await dealt;
    assert.equal(state.game.phase, 'play');
    assert.equal((await emit(b, 'game:ask', { text: 'Spell?' })).error, 'face_to_face');
    const room = ctx.server.rooms.get(host.code);
    const over = next(a, 'room:state', (s) => s.game.phase === 'over');
    assert.equal((await emit(b, 'game:guess', { key: room.game.secrets[host.playerId] })).ok, true);
    assert.equal((await over).game.winner, 'opponent');
  } finally {
    await ctx.stop();
  }
});
