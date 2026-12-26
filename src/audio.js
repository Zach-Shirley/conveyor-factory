// Tiny synthesized sounds. Muted state is stored per game id.
import { GAME_ID } from './data.js';
const KEY = GAME_ID + '.muted';
let ctx = null, master = null;
export let muted = false;
try { muted = localStorage.getItem(KEY) === '1'; } catch { /* storage blocked */ }

export function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.35; master.connect(ctx.destination);
  } catch { ctx = null; }
}
export function setMuted(m) { muted = m; try { localStorage.setItem(KEY, m ? '1' : '0'); } catch { /* storage blocked */ } }

function tone(f, dur, type = 'sine', vol = 0.3, slide = 0, delay = 0) {
  if (muted || !ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
let lastSale = 0;
export const sfx = {
  place: () => tone(320, 0.07, 'square', 0.12, 120),
  belt: () => tone(520, 0.04, 'triangle', 0.08),
  remove: () => tone(260, 0.1, 'sawtooth', 0.08, -140),
  rotate: () => tone(700, 0.04, 'triangle', 0.08),
  bad: () => tone(140, 0.14, 'square', 0.1),
  sale: () => { if (!ctx) return; const n = ctx.currentTime; if (n - lastSale < 0.09) return; lastSale = n; tone(1200 + Math.random() * 200, 0.03, 'sine', 0.04); },
  buy: () => { tone(523, 0.08, 'triangle', 0.2); tone(784, 0.12, 'triangle', 0.2, 0, 0.07); },
  contract: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'triangle', 0.22, 0, i * 0.09)); },
  ach: () => { tone(880, 0.1, 'sine', 0.18); tone(1320, 0.16, 'sine', 0.16, 0, 0.08); },
  click: () => tone(900, 0.025, 'triangle', 0.06),
};
