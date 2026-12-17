import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickBoard } from '../src/cards.js';
import {
  createGame, ask, answer, guess, flip, requestRematch, gameViewFor, opponentOf, MAX_QUESTION_LENGTH,
} from '../src/game.js';
import { seededRng } from './helpers.js';

function setup(seed = 3) {
  const board = pickBoard(12, seededRng(seed));
  const game = createGame({ board, playerIds: ['ana', 'bob'], rng: seededRng(seed + 100) });
  const first = game.turn;
  const second = opponentOf(game, first);
  return { board, game, first, second };
}

test('each player gets a different secret card from the board', () => {
  for (let seed = 0; seed < 50; seed += 1) {
    const { game, board } = setup(seed);
    const keys = board.map((c) => c.key);
    assert.ok(keys.includes(game.secrets.ana));
    assert.ok(keys.includes(game.secrets.bob));
    assert.notEqual(game.secrets.ana, game.secrets.bob);
  }
});

test('the first player is random', () => {
  const firsts = new Set();
  for (let seed = 0; seed < 20; seed += 1) firsts.add(setup(seed).first);
  assert.deepEqual([...firsts].sort(), ['ana', 'bob']);
});

test('turn order: ask, the opponent answers, then it is the answerer\'s turn', () => {
  const { game, first, second } = setup();
  assert.throws(() => ask(game, second, 'Is it a spell?'), { code: 'not_your_turn' });
  assert.throws(() => answer(game, second, true), { code: 'no_question' });
  ask(game, first, '  Is it   a spell? ');
  assert.equal(game.phase, 'answer');
  assert.equal(game.question.text, 'Is it a spell?');
  assert.throws(() => ask(game, first, 'Again?'), { code: 'waiting_answer' });
  assert.throws(() => answer(game, first, true), { code: 'not_your_turn' });
  assert.throws(() => answer(game, second, 'yes'), { code: 'invalid_answer' });
  assert.throws(() => guess(game, first, game.keys[0]), { code: 'not_your_turn' });
  answer(game, second, false);
  assert.equal(game.turn, second);
  assert.equal(game.phase, 'ask');
  assert.deepEqual(game.log.map((e) => e.kind), ['question', 'answer']);
});

test('questions are validated', () => {
  const { game, first } = setup();
  assert.throws(() => ask(game, first, '   '), { code: 'invalid_question' });
  assert.throws(() => ask(game, first, 42), { code: 'invalid_question' });
  assert.throws(() => ask(game, first, 'x'.repeat(MAX_QUESTION_LENGTH + 1)), { code: 'invalid_question' });
  assert.throws(() => ask(game, 'mallory', 'Hi?'), { code: 'not_a_player' });
});

test('a right guess wins', () => {
  const { game, first, second } = setup();
  guess(game, first, game.secrets[second]);
  assert.equal(game.phase, 'over');
  assert.equal(game.winner, first);
  assert.throws(() => ask(game, second, 'Hi?'), { code: 'game_over' });
});

test('a wrong guess crosses the card, uses the turn and keeps the game going', () => {
  const { game, first, second } = setup();
  const wrong = game.keys.find((k) => k !== game.secrets[second]);
  guess(game, first, wrong);
  assert.equal(game.phase, 'ask');
  assert.equal(game.turn, second);
  assert.equal(game.winner, null);

  const mine = gameViewFor(game, first);
  assert.deepEqual(mine.wrongGuesses, [wrong]);
  assert.ok(mine.flipped.includes(wrong));
  const theirs = gameViewFor(game, second);
  assert.deepEqual(theirs.wrongGuesses, []);
  assert.equal(theirs.opponentRemaining, 11);
  assert.deepEqual(theirs.log.at(-1), { kind: 'guess', by: 'opponent', key: wrong, correct: false });

  assert.throws(() => flip(game, first, wrong, false), { code: 'already_guessed' });
  assert.ok(game.flipped[first].has(wrong));

  ask(game, second, 'Is it a spell?');
  answer(game, first, true);
  assert.throws(() => guess(game, first, wrong), { code: 'already_guessed' });
  assert.equal(game.turn, first);
  guess(game, first, game.secrets[second]);
  assert.deepEqual([game.phase, game.winner], ['over', first]);
});

test('a card ruled out by hand can still be guessed', () => {
  const { game, first, second } = setup();
  flip(game, first, game.secrets[second], true);
  guess(game, first, game.secrets[second]);
  assert.equal(game.winner, first);
});

test('guesses must name a board card', () => {
  const { game, first } = setup();
  assert.throws(() => guess(game, first, 'not-a-card'), { code: 'invalid_card' });
  assert.equal(game.phase, 'ask');
});

test('flips are per player and the opponent only sees a count', () => {
  const { game, first, second } = setup();
  flip(game, first, game.keys[0], true);
  flip(game, first, game.keys[1], true);
  flip(game, first, game.keys[1], false);
  assert.deepEqual(gameViewFor(game, first).flipped, [game.keys[0]]);
  assert.deepEqual(gameViewFor(game, second).flipped, []);
  assert.equal(gameViewFor(game, second).opponentRemaining, 11);
  assert.throws(() => flip(game, first, 'nope', true), { code: 'invalid_card' });
});

test('the opponent secret stays hidden until the game is over', () => {
  const { game, first, second } = setup();
  const view = gameViewFor(game, first);
  assert.equal(view.secret, game.secrets[first]);
  assert.equal(view.opponentSecret, null);
  assert.equal(JSON.stringify(view).match(new RegExp(`"${game.secrets[second]}"`, 'g')), null);
  guess(game, first, game.secrets[second]);
  assert.equal(gameViewFor(game, first).opponentSecret, game.secrets[second]);
  assert.equal(gameViewFor(game, second).winner, 'opponent');
  assert.equal(gameViewFor(game, first).winner, 'you');
});

test('a rematch needs the game to be over and both players', () => {
  const { game, first, second } = setup();
  assert.throws(() => requestRematch(game, first), { code: 'game_not_over' });
  guess(game, first, game.secrets[second]);
  assert.equal(requestRematch(game, first), false);
  assert.deepEqual(gameViewFor(game, second).rematch, { you: false, opponent: true });
  assert.equal(requestRematch(game, second), true);
});
