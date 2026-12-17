import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, parseLevel, boardLines, completedLines, createHype } from '../public/js/hype.js';

test('the animation level is off, light or on; the old "on" setting stays full hype', () => {
  assert.deepEqual([...LEVELS], ['off', 'light', 'on']);
  assert.equal(parseLevel('on'), 'on');
  assert.equal(parseLevel('light'), 'light');
  assert.equal(parseLevel('off'), 'off');
  assert.equal(parseLevel(null), 'off');
  assert.equal(parseLevel('loud'), 'off');
});

test('board lines are the rows and columns of the layout, with at least 2 cards', () => {
  // 7 cards in 3 columns:  0 1 2 / 3 4 5 / 6
  assert.deepEqual(boardLines(7, 3), [
    { kind: 'row', cards: [0, 1, 2] }, { kind: 'row', cards: [3, 4, 5] },
    { kind: 'col', cards: [0, 3, 6] }, { kind: 'col', cards: [1, 4] }, { kind: 'col', cards: [2, 5] },
  ]);
  assert.deepEqual(boardLines(4, 4), [{ kind: 'row', cards: [0, 1, 2, 3] }]);
  assert.deepEqual(boardLines(0, 3), []);
  assert.deepEqual(boardLines(6, 0), []);
});

test('ruling out a card completes the lines through it whose cards are all ruled out', () => {
  const down = new Set([0, 1, 3]);
  const isDown = (i) => down.has(i);
  // 6 cards in 3 columns: 0 1 2 / 3 4 5. Ruling out 2 completes row 0 only.
  down.add(2);
  assert.deepEqual(completedLines(6, 3, 2, isDown), [{ kind: 'row', cards: [0, 1, 2] }]);
  // Ruling out 4 completes nothing yet; then 5 completes row 1 and column 2.
  down.add(4);
  assert.deepEqual(completedLines(6, 3, 4, isDown).map((l) => l.kind), ['col']);
  down.add(5);
  assert.deepEqual(completedLines(6, 3, 5, isDown), [{ kind: 'row', cards: [3, 4, 5] }, { kind: 'col', cards: [2, 5] }]);
  // A line that does not go through the card is not reported again.
  assert.equal(completedLines(6, 3, 5, isDown).some((l) => l.cards.join() === '0,1,2'), false);
});

test('the light level only plays small effects: a puff, the line ray and small banners', () => {
  const store = new Map([['cs:hype', 'light']]);
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const calls = [];
  const fx = new Proxy({}, { get: (_t, name) => (...args) => calls.push([name, args]) });
  const hype = createHype({ root: {}, storage, sound: null, fx });
  assert.equal(hype.level, 'light');
  assert.equal(hype.enabled, true);
  const el = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }) };
  hype.react('flip', { el, down: true });
  hype.react('flip', { el, down: false });
  hype.react('answer', { yes: true });
  hype.react('your-turn');
  hype.react('line', { els: [] });
  hype.play({ kind: 'milestone', side: 'opponent', count: 1 }, 'Bob');
  hype.play({ kind: 'win' }, 'Bob');
  hype.startGame(() => ({ opponentRemaining: 1, ownRemaining: 1, boardSize: 24 }));
  const names = calls.map(([name]) => name);
  assert.deepEqual(names, ['puff', 'ray', 'banner', 'banner', 'fireworks']);
  assert.deepEqual(calls[2][1][2], { small: true });
  hype.stop();
  hype.setLevel('off');
  assert.equal(store.get('cs:hype'), 'off');
  assert.equal(hype.enabled, false);
  hype.setEnabled(true);
  assert.equal(hype.level, 'on');
});
