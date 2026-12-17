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

  /** A banner that sweeps across the screen. */
  function banner(text, tone = 'hot') {
    spawn(`fx-banner fx-${tone}`, { text, life: 1900 });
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
    explode, shout, stamp, banner, emote, rain, rise, elixirDrop, lightning, sparks, fireworks, randomPoint,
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
