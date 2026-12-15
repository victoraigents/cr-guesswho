import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickBoard } from '../src/cards.js';
import { createGame, choose, ask, answer, guess, gameViewFor, cleanOptions } from '../src/game.js';
import { RoomManager } from '../src/rooms.js';
import { seededRng, startServer, emit, next } from './helpers.js';

function setup(options = { chooseSecret: true }) {
  const board = pickBoard(12, seededRng(5));
  const game = createGame({ board, playerIds: ['ana', 'bob'], rng: seededRng(9), options });
  return { board, game };
}

test('options are cleaned: only a real true turns an option on', () => {
  assert.equal(cleanOptions(undefined).chooseSecret, false);
  assert.equal(cleanOptions({ chooseSecret: 'yes' }).chooseSecret, false);
  assert.equal(cleanOptions({ chooseSecret: true }).chooseSecret, true);
  assert.equal('other' in cleanOptions({ chooseSecret: true, other: 1 }), false);
});

test('without the option, secrets are dealt and the game starts at once', () => {
  const { game } = setup({});
  assert.equal(game.phase, 'ask');
  assert.ok(game.secrets.ana && game.secrets.bob);
});

test('with the option, nothing happens until both players have chosen', () => {
  const { game } = setup();
  assert.equal(game.phase, 'choose');
  assert.equal(gameViewFor(game, 'ana').secret, null);
  for (const id of ['ana', 'bob']) {
    assert.throws(() => ask(game, id, 'Is it a spell?'), { code: 'choosing' });
    assert.throws(() => answer(game, id, true), { code: 'choosing' });
    assert.throws(() => guess(game, id, game.keys[0]), { code: 'choosing' });
  }
  assert.throws(() => choose(game, 'ana', 'not-a-card'), { code: 'invalid_card' });
  assert.throws(() => choose(game, 'mallory', game.keys[0]), { code: 'not_a_player' });

  choose(game, 'ana', game.keys[3]);
  assert.throws(() => choose(game, 'ana', game.keys[4]), { code: 'already_chosen' });
  assert.equal(game.phase, 'choose');
  assert.equal(gameViewFor(game, 'bob').opponentReady, true);
  assert.equal(gameViewFor(game, 'ana').opponentReady, false);

  // Both may pick the same card, as with two physical decks.
  choose(game, 'bob', game.keys[3]);
  assert.equal(game.phase, 'ask');
  assert.deepEqual(game.secrets, { ana: game.keys[3], bob: game.keys[3] });
  assert.throws(() => choose(game, 'bob', game.keys[1]), { code: 'not_choosing' });
});

test('a chosen card stays hidden from the opponent until the end', () => {
  const { game } = setup();
  choose(game, 'ana', game.keys[7]);
  const bobView = JSON.stringify(gameViewFor(game, 'bob'));
  assert.ok(!bobView.includes(game.keys[7]));
  choose(game, 'bob', game.keys[2]);
  const first = game.turn;
  const other = first === 'ana' ? 'bob' : 'ana';
  guess(game, first, game.secrets[other]);
  assert.equal(game.winner, first);
  assert.equal(gameViewFor(game, other).opponentSecret, game.secrets[first]);
});

test('rooms keep their options and every rematch starts with a choice again', () => {
  const rooms = new RoomManager({ rng: seededRng(2) });
  const { room } = rooms.create({ name: 'A', options: { chooseSecret: true } });
  rooms.join({ code: room.code, name: 'B' });
  assert.equal(room.game.phase, 'choose');
  rooms.deal(room);
  assert.equal(room.game.phase, 'choose');
  assert.equal(rooms.viewFor(room, room.players[0].id).options.chooseSecret, true);
});

test('choosing over sockets, then playing', async () => {
  const ctx = await startServer();
  try {
    const [a, b] = [ctx.client(), ctx.client()];
    const { code } = await emit(a, 'room:create', { name: 'Ana', boardSize: 12, options: { chooseSecret: true } });
    const dealt = next(a, 'room:state', (s) => s.game);
    await emit(b, 'room:join', { code, name: 'Bob' });
    const first = await dealt;
    assert.equal(first.game.phase, 'choose');
    assert.equal(first.options.chooseSecret, true);
    assert.equal((await emit(a, 'game:ask', { text: 'Hi?' })).error, 'choosing');

    const bobSees = next(b, 'room:state', (s) => s.game.opponentReady);
    assert.equal((await emit(a, 'game:choose', { key: first.board[0].key })).ok, true);
    assert.equal((await bobSees).game.secret, null);

    const started = next(a, 'room:state', (s) => s.game.phase === 'ask');
    await emit(b, 'game:choose', { key: first.board[1].key });
    const state = await started;
    assert.equal(state.game.secret, first.board[0].key);
  } finally {
    await ctx.stop();
  }
});
