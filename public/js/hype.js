// Hype mode: optional, very loud animations and sound, all game long.
// It is a display preference of each player, kept in localStorage; it never
// changes the rules. The milestone and pacing logic is pure, so it is
// unit-tested; the effects live in hype-fx.js and the sound in hype-sound.js.
import { createFx, centerOf } from './hype-fx.js';
import { createSound } from './hype-sound.js';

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
 * Whether a full-screen event shakes the whole screen. Only the very biggest
 * moments do: someone is down to their last card, or you win. Nothing else
 * shakes the screen (flips, answers and callouts animate without it).
 */
export function shakesScreen(event) {
  if (event?.kind === 'win') return true;
  return event?.kind === 'milestone' && event.count === 1;
}

/**
 * What a hype event shows. `level` (1 to 5) sets how loud it is: the number
 * of particles and explosions. `shake` says whether the screen shakes.
 */
export function hypeMessage(event, oppName = 'Opponent') {
  const message = messageFor(event, oppName);
  return message && { ...message, shake: shakesScreen(event) };
}

function messageFor(event, oppName) {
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
 * Arena callouts on a clock, in seconds since the board was dealt. They mark
 * the game getting longer, like the elixir phases of a battle.
 */
export const BATTLE_CALLOUTS = Object.freeze([
  { at: 0, title: 'BATTLE!', sound: 'airhorn' },
  { at: 60, title: '2x ELIXIR!', sound: 'elixir' },
  { at: 120, title: 'OVERTIME!', sound: 'airhorn' },
  { at: 180, title: '3x ELIXIR!', sound: 'elixir' },
  { at: 240, title: 'SUDDEN DEATH!', sound: 'airhorn' },
]);

/** Indexes of the callouts that are due and not shown yet, at most the latest one. */
export function dueCallout(elapsedSeconds, shown) {
  let due = -1;
  BATTLE_CALLOUTS.forEach((callout, i) => {
    if (elapsedSeconds >= callout.at && !shown.includes(i)) due = i;
  });
  return due;
}

/** Shouted when you rule a card out. */
export const SPELL_SHOUTS = Object.freeze([
  'FIREBALL!', 'ZAP!', 'THE LOG!', 'ARROWS!', 'ROCKET!', 'LIGHTNING!', 'POISON!',
  'EARTHQUAKE!', 'TORNADO!', 'SNOWBALL!', 'BOOM!', 'KABOOM!', 'POW!', 'CRUSHED!', 'GONE!',
]);

/** Emote bubbles that pop up around the arena. */
export const EMOTES = Object.freeze([
  '😂 HEHEHE', '😡 GRRR!', '👍 Thanks!', '👑 Good game!', '😱 Oops!', '🤔 Hmm…', '😭 NOOO',
  '🐗 HOG RIDERRR!', '🗡 PEKKA!', '💜 Need elixir!', '👏 Well played!', '😤 Not even close',
]);

/** Floating things for the ambient layer. */
export const AMBIENT_EMOJI = Object.freeze(['👑', '💥', '🔥', '⚡', '💜', '🏆', '⚔️', '🛡️', '💣', '✨', '🐗', '🏰']);

/** A random item of a list. */
export function pick(list, random = Math.random) {
  return list[Math.floor(random() * list.length) % list.length];
}

/**
 * How tense the game is, from 0 (just dealt) to 1 (someone is down to one
 * card). It drives the beat tempo and how often the ambient effects fire.
 */
export function tension({ opponentRemaining, ownRemaining, boardSize }) {
  const counts = [opponentRemaining, ownRemaining].filter((n) => Number.isInteger(n) && n > 0);
  if (!counts.length || !(boardSize > 1)) return 0;
  const closest = Math.min(...counts);
  return Math.min(1, Math.max(0, (boardSize - closest) / (boardSize - 1)));
}

/** Beats per minute of the background beat: faster as the game gets tense. */
export function beatTempo(level) {
  return Math.round(110 + 70 * Math.min(1, Math.max(0, level)));
}

/** Milliseconds until the next ambient effect: one every ~700 ms, ~250 ms at the end. */
export function ambientDelay(level, random = Math.random) {
  const base = 700 - 450 * Math.min(1, Math.max(0, level));
  return Math.round(base * (0.6 + random() * 0.8));
}

/** The sound that goes with a big full-screen event. */
export function messageSound(event) {
  switch (event.kind) {
    case 'milestone': return event.side === 'own' ? 'airhorn' : 'alarm';
    case 'wrong-guess': return event.by === 'you' ? 'no' : 'airhorn';
    case 'win': return 'fanfare';
    case 'loss': return 'sad';
    default: return null;
  }
}

/**
 * The hype player. `root` is the element that shakes. Big events show a
 * full-screen animation; events played while one is showing wait in a short
 * queue. Small reactions and the ambient effects never block a tap. Turning
 * the mode off stops everything at once.
 */
export function createHype({
  root = document.body, storage = window.localStorage, random = Math.random,
  sound = typeof window !== 'undefined' && window.document ? createSound({ storage }) : null,
  fx = null,
} = {}) {
  let enabled = false;
  try { enabled = storage.getItem(PREF_KEY) === 'on'; } catch { /* storage blocked */ }
  let current = null; // { el, timer }
  const queue = [];
  const listeners = new Set();
  let game = null; // { getState, startedAt, callouts, timer }
  let effects = fx;
  const markBody = () => globalThis.document?.body?.classList?.toggle('hype-on', enabled);
  markBody();
  const getFx = () => (effects ??= createFx({ random }));
  const sfx = (name, delay) => { if (enabled) sound?.play(name, delay); };

  function clear() {
    if (!current) return;
    clearTimeout(current.timer);
    current.el.remove();
    root.classList.remove('hype-shake');
    current = null;
  }

  function stopAmbient() {
    if (game?.timer) clearTimeout(game.timer);
    if (game) game.timer = null;
    sound?.stopBeat();
  }

  function stop() {
    queue.length = 0;
    clear();
    stopAmbient();
    game = null;
    effects?.clear();
  }

  function particles(message) {
    const count = Math.min(90, 20 + message.level * 14);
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

  /** One short, gentle shake of the whole screen, for the biggest moments only. */
  function shake() {
    if (!root.classList) return;
    root.classList.remove('hype-shake');
    void root.offsetWidth; // restart the shake animation
    root.classList.add('hype-shake');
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
    if (message.shake) shake();
    if (message.sound) sfx(message.sound);
    sfx('bigboom');
    // Explosions all around the message.
    const f = getFx();
    for (let i = 0; i < message.level + 2; i += 1) {
      setTimeout(() => {
        const p = f.randomPoint();
        f.explode(p.x, p.y, { size: 1 + random(), emoji: message.emoji });
      }, i * 160);
    }
    const duration = 1500 + message.level * 200; // 1.7 s to 2.5 s
    current = { el, timer: setTimeout(() => { clear(); showNext(); }, duration) };
  }

  function showNext() {
    const message = queue.shift();
    if (message) show(message);
  }

  // ---- Ambient: something happens on screen every second ----
  function ambientTick() {
    if (!enabled || !game) return;
    const state = game.getState() ?? {};
    const level = tension(state);
    if (!document.hidden) {
      const f = getFx();
      const elapsed = (Date.now() - game.startedAt) / 1000;
      const due = state.over ? -1 : dueCallout(elapsed, game.callouts);
      if (due >= 0) {
        game.callouts.push(due);
        for (let i = 0; i < due; i += 1) if (!game.callouts.includes(i)) game.callouts.push(i);
        const callout = BATTLE_CALLOUTS[due];
        f.banner(callout.title, 'hot');
        f.lightning();
        sfx(callout.sound);
      } else {
        const roll = random();
        const p = f.randomPoint();
        if (roll < 0.34) {
          f.explode(p.x, p.y, { size: 0.4 + random() * 0.6, emoji: [pick(AMBIENT_EMOJI, random)] });
          sfx(random() < 0.5 ? 'pop' : 'boom');
        } else if (roll < 0.56) {
          f.elixirDrop();
          f.elixirDrop();
          if (random() < 0.3) sfx('tick');
        } else if (roll < 0.72) {
          f.rise(pick(AMBIENT_EMOJI, random));
          f.rise(pick(AMBIENT_EMOJI, random));
        } else if (roll < 0.84) {
          f.emote(pick(EMOTES, random));
          sfx('pop');
        } else if (roll < 0.93) {
          f.shout(p.x, p.y, pick(SPELL_SHOUTS, random), random() < 0.5 ? 'hot' : 'cool');
          sfx('zap');
        } else {
          f.lightning();
          f.explode(p.x, p.y, { size: 1.2, emoji: ['⚡'] });
          sfx('bigboom');
        }
      }
    }
    if (state.over) sound?.stopBeat();
    else {
      sound?.startBeat(beatTempo(level));
      sound?.setTempo(beatTempo(level));
    }
    game.timer = setTimeout(ambientTick, ambientDelay(level, random));
  }

  function startAmbient() {
    if (!enabled || !game || game.timer) return;
    game.timer = setTimeout(ambientTick, 300);
  }

  // Sparks wherever the player taps, in the lobby or in a game.
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('pointerdown', (event) => {
      if (!enabled) return;
      getFx().sparks(event.clientX, event.clientY);
    }, { capture: true, passive: true });
  }

  /** Plays a CSS animation on a card once, restarting it if it is already playing. */
  function animateCard(el, className) {
    if (!el?.classList) return;
    el.classList.remove('hype-flip-down', 'hype-flip-up', 'hype-smash', 'hype-wave');
    void el.offsetWidth; // restart the animation
    el.classList.add(className);
    const done = () => el.classList.remove(className);
    el.addEventListener('animationend', done, { once: true });
    setTimeout(done, 1500); // in case the animation never runs (reduced motion)
  }

  /** Small reactions to what happens in the game. They never block a tap. */
  function react(kind, detail = {}) {
    if (!enabled) return;
    const f = getFx();
    const at = centerOf(detail.el);
    switch (kind) {
      case 'flip':
        if (detail.down) {
          f.explode(at.x, at.y, { size: 0.9, emoji: ['💥', '🔥', '💀'] });
          f.shout(at.x, at.y - 20, pick(SPELL_SHOUTS, random), 'hot');
          animateCard(detail.el, 'hype-flip-down');
          sfx('boom');
        } else {
          animateCard(detail.el, 'hype-flip-up');
          f.explode(at.x, at.y, { size: 0.5, emoji: ['✨', '💜'] });
          f.shout(at.x, at.y - 20, 'REVIVED!', 'cool');
          sfx('sparkle');
        }
        break;
      case 'opp-flip':
        if (detail.delta < 0) {
          f.explode(at.x, at.y, { size: 0.6, emoji: ['💥', '⚔️'] });
          f.shout(at.x, at.y + 30, `${detail.delta}`, 'alert');
          sfx('zap');
        } else if (detail.delta > 0) {
          f.shout(at.x, at.y + 30, `+${detail.delta}`, 'cool');
          sfx('pop');
        }
        break;
      case 'asked':
        f.banner('QUESTION LAUNCHED! 🚀', 'cool');
        sfx('whoosh');
        break;
      case 'question':
        f.banner('❓ INCOMING! ❓', 'alert');
        f.lightning();
        sfx('whoosh');
        sfx('alarm', 0.2);
        break;
      case 'answer':
        f.stamp(detail.yes ? 'YES!' : 'NO!', detail.yes ? 'good' : 'alert');
        f.explode(window.innerWidth / 2, window.innerHeight / 2, { size: 1.3, emoji: detail.yes ? ['✅', '👍', '🔥'] : ['❌', '👎', '💢'] });
        sfx(detail.yes ? 'yes' : 'no');
        if (random() < 0.6) setTimeout(() => f.emote(pick(EMOTES, random)), 500);
        break;
      case 'smash':
        // Your own wrong guess: the crossed card pops up and slams down.
        animateCard(detail.el, 'hype-smash');
        setTimeout(() => {
          const p = centerOf(detail.el);
          f.explode(p.x, p.y, { size: 1.8, emoji: ['❌', '💥', '💀'] });
          f.shout(p.x, p.y - 30, 'SMASHED!', 'alert');
        }, 280);
        break;
      case 'wave':
        // A wave across your board, card by card.
        if (detail.el?.children) {
          [...detail.el.children].forEach((card, i) => {
            card.style.setProperty('--wave-delay', `${Math.min(i * 35, 900)}ms`);
            animateCard(card, 'hype-wave');
          });
        }
        break;
      case 'your-turn':
        f.banner('⚔️ YOUR TURN! ⚔️', 'hot');
        sfx('whoosh');
        sfx('elixir', 0.15);
        break;
      case 'guess-mode':
        f.banner('👑 GO FOR THE KING TOWER! 👑', 'alert');
        f.rain(['👑', '🎯'], 10, 2000);
        sfx('drumroll');
        break;
      case 'chosen':
        f.explode(at.x, at.y, { size: 1.2, emoji: ['🔒', '👑'] });
        f.banner('CARD LOCKED IN! 🔒', 'cool');
        sfx('elixir');
        break;
      default:
        break;
    }
  }

  function finale(event) {
    const f = getFx();
    if (event.kind === 'win') {
      f.rain(['👑', '👑', '👑', '🏆', '🎉', '💰'], 45, 4500);
      f.fireworks(12, 4000);
      setTimeout(() => f.banner('👑👑👑 THREE CROWNS! 👑👑👑', 'good'), 2600);
    } else if (event.kind === 'loss') {
      f.rain(['💀', '😭', '💔', '🏚️'], 30, 4000);
      setTimeout(() => f.banner('💀 KING TOWER DESTROYED 💀', 'alert'), 2600);
      setTimeout(() => f.emote('😂 HEHEHE'), 3400);
    } else if (event.kind === 'milestone') {
      f.rain(event.side === 'own' ? ['🔥', '⚡'] : ['🚨', '😱'], 8 + 4 * (6 - Math.min(5, event.count)), 2500);
    }
  }

  return {
    get enabled() { return enabled; },
    get soundEnabled() { return sound ? sound.enabled : false; },
    setEnabled(on) {
      enabled = on === true;
      try { storage.setItem(PREF_KEY, enabled ? 'on' : 'off'); } catch { /* storage blocked */ }
      if (!enabled) {
        queue.length = 0;
        clear();
        stopAmbient();
        effects?.clear();
      } else {
        startAmbient();
      }
      markBody();
      listeners.forEach((fn) => fn());
    },
    setSoundEnabled(on) {
      if (!sound) return;
      sound.setEnabled(on === true);
      if (!sound.enabled) sound.stopBeat();
      listeners.forEach((fn) => fn());
    },
    /** Calls `fn` when a preference changes. Returns the unsubscribe function. */
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    /** Plays an event if hype mode is on. */
    play(event, oppName) {
      if (!enabled) return;
      const message = hypeMessage(event, oppName);
      if (!message) return;
      message.sound = messageSound(event);
      finale(event);
      if (!current) show(message);
      else if (queue.length < 3) queue.push(message);
    },
    react,
    /** A new game started: run the ambient effects, the callouts and the beat. */
    startGame(getState) {
      stopAmbient();
      game = { getState, startedAt: Date.now(), callouts: [], timer: null };
      startAmbient();
    },
    stop,
  };
}
