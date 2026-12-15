import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickBoard } from '../src/cards.js';
import { createGame, choose, flip, gameViewFor, cleanOptions } from '../src/game.js';
import { seededRng, startServer, emit, next } from './helpers.js';

function setup(options) {
  const board = pickBoard(12, seededRng(8));
  return createGame({ board, playerIds: ['ana', 'bob'], rng: seededRng(80), options });
}

test('warnRuledOut is an option like the others', () => {
  assert.equal(cleanOptions({ warnRuledOut: true }).warnRuledOut, true);
  assert.equal(cleanOptions({ warnRuledOut: 'true' }).warnRuledOut, false);
});

test('only the card owner is warned, and the warning clears when the card comes back', () => {
  const game = setup({ warnRuledOut: true });
  const bobCard = game.secrets.bob;
  assert.equal(gameViewFor(game, 'bob').yourCardRuledOut, false);

  flip(game, 'ana', game.keys.find((k) => k !== bobCard), true);
  assert.equal(gameViewFor(game, 'bob').yourCardRuledOut, false);

  flip(game, 'ana', bobCard, true);
  assert.equal(gameViewFor(game, 'bob').yourCardRuledOut, true);
  // Ana is not told that she ruled out the right card.
  assert.equal(gameViewFor(game, 'ana').yourCardRuledOut, game.flipped.bob.has(game.secrets.ana));
  assert.equal(gameViewFor(game, 'ana').yourCardRuledOut, false);

  // Bob flipping his own secret on his own board does not warn him.
  flip(game, 'bob', bobCard, true);
  flip(game, 'ana', bobCard, false);
  assert.equal(gameViewFor(game, 'bob').yourCardRuledOut, false);
});

test('without the option nothing is sent', () => {
  const game = setup({});
  flip(game, 'ana', game.secrets.bob, true);
  assert.equal(gameViewFor(game, 'bob').yourCardRuledOut, null);
});

test('with chosen cards the warning starts once the card is chosen', () => {
  const game = setup({ warnRuledOut: true, chooseSecret: true, faceToFace: true });
  flip(game, 'ana', game.keys[5], true);
  assert.equal(gameViewFor(game, 'bob').yourCardRuledOut, null);
  choose(game, 'bob', game.keys[5]);
  assert.equal(gameViewFor(game, 'bob').yourCardRuledOut, true);
});

test('the warning reaches the owner over sockets', async () => {
  const ctx = await startServer();
  try {
    const [a, b] = [ctx.client(), ctx.client()];
    const host = await emit(a, 'room:create', { name: 'Ana', boardSize: 12, options: { warnRuledOut: true } });
    await emit(b, 'room:join', { code: host.code, name: 'Bob' });
    const room = ctx.server.rooms.get(host.code);
    const bobId = room.players.find((p) => p.id !== host.playerId).id;
    const warned = next(b, 'room:state', (s) => s.game?.yourCardRuledOut === true);
    const aState = next(a, 'room:state', (s) => s.game?.opponentRemaining === 12);
    await emit(a, 'game:flip', { key: room.game.secrets[bobId], down: true });
    await warned;
    assert.equal((await aState).game.yourCardRuledOut, false);
  } finally {
    await ctx.stop();
  }
});
