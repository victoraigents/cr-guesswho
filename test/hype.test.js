import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  OPPONENT_MILESTONES, OWN_MILESTONES, newMilestones, reachMilestones, hypeMessage, createHype,
} from '../public/js/hype.js';

/** Plays a game as a list of { opponentRemaining, ownRemaining } states and collects the events. */
function play(states) {
  let reached = newMilestones();
  const events = [];
  for (const counts of states) {
    const result = reachMilestones(reached, counts);
    reached = result.reached;
    events.push(...result.events);
  }
  return { reached, events };
}

const opp = (n) => ({ opponentRemaining: n, ownRemaining: 24 });
const own = (n) => ({ opponentRemaining: 24, ownRemaining: n });

test('the opponent milestones are 10, 5, 3, 2 and 1, yours 5, 2 and 1', () => {
  assert.deepEqual([...OPPONENT_MILESTONES], [10, 5, 3, 2, 1]);
  assert.deepEqual([...OWN_MILESTONES], [5, 2, 1]);
});

test('nothing fires above the first milestone', () => {
  assert.deepEqual(play([opp(24), opp(15), opp(11)]).events, []);
});

test('each opponent milestone fires once, in order, as the count goes down', () => {
  const { events } = play([24, 10, 9, 5, 4, 3, 2, 1].map(opp));
  assert.deepEqual(events.map((e) => [e.side, e.count]), [
    ['opponent', 10], ['opponent', 5], ['opponent', 3], ['opponent', 2], ['opponent', 1],
  ]);
});

test('your own milestones fire at 5, 2 and 1', () => {
  const { events } = play([24, 6, 5, 3, 2, 1].map(own));
  assert.deepEqual(events.map((e) => [e.side, e.count]), [['own', 5], ['own', 2], ['own', 1]]);
});

test('flipping cards back and forth does not fire a milestone again', () => {
  const { events } = play([5, 6, 7, 5, 6, 5].map(opp));
  assert.deepEqual(events.map((e) => e.count), [5]);
});

test('a jump past several milestones fires only the loudest, and the skipped ones never fire', () => {
  const { events } = play([24, 4, 12, 3].map(opp));
  assert.deepEqual(events.map((e) => e.count), [5, 3]);
});

test('both sides can fire in the same update', () => {
  const { events } = play([{ opponentRemaining: 2, ownRemaining: 1 }]);
  assert.deepEqual(events.map((e) => [e.side, e.count]), [['opponent', 2], ['own', 1]]);
});

test('a count of 0 or a missing count fires nothing', () => {
  assert.deepEqual(play([{ opponentRemaining: 0, ownRemaining: undefined }]).events, []);
});

test('a new game (rematch) starts with no milestone reached, so they fire again', () => {
  const first = play([24, 1].map(opp));
  assert.equal(first.events.length, 1);
  assert.deepEqual(reachMilestones(first.reached, opp(1)).events, []);
  assert.deepEqual(reachMilestones(newMilestones(), opp(1)).events.map((e) => e.count), [1]);
});

test('reachMilestones does not change the record it is given', () => {
  const reached = newMilestones();
  reachMilestones(reached, opp(3));
  assert.deepEqual(reached, newMilestones());
});

test('messages get louder as the opponent gets closer', () => {
  const levels = [10, 5, 3, 2, 1].map((count) => hypeMessage({ kind: 'milestone', side: 'opponent', count }, 'Bob').level);
  assert.deepEqual(levels, [...levels].sort((a, b) => a - b));
  assert.equal(hypeMessage({ kind: 'milestone', side: 'opponent', count: 1 }, 'Bob').title, 'LAST CARD!!!');
  assert.equal(hypeMessage({ kind: 'milestone', side: 'opponent', count: 5 }, 'Bob').title, 'ONLY 5 LEFT!');
  assert.match(hypeMessage({ kind: 'milestone', side: 'own', count: 5 }).title, /CLOSE/);
});

test('wrong guesses, wins and losses have a message; unknown events have none', () => {
  assert.equal(hypeMessage({ kind: 'wrong-guess', by: 'you', card: 'Hog Rider' }).sub, "It's not Hog Rider");
  assert.match(hypeMessage({ kind: 'wrong-guess', by: 'opponent', card: 'Hog Rider' }, 'Bob').sub, /Bob guessed Hog Rider/);
  assert.equal(hypeMessage({ kind: 'win' }).tone, 'good');
  assert.equal(hypeMessage({ kind: 'loss' }).tone, 'alert');
  assert.equal(hypeMessage({ kind: 'other' }), null);
});

test('the preference is off by default, remembered, and playing while off does nothing', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const hype = createHype({ root: {}, storage });
  assert.equal(hype.enabled, false);
  hype.play({ kind: 'win' }); // would need a DOM if it played
  hype.setEnabled(true);
  assert.equal(createHype({ root: {}, storage }).enabled, true);
  hype.setEnabled(false);
  assert.equal(createHype({ root: {}, storage }).enabled, false);
});
