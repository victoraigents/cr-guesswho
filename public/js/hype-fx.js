// Hype effects: small, non-blocking animations drawn on a layer above the game.
// The layer never takes taps (pointer-events: none), so the board stays usable
// while things explode on top of it. Every element removes itself when done.

const COLORS = ['#fca311', '#e5484d', '#2ec27e', '#4dabf7', '#f06595', '#ffe066', '#b45cff'];
const MAX_NODES = 160;

export function createFx({ random = Math.random } = {}) {
  let layer = null;

  function ensureLayer() {
    if (layer?.isConnected) return layer;
    layer = document.createElement('div');
    layer.className = 'fx-layer';
    layer.setAttribute('aria-hidden', 'true');
    document.body.append(layer);
    return layer;
  }

  const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const full = () => ensureLayer().childElementCount < MAX_NODES;

  /** Adds an element that removes itself after `life` ms. */
  function spawn(className, { x, y, text, vars = {}, life = 1500 } = {}) {
    if (!full()) return null;
    const el = document.createElement('span');
    el.className = className;
    if (text) el.textContent = text;
    if (x !== undefined) el.style.left = `${x}px`;
    if (y !== undefined) el.style.top = `${y}px`;
    for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
    layer.append(el);
    setTimeout(() => el.remove(), life);
    return el;
  }

  const W = () => window.innerWidth;
  const H = () => window.innerHeight;
  const randomPoint = () => ({ x: W() * (0.05 + random() * 0.9), y: H() * (0.08 + random() * 0.84) });

  /** An explosion at (x, y): a flash, a shockwave, shards and maybe emoji. */
  function explode(x, y, { size = 1, emoji = ['💥'], colors = COLORS } = {}) {
    if (reducedMotion()) return;
    spawn('fx-flash', { x, y, vars: { '--s': size }, life: 600 });
    spawn('fx-ring', { x, y, vars: { '--s': size }, life: 700 });
    const shards = Math.round(8 + 10 * size);
    for (let i = 0; i < shards; i += 1) {
      const angle = random() * Math.PI * 2;
      const dist = (40 + random() * 90) * size;
      const isEmoji = i % 5 === 0;
      const el = spawn(isEmoji ? 'fx-shard emoji' : 'fx-shard', {
        x, y,
        text: isEmoji ? emoji[i % emoji.length] : '',
        life: 1000,
        vars: {
          '--dx': `${Math.cos(angle) * dist}px`,
          '--dy': `${Math.sin(angle) * dist}px`,
          '--rot': `${Math.round(random() * 720 - 360)}deg`,
        },
      });
      if (el && !isEmoji) el.style.background = colors[i % colors.length];
    }
  }

  /** Text that pops at (x, y) and floats up. */
  function shout(x, y, text, tone = 'hot') {
    spawn(`fx-shout fx-${tone}`, { x, y, text, life: 1300, vars: { '--tilt': `${Math.round(random() * 24 - 12)}deg` } });
  }

  /** A big stamp in the middle of the screen (YES / NO). */
  function stamp(text, tone) {
    spawn(`fx-stamp fx-${tone}`, { text, life: 1200, vars: { '--tilt': `${Math.round(random() * 16 - 8)}deg` } });
  }

  /** A banner that sweeps across the screen; `small` is a slim one for the light level. */
  function banner(text, tone = 'hot', { small = false } = {}) {
    spawn(`fx-banner fx-${tone}${small ? ' small' : ''}`, { text, life: 1900 });
  }

  /** A small puff of a few bits, for the light level. */
  function puff(x, y, emoji = []) {
    if (reducedMotion()) return;
    spawn('fx-ring small', { x, y, vars: { '--s': 0.5 }, life: 700 });
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI * 2 + random();
      const dist = 18 + random() * 22;
      const el = spawn(emoji.length && i % 3 === 0 ? 'fx-shard emoji small' : 'fx-shard', {
        x, y, life: 900,
        text: emoji.length && i % 3 === 0 ? emoji[i % emoji.length] : '',
        vars: { '--dx': `${Math.cos(angle) * dist}px`, '--dy': `${Math.sin(angle) * dist}px`, '--rot': `${Math.round(random() * 360)}deg` },
      });
      if (el && !el.textContent) el.style.background = COLORS[i % COLORS.length];
    }
  }

  /** A ray that sweeps along a line of cards, lighting each one up as it passes. */
  function ray(cards) {
    const rects = cards.filter((el) => el?.getBoundingClientRect).map((el) => el.getBoundingClientRect());
    if (rects.length < 2) return;
    const center = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    const a = center(rects[0]);
    const b = center(rects.at(-1));
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const pad = Math.max(rects[0].width, rects[0].height) / 2;
    spawn('fx-ray', {
      x: a.x - Math.cos(angle) * pad,
      y: a.y - Math.sin(angle) * pad,
      life: 900,
      vars: { '--len': `${length + pad * 2}px`, '--angle': `${angle}rad` },
    });
    rects.forEach((r, i) => {
      const el = spawn('fx-glow', { x: r.left, y: r.top, life: 900, vars: { '--delay': `${i * 45}ms` } });
      if (el) { el.style.width = `${r.width}px`; el.style.height = `${r.height}px`; }
    });
    if (!reducedMotion()) {
      const end = center(rects.at(-1));
      setTimeout(() => sparks(end.x, end.y), rects.length * 45);
    }
  }

  /** An emote bubble near an edge of the screen. */
  function emote(text) {
    const left = random() < 0.5;
    const el = spawn(`fx-emote ${left ? 'left' : 'right'}`, { text, y: H() * (0.15 + random() * 0.6), life: 2200 });
    if (el) el.style[left ? 'left' : 'right'] = `${8 + random() * 20}px`;
  }

  /** Things falling from the top of the screen. */
  function rain(emoji, count = 20, life = 3000) {
    if (reducedMotion()) return;
    for (let i = 0; i < count; i += 1) {
      spawn('fx-rain', {
        x: random() * W(),
        text: emoji[i % emoji.length],
        life,
        vars: {
          '--delay': `${Math.round(random() * (life - 1600))}ms`,
          '--fall': `${Math.round(1100 + random() * 600)}ms`,
          '--rot': `${Math.round(random() * 720 - 360)}deg`,
          '--size': `${1.4 + random() * 1.6}rem`,
        },
      });
    }
  }

  /** Something drifting up from the bottom of the screen. */
  function rise(text) {
    if (reducedMotion()) return;
    spawn('fx-rise', {
      x: random() * W(),
      text,
      life: 2600,
      vars: { '--sway': `${Math.round(random() * 120 - 60)}px`, '--size': `${1.2 + random() * 1.4}rem` },
    });
  }

  /** A purple elixir drop rising from the bottom. */
  function elixirDrop() {
    if (reducedMotion()) return;
    spawn('fx-drop', { x: random() * W(), life: 2400, vars: { '--sway': `${Math.round(random() * 80 - 40)}px` } });
  }

  /** A whole-screen lightning flash. */
  function lightning() {
    if (reducedMotion()) return;
    spawn('fx-lightning', { life: 500 });
  }

  /** Sparks where the player taps. */
  function sparks(x, y) {
    if (reducedMotion()) return;
    for (let i = 0; i < 7; i += 1) {
      const angle = (i / 7) * Math.PI * 2 + random();
      const dist = 25 + random() * 35;
      const el = spawn('fx-spark', {
        x, y, life: 600,
        vars: { '--dx': `${Math.cos(angle) * dist}px`, '--dy': `${Math.sin(angle) * dist}px` },
      });
      if (el) el.style.background = COLORS[i % COLORS.length];
    }
  }

  /** Fireworks: several explosions over a few seconds. */
  function fireworks(count = 8, spread = 3000) {
    for (let i = 0; i < count; i += 1) {
      setTimeout(() => {
        const p = randomPoint();
        explode(p.x, p.y * 0.7, { size: 1 + random(), emoji: ['✨', '👑', '🎉'] });
      }, Math.round(random() * spread));
    }
  }

  return {
    explode, shout, stamp, banner, puff, ray, emote, rain, rise, elixirDrop, lightning, sparks, fireworks, randomPoint,
    get reducedMotion() { return reducedMotion(); },
    clear() { layer?.replaceChildren(); },
  };
}

/** The centre of an element on screen, or the centre of the screen. */
export function centerOf(el) {
  if (!el?.getBoundingClientRect) return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
