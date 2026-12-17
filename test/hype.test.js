import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  shakesScreen, OPPONENT_MILESTONES, OWN_MILESTONES, newMilestones, reachMilestones, hypeMessage, createHype,
  BATTLE_CALLOUTS, dueCallout, tension, beatTempo, ambientDelay, SPELL_SHOUTS, EMOTES, AMBIENT_EMOJI, pick, messageSound,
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

test('arena callouts come in order on the clock, once each, and a late check shows only the latest', () => {
  assert.equal(BATTLE_CALLOUTS[0].title, 'BATTLE!');
  assert.deepEqual(BATTLE_CALLOUTS.map((c) => c.at), [...BATTLE_CALLOUTS.map((c) => c.at)].sort((a, b) => a - b));
  assert.equal(dueCallout(0, []), 0);
  assert.equal(dueCallout(30, [0]), -1);
  assert.equal(dueCallout(61, [0]), 1);
  assert.equal(dueCallout(61, [0, 1]), -1);
  assert.equal(dueCallout(130, [0]), 2);
  assert.equal(dueCallout(10_000, [0, 1, 2, 3, 4]), -1);
});

test('tension grows from 0 at the deal to 1 when someone is down to one card', () => {
  assert.equal(tension({ opponentRemaining: 24, ownRemaining: 24, boardSize: 24 }), 0);
  assert.equal(tension({ opponentRemaining: 1, ownRemaining: 24, boardSize: 24 }), 1);
  assert.equal(tension({ opponentRemaining: 20, ownRemaining: 1, boardSize: 24 }), 1);
  const mid = tension({ opponentRemaining: 12, ownRemaining: 18, boardSize: 24 });
  assert.ok(mid > 0.4 && mid < 0.6);
  assert.equal(tension({ opponentRemaining: 0, ownRemaining: undefined, boardSize: 24 }), 0);
  assert.equal(tension({}), 0);
});

test('the beat speeds up and the ambient effects come faster as the game gets tense', () => {
  assert.equal(beatTempo(0), 110);
  assert.equal(beatTempo(1), 180);
  assert.equal(beatTempo(5), 180);
  const half = () => 0.5;
  assert.ok(ambientDelay(1, half) < ambientDelay(0, half));
  // Something happens at least about once a second, even at the calmest.
  assert.ok(ambientDelay(0, () => 0.999) <= 1000);
});

test('spell shouts, emotes and ambient emoji are non-empty and pick stays in range', () => {
  for (const list of [SPELL_SHOUTS, EMOTES, AMBIENT_EMOJI]) {
    assert.ok(list.length > 3);
    assert.equal(pick(list, () => 0), list[0]);
    assert.equal(pick(list, () => 0.9999), list.at(-1));
  }
});

test('each big event has a sound', () => {
  assert.equal(messageSound({ kind: 'win' }), 'fanfare');
  assert.equal(messageSound({ kind: 'loss' }), 'sad');
  assert.equal(messageSound({ kind: 'wrong-guess', by: 'you' }), 'no');
  assert.equal(messageSound({ kind: 'milestone', side: 'opponent', count: 1 }), 'alarm');
  assert.equal(messageSound({ kind: 'other' }), null);
});

test('reactions do nothing while hype is off, and the sound preference goes through', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const played = [];
  let soundOn = true;
  const sound = {
    get enabled() { return soundOn; },
    setEnabled(on) { soundOn = on; },
    play: (name) => played.push(name),
    startBeat() {}, setTempo() {}, stopBeat() {},
  };
  const calls = [];
  const fx = new Proxy({}, { get: (_t, name) => (...args) => calls.push(name) });
  const hype = createHype({ root: {}, storage, sound, fx });
  hype.react('answer', { yes: true });
  hype.react('flip', { down: true });
  assert.deepEqual(calls, []);
  assert.deepEqual(played, []);
  let changes = 0;
  const off = hype.subscribe(() => { changes += 1; });
  hype.setSoundEnabled(false);
  assert.equal(hype.soundEnabled, false);
  assert.equal(changes, 1);
  off();
  hype.setSoundEnabled(true);
  assert.equal(changes, 1);
  hype.startGame(() => null);
  hype.stop();
});

test('only the very biggest moments shake the screen', () => {
  const shakes = (event) => shakesScreen(event);
  assert.equal(shakes({ kind: 'win' }), true);
  assert.equal(shakes({ kind: 'milestone', side: 'opponent', count: 1 }), true);
  assert.equal(shakes({ kind: 'milestone', side: 'own', count: 1 }), true);
  for (const count of [10, 5, 3, 2]) assert.equal(shakes({ kind: 'milestone', side: 'opponent', count }), false, `opponent ${count}`);
  for (const count of [5, 2]) assert.equal(shakes({ kind: 'milestone', side: 'own', count }), false, `own ${count}`);
  assert.equal(shakes({ kind: 'loss' }), false);
  assert.equal(shakes({ kind: 'wrong-guess', by: 'you', card: 'Knight' }), false);
  assert.equal(shakes({ kind: 'wrong-guess', by: 'opponent', card: 'Knight' }), false);
  assert.equal(shakes(undefined), false);
});

test('messages carry the shake rule', () => {
  assert.equal(hypeMessage({ kind: 'win' }).shake, true);
  assert.equal(hypeMessage({ kind: 'milestone', side: 'opponent', count: 1 }, 'Bob').shake, true);
  assert.equal(hypeMessage({ kind: 'milestone', side: 'opponent', count: 5 }, 'Bob').shake, false);
  assert.equal(hypeMessage({ kind: 'loss' }, 'Bob').shake, false);
});
