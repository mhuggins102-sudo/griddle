// Synthesized sound effects (Web Audio, no asset files). One short cue per action.
// Audio contexts need a user gesture, so the context is created lazily on first play.

let ctx = null;
let stale = false; // the context stopped making sound (a tab put away and brought back): rebuild it on the next tap
let enabled = true;

export function setSoundEnabled(on) {
  enabled = !!on;
}

export function soundEnabled() {
  return enabled;
}

/** The audio context's state ('running' once a tap has unlocked it), for diagnostics. */
export function audioState() {
  return ctx ? ctx.state : 'none';
}

function build() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (ctx) {
    try {
      ctx.close().catch(() => {});
    } catch {
      // already gone
    }
  }
  ctx = new AC();
  stale = false;
  return ctx;
}

function audio() {
  if (typeof window === 'undefined') return null;
  if ((!ctx || stale) && !build()) return null;
  // 'suspended' before the first tap, 'interrupted' after a call or another app's audio on iOS: both resume
  if (ctx.state !== 'running') {
    ctx.resume().catch(() => {
      stale = true;
    });
  }
  return ctx;
}

/**
 * Coming back to the page (another app, the home screen, a locked phone) can leave the context suspended,
 * 'interrupted', or looking fine while its clock has stopped. Resume it, and if the clock does not move,
 * mark it for rebuilding on the next tap, which is the first moment a new context is allowed to start.
 */
function checkAlive() {
  if (!ctx || stale) return;
  if (ctx.state !== 'running') {
    ctx.resume().catch(() => {
      stale = true;
    });
  }
  const t = ctx.currentTime;
  setTimeout(() => {
    if (ctx && !stale && ctx.state === 'running' && ctx.currentTime === t) stale = true;
  }, 400);
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkAlive();
  });
  window.addEventListener('pageshow', checkAlive);
  window.addEventListener('focus', checkAlive);
}

