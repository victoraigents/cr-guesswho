// Hype sound: every sound is synthesized with the Web Audio API, so there are
// no audio files. Browsers only start audio after a tap, so the context is
// created on the first pointer or key press after sound is turned on.

const PREF_KEY = 'cs:hype-sound';

export function createSound({ storage = globalThis.localStorage, win = globalThis.window } = {}) {
  let enabled = true;
  try { enabled = storage.getItem(PREF_KEY) !== 'off'; } catch { /* storage blocked */ }
  let ctx = null;
  let master = null;
  let noiseBuffer = null;
  let beat = null; // { timer, next, step, tempo }

  function unlock() {
    if (!enabled || !win) return null;
    if (!ctx) {
      const Ctx = win.AudioContext || win.webkitAudioContext;
      if (!Ctx) return null;
      try { ctx = new Ctx(); } catch { return null; }
      master = ctx.createGain();
      master.gain.value = 0.55;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp).connect(ctx.destination);
      noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  if (win?.document) {
    const onGesture = () => { if (enabled) unlock(); };
    win.document.addEventListener('pointerdown', onGesture, { capture: true, passive: true });
    win.document.addEventListener('keydown', onGesture, { capture: true });
  }

  const ready = () => enabled && ctx && ctx.state === 'running';

  // ---- Building blocks ----
  function env(gainNode, t, attack, peak, decay) {
    gainNode.gain.setValueAtTime(0.0001, t);
    gainNode.gain.exponentialRampToValueAtTime(peak, t + attack);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  function tone({ type = 'sine', from, to = from, t, dur, peak = 0.4, out = master, attack = 0.005 }) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
    env(g, t, attack, peak, dur);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + attack + dur + 0.05);
    return osc;
  }

  function noise({ t, dur, peak = 0.5, filter = 'lowpass', from = 4000, to = from, q = 1, out = master }) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    if (to !== from) f.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    const g = ctx.createGain();
    env(g, t, 0.004, peak, dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  const NOTE = (semitones) => 440 * 2 ** (semitones / 12);

  // ---- The sounds ----
  const SOUNDS = {
    boom(t, big = 1) {
      tone({ from: 150, to: 35, t, dur: 0.45 * big, peak: 0.9 });
      noise({ t, dur: 0.6 * big, peak: 0.7, from: 3000, to: 60 });
    },
    bigboom(t) {
      SOUNDS.boom(t, 2);
      noise({ t: t + 0.05, dur: 1.2, peak: 0.4, filter: 'bandpass', from: 800, to: 80, q: 0.7 });
    },
    pop(t) {
      tone({ type: 'triangle', from: 500, to: 1400, t, dur: 0.08, peak: 0.35 });
    },
    zap(t) {
      tone({ type: 'square', from: 1800, to: 120, t, dur: 0.18, peak: 0.2 });
      noise({ t, dur: 0.12, peak: 0.3, filter: 'highpass', from: 3000 });
    },
    whoosh(t) {
      noise({ t, dur: 0.45, peak: 0.45, filter: 'bandpass', from: 300, to: 4000, q: 2 });
    },
    tick(t) {
      tone({ type: 'square', from: 2200, t, dur: 0.03, peak: 0.12 });
    },
    sparkle(t) {
      [0, 4, 7, 12].forEach((n, i) => tone({ type: 'triangle', from: NOTE(n + 15), t: t + i * 0.05, dur: 0.12, peak: 0.15 }));
    },
    elixir(t) {
      [0, 7, 12, 19].forEach((n, i) => tone({ type: 'sine', from: NOTE(n + 3), t: t + i * 0.07, dur: 0.25, peak: 0.3 }));
      tone({ type: 'sawtooth', from: 80, to: 400, t, dur: 0.5, peak: 0.1 });
    },
    yes(t) {
      tone({ type: 'square', from: NOTE(3), t, dur: 0.1, peak: 0.2 });
      tone({ type: 'square', from: NOTE(10), t: t + 0.1, dur: 0.25, peak: 0.25 });
    },
    no(t) {
      tone({ type: 'sawtooth', from: 160, to: 110, t, dur: 0.45, peak: 0.3 });
      tone({ type: 'square', from: 120, to: 90, t, dur: 0.45, peak: 0.15 });
    },
    airhorn(t) {
      [0, 0.22, 0.44].forEach((d, i) => {
        const len = i === 2 ? 0.6 : 0.16;
        [NOTE(-2), NOTE(2), NOTE(5)].forEach((f) => tone({ type: 'sawtooth', from: f, to: f * 0.97, t: t + d, dur: len, peak: 0.12, attack: 0.02 }));
      });
    },
    fanfare(t) {
      const seq = [[0, 0.12], [4, 0.12], [7, 0.12], [12, 0.3], [7, 0.12], [12, 0.6]];
      let at = t;
      seq.forEach(([n, d]) => {
        tone({ type: 'square', from: NOTE(n + 3), t: at, dur: d, peak: 0.16 });
        tone({ type: 'triangle', from: NOTE(n - 9), t: at, dur: d, peak: 0.2 });
        at += d;
      });
      SOUNDS.boom(at - 0.6, 1.5);
    },
    sad(t) {
      [[-2, 0.35], [-3, 0.35], [-4, 0.35], [-5, 1.1]].reduce((at, [n, d]) => {
        const osc = tone({ type: 'sawtooth', from: NOTE(n - 12), t: at, dur: d, peak: 0.25, attack: 0.03 });
        if (d > 1) {
          const lfo = ctx.createOscillator();
          const depth = ctx.createGain();
          lfo.frequency.value = 6;
          depth.gain.value = 6;
          lfo.connect(depth).connect(osc.frequency);
          lfo.start(at);
          lfo.stop(at + d);
        }
        return at + d;
      }, t);
    },
    drumroll(t) {
      for (let i = 0; i < 16; i += 1) noise({ t: t + i * 0.045, dur: 0.05, peak: 0.12 + i * 0.02, filter: 'bandpass', from: 1800, q: 1 });
      SOUNDS.boom(t + 0.75);
    },
    alarm(t) {
      for (let i = 0; i < 4; i += 1) tone({ type: 'square', from: i % 2 ? 660 : 880, t: t + i * 0.15, dur: 0.14, peak: 0.15 });
    },
  };

  // ---- Background beat ----
  const LOOKAHEAD = 0.2;
  const BASS = [0, 0, 7, 0, 5, 0, 3, 5];
  function scheduleBeat() {
    if (!beat) return;
    if (!ready() || win.document?.hidden) {
      if (ctx) beat.next = ctx.currentTime + 0.1;
      return;
    }
    const sixteenth = 60 / beat.tempo / 4;
    if (beat.next < ctx.currentTime) beat.next = ctx.currentTime + 0.05;
    while (beat.next < ctx.currentTime + LOOKAHEAD) {
      const s = beat.step % 16;
      const t = beat.next;
      if (s % 4 === 0) tone({ from: 140, to: 40, t, dur: 0.18, peak: 0.45 });
      if (s === 4 || s === 12) noise({ t, dur: 0.14, peak: 0.25, filter: 'highpass', from: 1200 });
      if (s % 2 === 0) noise({ t, dur: 0.03, peak: 0.08, filter: 'highpass', from: 7000 });
      if (s % 2 === 0) tone({ type: 'sawtooth', from: NOTE(BASS[(s / 2) % 8] - 33), t, dur: sixteenth * 1.6, peak: 0.1 });
      beat.step += 1;
      beat.next += sixteenth;
    }
  }

  return {
    get enabled() { return enabled; },
    setEnabled(on) {
      enabled = on === true;
      try { storage.setItem(PREF_KEY, enabled ? 'on' : 'off'); } catch { /* storage blocked */ }
      if (enabled) unlock();
      else if (ctx) ctx.suspend().catch(() => {});
    },
    /** Plays a named sound now, if sound is on and unlocked. */
    play(name, delay = 0) {
      if (!ready() || !SOUNDS[name]) return;
      try { SOUNDS[name](ctx.currentTime + 0.01 + delay); } catch { /* audio glitch: ignore */ }
    },
    startBeat(tempo = 120) {
      if (!beat) beat = { timer: setInterval(scheduleBeat, 50), next: 0, step: 0, tempo };
      beat.tempo = tempo;
    },
    setTempo(tempo) {
      if (beat) beat.tempo = tempo;
    },
    stopBeat() {
      if (!beat) return;
      clearInterval(beat.timer);
      beat = null;
    },
  };
}
