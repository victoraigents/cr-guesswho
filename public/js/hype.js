// Hype mode: optional, very loud full-screen animations at key moments.
// It is a display preference of each player, kept in localStorage; it never
// changes the rules. The milestone logic is pure, so it is unit-tested.

/** The opponent's remaining cards that trigger an animation, loudest last. */
export const OPPONENT_MILESTONES = Object.freeze([10, 5, 3, 2, 1]);
/** Your own remaining cards that trigger an animation. */
export const OWN_MILESTONES = Object.freeze([5, 2, 1]);

const PREF_KEY = 'cs:hype';
const SIDES = [['opponent', OPPONENT_MILESTONES], ['own', OWN_MILESTONES]];

/** Milestones already reached in this game: none at the start of a game. */
export function newMilestones() {
  return { opponent: [], own: [] };
}

/**
 * Compares the remaining counts with the milestones already reached.
 * Returns the updated record and the milestones to celebrate: at most one per
 * side, the loudest, when one update skips several (10 → 4 reaches 10 and 5).
 * A milestone is reached once per game, so flipping cards back and forth does
 * not repeat it. A count of 0 (every card ruled out) celebrates nothing.
 */
export function reachMilestones(reached, { opponentRemaining, ownRemaining }) {
  const remaining = { opponent: opponentRemaining, own: ownRemaining };
  const next = { opponent: [...reached.opponent], own: [...reached.own] };
  const events = [];
  for (const [side, thresholds] of SIDES) {
    const count = remaining[side];
    if (!Number.isInteger(count) || count < 1) continue;
    const fresh = thresholds.filter((t) => count <= t && !next[side].includes(t));
    if (!fresh.length) continue;
    next[side].push(...fresh);
    events.push({ kind: 'milestone', side, count: Math.min(...fresh) });
  }
  return { reached: next, events };
}

/**
 * What a hype event shows. `level` (1 to 5) sets how loud it is: the size of
 * the shake and the number of particles.
 */
export function hypeMessage(event, oppName = 'Opponent') {
  switch (event.kind) {
    case 'milestone': {
      const n = event.count;
      if (event.side === 'own') {
        if (n === 1) return { title: 'ONE LEFT!!!', sub: 'Only one card left on your board. Guess it!', level: 5, tone: 'good', emoji: ['🎯', '🔥', '⚡'] };
        if (n === 2) return { title: "YOU'RE CLOSE!!", sub: 'Only 2 cards left on your board', level: 4, tone: 'good', emoji: ['🔥', '⚡', '👀'] };
        return { title: "YOU'RE CLOSE!", sub: `Only ${n} cards left on your board`, level: 3, tone: 'good', emoji: ['🔥', '👀'] };
      }
      if (n === 1) return { title: 'LAST CARD!!!', sub: `${oppName} has one card left. Find theirs, fast!`, level: 5, tone: 'alert', emoji: ['🚨', '😱', '💥'] };
      if (n === 2) return { title: '2 LEFT!!', sub: `${oppName} is down to 2 cards`, level: 4, tone: 'alert', emoji: ['🚨', '😰', '💥'] };
      if (n === 3) return { title: '3 LEFT!!', sub: `${oppName} is down to 3 cards`, level: 3, tone: 'alert', emoji: ['😰', '💥'] };
      if (n === 5) return { title: 'ONLY 5 LEFT!', sub: `${oppName} is down to 5 cards`, level: 2, tone: 'alert', emoji: ['😬', '⚡'] };
      return { title: `ONLY ${n} LEFT!`, sub: `${oppName} is down to ${n} cards`, level: 1, tone: 'alert', emoji: ['👀'] };
    }
    case 'wrong-guess':
      return event.by === 'you'
        ? { title: 'WRONG!', sub: `It's not ${event.card}`, level: 3, tone: 'alert', emoji: ['❌', '💥', '😵'] }
        : { title: 'MISSED!', sub: `${oppName} guessed ${event.card}. Wrong!`, level: 3, tone: 'good', emoji: ['😂', '🙌', '❌'] };
    case 'win':
      return { title: 'VICTORY!!!', sub: 'You found the card!', level: 5, tone: 'good', emoji: ['🏆', '🎉', '👑', '✨'] };
    case 'loss':
      return { title: 'DEFEAT', sub: `${oppName} found your card`, level: 4, tone: 'alert', emoji: ['💀', '😭', '💔'] };
    default:
      return null;
  }
}

const COLORS = ['#fca311', '#e5484d', '#2ec27e', '#4dabf7', '#f06595', '#ffe066'];

/**
 * The hype player. `root` is the element that shakes. Events played while
 * one is showing wait in a short queue. Turning the mode off stops at once.
 */
export function createHype({ root = document.body, storage = window.localStorage, random = Math.random } = {}) {
  let enabled = false;
  try { enabled = storage.getItem(PREF_KEY) === 'on'; } catch { /* storage blocked */ }
  let current = null; // { el, timer }
  const queue = [];

  function clear() {
    if (!current) return;
    clearTimeout(current.timer);
    current.el.remove();
    root.classList.remove('hype-shake');
    current = null;
  }

  function stop() {
    queue.length = 0;
    clear();
  }

  function particles(message) {
    const count = Math.min(60, 14 + message.level * 9);
    const out = [];
    for (let i = 0; i < count; i += 1) {
      const angle = random() * Math.PI * 2;
      const distance = 35 + random() * 45; // in vmax
      const emoji = i % 3 === 0;
      const el = document.createElement('span');
      el.className = emoji ? 'hype-bit emoji' : 'hype-bit';
      if (emoji) el.textContent = message.emoji[i % message.emoji.length];
      else el.style.background = COLORS[i % COLORS.length];
      el.style.setProperty('--dx', `${Math.cos(angle) * distance}vmax`);
      el.style.setProperty('--dy', `${Math.sin(angle) * distance}vmax`);
      el.style.setProperty('--rot', `${Math.round(random() * 720 - 360)}deg`);
      el.style.setProperty('--delay', `${Math.round(random() * 180)}ms`);
      out.push(el);
    }
    return out;
  }

  function show(message) {
    clear();
    const el = document.createElement('div');
    el.className = `hype hype-${message.tone} hype-level-${message.level}`;
    el.setAttribute('role', 'alert');
    const box = document.createElement('div');
    box.className = 'hype-text';
    const title = document.createElement('strong');
    title.textContent = message.title;
    const sub = document.createElement('span');
    sub.textContent = message.sub;
    box.append(title, sub);
    el.append(...particles(message), box);
    // Tap anywhere to dismiss; the tap does not reach the game below.
    el.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      clear();
      showNext();
    });
    document.body.append(el);
    root.style.setProperty('--hype-shake', `${2 + message.level * 2}px`);
    root.classList.remove('hype-shake');
    void root.offsetWidth; // restart the shake animation
    root.classList.add('hype-shake');
    const duration = 1500 + message.level * 200; // 1.7 s to 2.5 s
    current = { el, timer: setTimeout(() => { clear(); showNext(); }, duration) };
  }

  function showNext() {
    const message = queue.shift();
    if (message) show(message);
  }

  return {
    get enabled() { return enabled; },
    setEnabled(on) {
      enabled = on === true;
      try { storage.setItem(PREF_KEY, enabled ? 'on' : 'off'); } catch { /* storage blocked */ }
      if (!enabled) stop();
    },
    /** Plays an event if hype mode is on. */
    play(event, oppName) {
      if (!enabled) return;
      const message = hypeMessage(event, oppName);
      if (!message) return;
      if (!current) show(message);
      else if (queue.length < 3) queue.push(message);
    },
    stop,
  };
}