/** A tone with an attack/decay envelope; `cutoff` puts a low-pass filter on it (a sawtooth loses its edge). */
function tone(ac, { freq = 440, to = null, type = 'sine', start = 0, dur = 0.15, gain = 0.2, attack = 0.005, cutoff = null }) {
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  const t0 = ac.currentTime + start;
  osc.frequency.setValueAtTime(freq, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  if (cutoff) {
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = cutoff;
    osc.connect(lp).connect(g).connect(ac.destination);
  } else osc.connect(g).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

/** Filtered noise burst (whoosh, rattle). */
function noise(ac, { start = 0, dur = 0.2, gain = 0.15, from = 800, to = 200, q = 1 }) {
  const len = Math.ceil(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buf;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = q;
  const t0 = ac.currentTime + start;
  filter.frequency.setValueAtTime(from, t0);
  filter.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(g).connect(ac.destination);
  src.start(t0);
  src.stop(t0 + dur + 0.02);
}

const CUES = {
  // a quick whoosh that settles with a soft thud
  slide: (ac) => {
    noise(ac, { dur: 0.22, gain: 0.18, from: 1500, to: 300, q: 0.8 });
    tone(ac, { freq: 180, to: 120, type: 'sine', start: 0.16, dur: 0.1, gain: 0.12 });
  },
  // two tiles trading places: two blips crossing in pitch
  swap: (ac) => {
    tone(ac, { freq: 520, to: 780, type: 'triangle', dur: 0.12, gain: 0.14 });
    tone(ac, { freq: 780, to: 520, type: 'triangle', start: 0.07, dur: 0.12, gain: 0.14 });
  },
  // a mechanical click as the letter steps
  nudge: (ac) => {
    tone(ac, { freq: 900, to: 600, type: 'square', dur: 0.05, gain: 0.08 });
    tone(ac, { freq: 300, type: 'sine', start: 0.03, dur: 0.08, gain: 0.1 });
  },
  nudgeDown: (ac) => {
    tone(ac, { freq: 600, to: 900, type: 'square', dur: 0.05, gain: 0.08 });
    tone(ac, { freq: 260, type: 'sine', start: 0.03, dur: 0.08, gain: 0.1 });
  },
  // tiles rattling in the bag, then a bright chime for the new letter
  draw: (ac) => {
    for (let i = 0; i < 5; i++) noise(ac, { start: i * 0.045, dur: 0.05, gain: 0.1, from: 2500, to: 1200, q: 3 });
    tone(ac, { freq: 880, type: 'sine', start: 0.26, dur: 0.22, gain: 0.16 });
    tone(ac, { freq: 1320, type: 'sine', start: 0.3, dur: 0.25, gain: 0.1 });
  },
  // Boggle: the tiles rattle in their tray, then settle
  boggle: (ac) => {
    for (let i = 0; i < 9; i++) noise(ac, { start: i * 0.04, dur: 0.045, gain: 0.12, from: 1800 + (i % 3) * 500, to: 600, q: 2 });
    tone(ac, { freq: 660, type: 'triangle', start: 0.4, dur: 0.14, gain: 0.12 });
    tone(ac, { freq: 990, type: 'triangle', start: 0.48, dur: 0.2, gain: 0.1 });
  },
  // a rising three-note chord as the word locks in
  lock: (ac) => {
    tone(ac, { freq: 523, type: 'triangle', dur: 0.3, gain: 0.14 });
    tone(ac, { freq: 659, type: 'triangle', start: 0.08, dur: 0.3, gain: 0.14 });
    tone(ac, { freq: 784, type: 'triangle', start: 0.16, dur: 0.4, gain: 0.14 });
    tone(ac, { freq: 1046, type: 'sine', start: 0.24, dur: 0.45, gain: 0.1 });
  },
  // a locked tile going wild: a shimmer
  wild: (ac) => {
    tone(ac, { freq: 600, to: 1800, type: 'sine', dur: 0.3, gain: 0.12 });
    tone(ac, { freq: 900, to: 2700, type: 'sine', start: 0.05, dur: 0.3, gain: 0.08 });
  },
  // board complete / level passed fanfare
  fanfare: (ac) => {
    [523, 659, 784, 1046].forEach((f, i) => tone(ac, { freq: f, type: 'triangle', start: i * 0.12, dur: 0.35, gain: 0.14 }));
    tone(ac, { freq: 1568, type: 'sine', start: 0.5, dur: 0.6, gain: 0.1 });
  },
  // goal reached mid-board: a bright rising arpeggio
  win: (ac) => {
    [659, 784, 988, 1319].forEach((f, i) => tone(ac, { freq: f, type: 'triangle', start: i * 0.08, dur: 0.3, gain: 0.13 }));
    tone(ac, { freq: 1976, type: 'sine', start: 0.34, dur: 0.5, gain: 0.08 });
  },
  // level failed: two falling notes
  fail: (ac) => {
    tone(ac, { freq: 440, to: 330, type: 'triangle', dur: 0.25, gain: 0.12 });
    tone(ac, { freq: 330, to: 220, type: 'triangle', start: 0.22, dur: 0.35, gain: 0.12 });
  },
  // undo: a short reverse sweep
  undo: (ac) => {
    tone(ac, { freq: 700, to: 350, type: 'sine', dur: 0.18, gain: 0.12 });
  },
  tap: (ac) => {
    tone(ac, { freq: 1200, type: 'sine', dur: 0.03, gain: 0.05 });
  },
  // not a word / not allowed: a short low buzz
  buzz: (ac) => {
    tone(ac, { freq: 160, to: 120, type: 'square', dur: 0.12, gain: 0.06 });
  },
};

/**
 * Browsers only let a page start audio inside a tap or click. Cues that play later (the tutorial's
 * demos run on timers) need the context created and resumed during an earlier gesture, so every
 * pointerdown on the page warms it up; a running context costs nothing to touch again.
 */
export function unlockAudio() {
  if (!enabled) return;
  try {
    audio();
    checkAlive(); // a tap is also the moment to notice a context that came back dead
  } catch {
    // audio is best-effort
  }
}
if (typeof document !== 'undefined') document.addEventListener('pointerdown', unlockAudio, { passive: true, capture: true });

// The Neon look's cues: square and triangle waves, arpeggios and boings, like a small arcade machine
const NEON = {
  slide: (ac) => {
    tone(ac, { freq: 300, to: 900, type: 'square', dur: 0.12, gain: 0.05 });
    tone(ac, { freq: 900, to: 450, type: 'triangle', start: 0.1, dur: 0.12, gain: 0.08 });
  },
  boggle: (ac) => {
    for (let i = 0; i < 8; i++) tone(ac, { freq: 220 + ((i * 137) % 420), to: 160, type: 'square', start: i * 0.045, dur: 0.05, gain: 0.05 });
    tone(ac, { freq: 500, to: 1200, type: 'triangle', start: 0.4, dur: 0.22, gain: 0.1 });
  },
  swap: (ac) => {
    [660, 990, 660].forEach((f, i) => tone(ac, { freq: f, type: 'square', start: i * 0.07, dur: 0.06, gain: 0.05 }));
  },
  nudge: (ac) => {
    tone(ac, { freq: 700, to: 1100, type: 'square', dur: 0.07, gain: 0.05 });
  },
  nudgeDown: (ac) => {
    tone(ac, { freq: 1100, to: 700, type: 'square', dur: 0.07, gain: 0.05 });
  },
  // a coin dropping in: two quick notes and a bright tail (the lock's arpeggio is a different thing)
  draw: (ac) => {
    tone(ac, { freq: 988, type: 'square', dur: 0.07, gain: 0.05 });
    tone(ac, { freq: 1319, type: 'square', start: 0.07, dur: 0.3, gain: 0.05 });
    tone(ac, { freq: 2637, type: 'triangle', start: 0.1, dur: 0.25, gain: 0.03 });
  },
  lock: (ac) => {
    [523, 659, 784, 1046].forEach((f, i) => tone(ac, { freq: f, type: 'square', start: i * 0.06, dur: 0.12, gain: 0.05 }));
    tone(ac, { freq: 1568, type: 'triangle', start: 0.26, dur: 0.4, gain: 0.08 });
  },
  wild: (ac) => {
    for (let i = 0; i < 6; i++) tone(ac, { freq: 800 + i * 220, type: 'square', start: i * 0.04, dur: 0.06, gain: 0.045 });
  },
  fanfare: (ac) => {
    [523, 659, 784, 1046, 784, 1046, 1319].forEach((f, i) => tone(ac, { freq: f, type: 'square', start: i * 0.09, dur: 0.16, gain: 0.05 }));
    tone(ac, { freq: 2093, type: 'triangle', start: 0.66, dur: 0.6, gain: 0.08 });
  },
  win: (ac) => {
    [659, 784, 988, 1319, 1568].forEach((f, i) => tone(ac, { freq: f, type: 'square', start: i * 0.07, dur: 0.14, gain: 0.05 }));
  },
  fail: (ac) => {
    [440, 415, 392, 330].forEach((f, i) => tone(ac, { freq: f, type: 'square', start: i * 0.12, dur: 0.16, gain: 0.05 }));
  },
  undo: (ac) => {
    tone(ac, { freq: 900, to: 400, type: 'square', dur: 0.14, gain: 0.045 });
  },
  tap: (ac) => {
    tone(ac, { freq: 1400, type: 'square', dur: 0.03, gain: 0.035 });
  },
  buzz: (ac) => {
    tone(ac, { freq: 140, to: 100, type: 'sawtooth', dur: 0.14, gain: 0.05 });
  },
};

// The Chrome look's cues: filtered sawtooths, servo whirs and pings, like a console powering up
const CHROME = {
  slide: (ac) => {
    noise(ac, { dur: 0.2, gain: 0.1, from: 2200, to: 500, q: 2 });
    tone(ac, { freq: 420, to: 240, type: 'sawtooth', dur: 0.2, gain: 0.05, cutoff: 900 });
  },
  swap: (ac) => {
    tone(ac, { freq: 980, type: 'square', dur: 0.05, gain: 0.035, cutoff: 2500 });
    tone(ac, { freq: 1460, type: 'square', start: 0.06, dur: 0.05, gain: 0.035, cutoff: 2500 });
    noise(ac, { start: 0.1, dur: 0.05, gain: 0.05, from: 4000, to: 2000, q: 4 });
  },
  nudge: (ac) => {
    tone(ac, { freq: 1500, to: 1900, type: 'square', dur: 0.035, gain: 0.03, cutoff: 3000 });
    noise(ac, { dur: 0.02, gain: 0.05, from: 5000, to: 3000, q: 6 });
  },
  nudgeDown: (ac) => {
    tone(ac, { freq: 1900, to: 1500, type: 'square', dur: 0.035, gain: 0.03, cutoff: 3000 });
    noise(ac, { dur: 0.02, gain: 0.05, from: 5000, to: 3000, q: 6 });
  },
  draw: (ac) => {
    for (let i = 0; i < 6; i++) tone(ac, { freq: 600 + i * 240, type: 'sine', start: i * 0.035, dur: 0.04, gain: 0.06 });
    tone(ac, { freq: 2200, type: 'sine', start: 0.24, dur: 0.3, gain: 0.08 });
    tone(ac, { freq: 1100, type: 'triangle', start: 0.24, dur: 0.2, gain: 0.04 });
  },
  boggle: (ac) => {
    for (let i = 0; i < 9; i++) tone(ac, { freq: 500 + ((i * 371) % 1300), type: 'square', start: i * 0.04, dur: 0.035, gain: 0.03, cutoff: 2800 });
    tone(ac, { freq: 300, to: 1800, type: 'sawtooth', start: 0.4, dur: 0.22, gain: 0.04, cutoff: 1600 });
  },
  lock: (ac) => {
    tone(ac, { freq: 90, type: 'sine', dur: 0.12, gain: 0.14 });
    tone(ac, { freq: 220, to: 1320, type: 'sawtooth', dur: 0.26, gain: 0.05, cutoff: 1400 });
    tone(ac, { freq: 1760, type: 'sine', start: 0.14, dur: 0.35, gain: 0.08 });
    tone(ac, { freq: 2640, type: 'sine', start: 0.2, dur: 0.3, gain: 0.03 });
  },
  wild: (ac) => {
    tone(ac, { freq: 400, to: 2400, type: 'sawtooth', dur: 0.35, gain: 0.04, cutoff: 1800 });
    tone(ac, { freq: 800, to: 3200, type: 'sine', start: 0.05, dur: 0.3, gain: 0.05 });
  },
  fanfare: (ac) => {
    [262, 330, 392, 523].forEach((f, i) => tone(ac, { freq: f, type: 'sawtooth', start: i * 0.11, dur: 0.3, gain: 0.04, cutoff: 1200 }));
    [1046, 1319, 1568, 2093].forEach((f, i) => tone(ac, { freq: f, type: 'sine', start: i * 0.11, dur: 0.25, gain: 0.05 }));
    tone(ac, { freq: 3136, type: 'sine', start: 0.5, dur: 0.6, gain: 0.05 });
  },
  win: (ac) => {
    tone(ac, { freq: 300, to: 1200, type: 'sawtooth', dur: 0.3, gain: 0.045, cutoff: 1500 });
    [1319, 1568, 1976].forEach((f, i) => tone(ac, { freq: f, type: 'sine', start: 0.12 + i * 0.08, dur: 0.3, gain: 0.06 }));
  },
  fail: (ac) => {
    tone(ac, { freq: 440, to: 110, type: 'sawtooth', dur: 0.5, gain: 0.05, cutoff: 900 });
    for (let i = 0; i < 4; i++) noise(ac, { start: 0.1 + i * 0.09, dur: 0.04, gain: 0.05, from: 1500, to: 600, q: 3 });
  },
  undo: (ac) => {
    tone(ac, { freq: 1300, to: 300, type: 'square', dur: 0.16, gain: 0.03, cutoff: 2000 });
  },
  tap: (ac) => {
    tone(ac, { freq: 1800, type: 'sine', dur: 0.02, gain: 0.04 });
  },
  buzz: (ac) => {
    tone(ac, { freq: 95, to: 80, type: 'sawtooth', dur: 0.16, gain: 0.05, cutoff: 500 });
  },
};

// The Ink look's cues: paper, wood and a typewriter bell
const bell = (ac, freq, start, dur, gain) => {
  tone(ac, { freq, type: 'sine', start, dur, gain, attack: 0.002 });
  tone(ac, { freq: freq * 2.76, type: 'sine', start, dur: dur * 0.5, gain: gain * 0.25, attack: 0.002 }); // a bell's bright partial
};
const INK = {
  slide: (ac) => {
    noise(ac, { dur: 0.26, gain: 0.14, from: 2600, to: 500, q: 0.9 });
  },
  swap: (ac) => {
    noise(ac, { dur: 0.08, gain: 0.12, from: 3200, to: 900, q: 1.2 });
    noise(ac, { start: 0.09, dur: 0.08, gain: 0.12, from: 2600, to: 700, q: 1.2 });
  },
  nudge: (ac) => {
    noise(ac, { dur: 0.03, gain: 0.16, from: 4500, to: 1500, q: 2 });
    tone(ac, { freq: 820, type: 'sine', dur: 0.025, gain: 0.05 });
  },
  nudgeDown: (ac) => {
    noise(ac, { dur: 0.03, gain: 0.16, from: 3500, to: 1200, q: 2 });
    tone(ac, { freq: 640, type: 'sine', dur: 0.025, gain: 0.05 });
  },
  draw: (ac) => {
    for (let i = 0; i < 4; i++) noise(ac, { start: i * 0.06, dur: 0.06, gain: 0.1, from: 3000, to: 900, q: 1.5 });
    bell(ac, 1760, 0.26, 0.4, 0.09);
  },
  boggle: (ac) => {
    for (let i = 0; i < 8; i++) noise(ac, { start: i * 0.045, dur: 0.06, gain: 0.1, from: 2400 + (i % 2) * 800, to: 700, q: 1.3 });
    bell(ac, 1320, 0.4, 0.35, 0.08);
  },
  lock: (ac) => {
    noise(ac, { dur: 0.1, gain: 0.2, from: 400, to: 90, q: 0.8 }); // the stamp comes down
    tone(ac, { freq: 130, to: 70, type: 'sine', dur: 0.1, gain: 0.16 });
    bell(ac, 2093, 0.1, 0.55, 0.08); // the carriage bell
  },
  wild: (ac) => {
    [523, 659, 784, 1046, 1319].forEach((f, i) => bell(ac, f, i * 0.06, 0.3, 0.05));
  },
  fanfare: (ac) => {
    [1046, 1319, 1568, 2093].forEach((f, i) => bell(ac, f, i * 0.14, 0.5, 0.08));
    bell(ac, 3136, 0.6, 0.7, 0.04);
  },
  win: (ac) => {
    [1319, 1568, 1976, 2637].forEach((f, i) => bell(ac, f, i * 0.09, 0.4, 0.07));
  },
  fail: (ac) => {
    noise(ac, { dur: 0.12, gain: 0.16, from: 300, to: 80, q: 0.8 });
    tone(ac, { freq: 330, to: 165, type: 'sine', start: 0.12, dur: 0.45, gain: 0.1 });
  },
  undo: (ac) => {
    noise(ac, { dur: 0.16, gain: 0.12, from: 600, to: 2600, q: 1 });
  },
  tap: (ac) => {
    tone(ac, { freq: 1000, to: 600, type: 'sine', dur: 0.03, gain: 0.05 });
    noise(ac, { dur: 0.015, gain: 0.06, from: 3000, to: 1500, q: 3 });
  },
  buzz: (ac) => {
    tone(ac, { freq: 180, to: 120, type: 'sine', dur: 0.12, gain: 0.08 });
    noise(ac, { dur: 0.05, gain: 0.08, from: 400, to: 200, q: 1 });
  },
};

// The Candy look's cues: bubbles popping, a slide whistle, a xylophone
const pop = (ac, freq, start, gain = 0.09) => {
  tone(ac, { freq, to: freq * 1.6, type: 'sine', start, dur: 0.07, gain, attack: 0.002 });
  noise(ac, { start, dur: 0.02, gain: gain * 0.5, from: 3000, to: 1500, q: 2 });
};
const CANDY = {
  slide: (ac) => {
    tone(ac, { freq: 500, to: 1000, type: 'sine', dur: 0.22, gain: 0.08 }); // a slide whistle
    pop(ac, 900, 0.22, 0.06);
  },
  swap: (ac) => {
    pop(ac, 600, 0);
    pop(ac, 800, 0.08);
  },
  nudge: (ac) => pop(ac, 900, 0, 0.07),
  nudgeDown: (ac) => pop(ac, 700, 0, 0.07),
  // a gumball machine: a rattle, then the ball drops
  draw: (ac) => {
    for (let i = 0; i < 5; i++) noise(ac, { start: i * 0.05, dur: 0.04, gain: 0.08, from: 2500, to: 1800, q: 3 });
    pop(ac, 700, 0.28, 0.1);
    tone(ac, { freq: 1568, type: 'sine', start: 0.3, dur: 0.25, gain: 0.07 });
  },
  boggle: (ac) => {
    for (let i = 0; i < 8; i++) pop(ac, 500 + ((i * 173) % 700), i * 0.045, 0.06);
    tone(ac, { freq: 600, to: 1400, type: 'sine', start: 0.4, dur: 0.2, gain: 0.07 });
  },
  // bubbles rising, then a xylophone chord
  lock: (ac) => {
    [523, 659, 784].forEach((f, i) => pop(ac, f, i * 0.07, 0.08));
    tone(ac, { freq: 1046, type: 'sine', start: 0.22, dur: 0.35, gain: 0.09 });
    tone(ac, { freq: 1568, type: 'triangle', start: 0.26, dur: 0.3, gain: 0.05 });
  },
  wild: (ac) => {
    for (let i = 0; i < 6; i++) pop(ac, 600 + i * 200, i * 0.04, 0.06);
  },
  fanfare: (ac) => {
    [784, 1046, 1319, 1568, 2093].forEach((f, i) => {
      tone(ac, { freq: f, type: 'sine', start: i * 0.11, dur: 0.3, gain: 0.08 });
      tone(ac, { freq: f * 1.5, type: 'triangle', start: i * 0.11, dur: 0.2, gain: 0.03 });
    });
    [1046, 1319, 1568].forEach((f, i) => pop(ac, f, 0.6 + i * 0.05, 0.06));
  },
  win: (ac) => {
    [1046, 1319, 1568, 2093].forEach((f, i) => pop(ac, f, i * 0.06, 0.07));
    tone(ac, { freq: 2637, type: 'sine', start: 0.26, dur: 0.4, gain: 0.06 });
  },
  fail: (ac) => {
    tone(ac, { freq: 900, to: 300, type: 'sine', dur: 0.5, gain: 0.08 }); // the whistle slides down
    tone(ac, { freq: 150, to: 100, type: 'sine', start: 0.45, dur: 0.12, gain: 0.08 });
  },
  undo: (ac) => {
    tone(ac, { freq: 1200, to: 600, type: 'sine', dur: 0.08, gain: 0.07 });
    noise(ac, { dur: 0.02, gain: 0.04, from: 2500, to: 1200, q: 2 });
  },
  tap: (ac) => tone(ac, { freq: 1500, to: 2200, type: 'sine', dur: 0.025, gain: 0.04 }),
  // a boing
  buzz: (ac) => {
    tone(ac, { freq: 220, to: 140, type: 'sine', dur: 0.18, gain: 0.07 });
    tone(ac, { freq: 180, to: 120, type: 'triangle', dur: 0.18, gain: 0.03 });
  },
};

// The Sky look's cues: breezes, a flute and wind chimes
const chime = (ac, freq, start, dur = 0.9, gain = 0.07) => {
  tone(ac, { freq, type: 'sine', start, dur, gain, attack: 0.003 });
  tone(ac, { freq: freq * 2, type: 'sine', start, dur: dur * 0.6, gain: gain * 0.3, attack: 0.003 });
  tone(ac, { freq: freq * 3.01, type: 'sine', start, dur: dur * 0.3, gain: gain * 0.12, attack: 0.003 });
};
const breeze = (ac, start, dur, gain = 0.1, up = true) => noise(ac, { start, dur, gain, from: up ? 900 : 1800, to: up ? 1800 : 900, q: 0.6 });
const flute = (ac, freq, start, dur, gain = 0.07, to = null) => {
  tone(ac, { freq, to, type: 'sine', start, dur, gain, attack: 0.025 });
  noise(ac, { start, dur: Math.min(dur, 0.08), gain: gain * 0.25, from: 1500, to: 1000, q: 0.8 }); // a breath
};
const SKY = {
  slide: (ac) => {
    breeze(ac, 0, 0.3, 0.14);
    breeze(ac, 0.12, 0.25, 0.08, false);
  },
  swap: (ac) => {
    breeze(ac, 0, 0.1, 0.12);
    breeze(ac, 0.09, 0.1, 0.12, false);
  },
  nudge: (ac) => flute(ac, 880, 0, 0.14),
  nudgeDown: (ac) => flute(ac, 740, 0, 0.14),
  // a breeze, a bird, a chime
  draw: (ac) => {
    breeze(ac, 0, 0.25, 0.1);
    tone(ac, { freq: 1800, to: 2600, type: 'sine', start: 0.2, dur: 0.06, gain: 0.06 });
    tone(ac, { freq: 2400, to: 1900, type: 'sine', start: 0.28, dur: 0.08, gain: 0.06 });
    chime(ac, 1568, 0.36, 0.7, 0.06);
  },
  boggle: (ac) => {
    breeze(ac, 0, 0.5, 0.16);
    [1046, 1319, 1760].forEach((f, i) => chime(ac, f, 0.3 + i * 0.1, 0.7, 0.05));
  },
  // wind chimes
  lock: (ac) => {
    [[1046, 0], [1319, 0.06], [1568, 0.15], [2093, 0.27]].forEach(([f, t]) => chime(ac, f, t, 0.9, 0.06));
  },
  wild: (ac) => {
    [880, 1175, 1480, 1760, 2349].forEach((f, i) => chime(ac, f, i * 0.05, 0.7, 0.05));
  },
  fanfare: (ac) => {
    breeze(ac, 0, 0.6, 0.08);
    [784, 1046, 1319, 1568, 2093].forEach((f, i) => chime(ac, f, i * 0.13, 1, 0.07));
  },
  win: (ac) => {
    [1319, 1568, 1976, 2637].forEach((f, i) => chime(ac, f, i * 0.09, 0.8, 0.06));
  },
  fail: (ac) => {
    flute(ac, 660, 0, 0.6, 0.08, 330);
    breeze(ac, 0.1, 0.4, 0.06, false);
  },
  undo: (ac) => breeze(ac, 0, 0.18, 0.1, false),
  tap: (ac) => tone(ac, { freq: 1400, type: 'sine', dur: 0.02, gain: 0.03 }),
  // a hollow thud
  buzz: (ac) => {
    tone(ac, { freq: 160, to: 110, type: 'sine', dur: 0.15, gain: 0.08 });
    noise(ac, { dur: 0.08, gain: 0.06, from: 500, to: 200, q: 1 });
  },
};

const STYLES = { neon: NEON, playful: NEON, candy: CANDY, sky: SKY, chrome: CHROME, ink: INK };
let style = 'plain';
/** A look's own cues by name (neon, candy, sky, chrome, ink; 'playful' is neon's old name); 'plain' is the usual set. */
export function setSoundStyle(s) {
  style = STYLES[s] ? s : 'plain';
}

/** Play a named cue; silently does nothing when sound is off or unavailable. */
export function play(name) {
  if (!enabled) return;
  const cue = (STYLES[style] && STYLES[style][name]) || CUES[name];
  if (!cue) return;
  try {
    const ac = audio();
    if (ac) cue(ac);
  } catch {
    // audio is best-effort
  }
}
