// Pure simulation: no DOM. Runs in the browser and in node (tests, balance bot).
import {
  ITEMS, RECIPES, MACHINES, TECH, TECH_BY_ID, MAP_W, MAP_H, MAP_SIZES, PATCHES,
  ACHIEVEMENTS, CONTRACTS, contractAt, machineCost, BIOMES,
} from './data.js';
import { overdriveLeft, OVERDRIVE, rushTick, rushSold, cleanRush } from './rush.js';

export const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
export const SAVE_VERSION = 1;
const GAP = 0.25;            // min spacing of items on a belt (4 per tile)
const BASE_BELT = 1.0;       // tiles per second
const BASE_EXT = 0.5;        // ore per second
const BRIDGE_RANGE = 5;      // partner up to 5 tiles ahead (4 tiles in between)
export const HUB_R = 1;      // hub covers centre ±1 (3×3)

// ---------- RNG ----------
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// ---------- state ----------
export function newState(seed = (Math.random() * 1e9) | 0, biome = 'plains') {
  return {
    v: SAVE_VERSION, seed, biome: BIOMES[biome] ? biome : 'plains', cash: 60, earned: 0, time: 0,
    tier: 0, mapI: 0, ci: 0, cp: {}, tech: {},
    b: [],                    // buildings: [type, x, y, d, extra]
    stats: { delivered: 0, byItem: {}, made: {} },
    ach: {}, tut: 0, tips: {}, lastRecipe: {}, rates: {}, rateCash: 0,
    rush: null,               // rush orders, see rush.js
    savedAt: Date.now(), paused: false,
  };
}

// Patch map from seed: deterministic, so saves only need the seed.
export function buildOre(seed, biome = 'plains') {
  const ore = new Array(MAP_W * MAP_H).fill(null);
  const r = rng(seed * 7 + 13);
  const cx = MAP_W >> 1, cy = MAP_H >> 1;
  const turn = biome === 'canyon';
  for (const [ax, ay, arad, type] of PATCHES) {
    const dx = turn ? -ay : ax, dy = turn ? ax : ay, rad = turn ? arad * 1.18 + 0.15 : arad;
    const px = cx + dx + Math.round((r() - 0.5) * 1.2), py = cy + dy + Math.round((r() - 0.5) * 1.2);
    const R = Math.ceil(rad + 1);
    for (let y = py - R; y <= py + R; y++) for (let x = px - R; x <= px + R; x++) {
      if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) continue;
      if (Math.abs(x - cx) <= HUB_R + 1 && Math.abs(y - cy) <= HUB_R + 1) continue;
      const d = Math.hypot(x - px, y - py) + (r() - 0.5) * 0.9;
      if (d <= rad) ore[y * MAP_W + x] = type;
    }
  }
  return ore;
}

// Canyon rock: short ridges (random walks) kept off ore, off the hub's ring, and thin near the
// start so the first land stays easy. Nothing can be built on rock; bridges fly over it.
export function buildRock(seed, biome, ore) {
  if (biome !== 'canyon') return null;
  const rock = new Uint8Array(MAP_W * MAP_H);
  const r = rng(seed * 31 + 7);
  const cx = MAP_W >> 1, cy = MAP_H >> 1;
  const ok = (x, y) => x >= 0 && y >= 0 && x < MAP_W && y < MAP_H && !ore[y * MAP_W + x]
    && Math.max(Math.abs(x - cx), Math.abs(y - cy)) >= 4
    && !(ore[y * MAP_W + x + 1] && ore[y * MAP_W + x - 1]);
  for (let n = 0; n < 46; n++) {
    let x = Math.floor(r() * MAP_W), y = Math.floor(r() * MAP_H);
    const far = Math.max(Math.abs(x - cx), Math.abs(y - cy));
    if (far < 5) continue;
    let d = Math.floor(r() * 4);
    const len = far < 8 ? 2 + Math.floor(r() * 2) : 3 + Math.floor(r() * 5);
    for (let k = 0; k < len; k++) {
      if (ok(x, y)) rock[y * MAP_W + x] = 1;
      if (r() < 0.3) d = (d + (r() < 0.5 ? 1 : 3)) % 4;
      x += DX[d]; y += DY[d];
    }
  }
  return rock;
}
export function rockAt(w, x, y) {
  return !!(w.rock && x >= 0 && y >= 0 && x < MAP_W && y < MAP_H && w.rock[y * MAP_W + x]);
}

export function unlockedBounds(mapI) {
  const s = MAP_SIZES[mapI];
  const x0 = (MAP_W >> 1) - (s >> 1), y0 = (MAP_H >> 1) - (s >> 1);
  return { x0, y0, x1: x0 + s - 1, y1: y0 + s - 1 };
}

// ---------- world (runtime) ----------
export function makeWorld(state) {
  const w = {
    s: state, grid: new Array(MAP_W * MAP_H).fill(null), ore: buildOre(state.seed, state.biome),
    list: [], events: [], fx: null, t0: state.time, buckets: [], bucketT: -1, achT: 0, counts: {},
  };
  w.rock = buildRock(state.seed, state.biome, w.ore);
  const cx = MAP_W >> 1, cy = MAP_H >> 1;
  w.hub = { t: 'hub', x: cx - HUB_R, y: cy - HUB_R, d: 0 };
  for (let y = -HUB_R; y <= HUB_R; y++) for (let x = -HUB_R; x <= HUB_R; x++) w.grid[(cy + y) * MAP_W + cx + x] = w.hub;
  for (const rec of state.b) {
    const [t, x, y, d, ex] = rec;
    if (!MACHINES[t]) continue;
    const m = mk(t, x, y, d);
    if (ex) restoreExtra(m, ex);
    if (!w.grid[y * MAP_W + x]) { w.grid[y * MAP_W + x] = m; w.list.push(m); }
  }
  recalc(w);
  const sr = {};
  let sn = 0;
  for (const [i, r] of Object.entries(state.rates || {})) if (ITEMS[i] && r > 0) { sr[i] = r; sn += r; }
  w.seed = { items: sr, n: sn, cash: +state.rateCash || 0 };
  settleContract(w);
  return w;
}

function mk(t, x, y, d) {
  const m = { t, x, y, d, out: [], prog: 0, warn: 0 };
  if (t === 'belt') m.items = [];
  else if (t === 'splitter' || t === 'sorter') { m.buf = []; m.rr = 0; if (t === 'sorter') m.f = null; }
  else if (t === 'bridge') { m.buf = []; m.fly = []; }
  else if (t !== 'extractor') { m.inb = {}; m.r = null; m.busy = false; m.pass = []; }
  return m;
}

function restoreExtra(m, ex) {
  if (ex.r !== undefined && m.inb) m.r = ex.r;
  if (ex.f !== undefined && m.t === 'sorter') m.f = ex.f;
  if (ex.items && m.items) m.items = ex.items.map(([i, p]) => ({ i, p })).filter(o => ITEMS[o.i]);
  if (ex.inb && m.inb) m.inb = ex.inb;
  if (ex.out) m.out = ex.out.filter(i => ITEMS[i]);
  if (ex.buf && m.buf) m.buf = ex.buf.filter(i => ITEMS[i]);
  if (ex.prog) m.prog = ex.prog;
  if (ex.busy && m.inb) m.busy = true;
}

export function serialize(w) {
  const s = w.s;
  s.b = w.list.map(m => {
    const ex = {};
    if (m.inb) { ex.r = m.r; if (Object.keys(m.inb).length) ex.inb = m.inb; if (m.busy) ex.busy = 1; }
    if (m.t === 'sorter') ex.f = m.f;
    if (m.items && m.items.length) ex.items = m.items.map(o => [o.i, +o.p.toFixed(3)]);
    if (m.out.length || (m.pass && m.pass.length)) ex.out = m.out.concat(m.pass || []);
    if (m.buf && m.buf.length) ex.buf = m.buf;
    if (m.fly && m.fly.length) ex.buf = (ex.buf || []).concat(m.fly.map(f => f.i));
    if (m.prog) ex.prog = +m.prog.toFixed(3);
    return Object.keys(ex).length ? [m.t, m.x, m.y, m.d, ex] : [m.t, m.x, m.y, m.d];
  });
  s.savedAt = Date.now();
  return JSON.stringify(s);
}

// Older saves: fill any missing fields with defaults.
export function migrate(raw) {
  const base = newState(raw.seed || 1);
  const s = Object.assign(base, raw);
  s.stats = Object.assign({ delivered: 0, byItem: {}, made: {} }, raw.stats || {});
  for (const k of ['cp', 'tech', 'ach', 'lastRecipe', 'rates', 'tips']) if (!s[k] || typeof s[k] !== 'object') s[k] = {};
  if (!Array.isArray(s.b)) s.b = [];
  if (!BIOMES[s.biome]) s.biome = 'plains';
  // Contract rewards can move between versions: grant every tier and land step already earned.
  for (let i = 0; i < Math.min(s.ci | 0, CONTRACTS.length); i++) {
    const c = CONTRACTS[i];
    if (c.tier) s.tier = Math.max(s.tier | 0, c.tier);
    if (c.map) s.mapI = Math.max(s.mapI | 0, c.map);
    if (c.grant) for (const t of c.grant) s.tech[t] = 1;
  }
  s.mapI = Math.min(Math.max(0, s.mapI | 0), MAP_SIZES.length - 1);
  s.rush = cleanRush(s.rush);
  s.v = SAVE_VERSION;
  return s;
}

// ---------- effects ----------
export function computeFx(state) {
  const fx = { belt: 1, ext: 1, mach: 1, market: 1, offH: 2, offE: 0.4 };
  for (const t of TECH) if (state.tech[t.id] && t.fx) for (const [k, v] of Object.entries(t.fx)) fx[k] = Math.max(fx[k], v);
  return fx;
}

export function recalc(w) {
  w.fx = computeFx(w.s);
  w.fxBase = { ...w.fx };
  if (overdriveLeft(w) > 0) for (const k of ['belt', 'ext', 'mach']) w.fx[k] *= OVERDRIVE;
  w.beltSpeed = BASE_BELT * w.fx.belt;
  w.counts = {};
  for (const m of w.list) w.counts[m.t] = (w.counts[m.t] || 0) + 1;
  // Belt curves: a belt fed only from one side (nothing behind) draws and loads as a curve.
  for (const m of w.list) {
    if (m.t === 'belt') {
      m.curve = -1;
      const back = at(w, m.x - DX[m.d], m.y - DY[m.d]);
      if (!(back && feeds(back, m))) {
        let side = -1, n = 0;
        for (const sd of [(m.d + 1) & 3, (m.d + 3) & 3]) {
          const nb = at(w, m.x - DX[sd], m.y - DY[sd]);
          if (nb && feeds(nb, m)) { side = sd; n++; }
        }
        if (n === 1) m.curve = side;
      }
    } else if (m.t === 'bridge') {
      m.partner = null;
      for (let k = 1; k <= BRIDGE_RANGE; k++) {
        const o = at(w, m.x + DX[m.d] * k, m.y + DY[m.d] * k);
        if (o && o.t === 'bridge' && o.d === m.d) { if (k >= 2) m.partner = o; break; }
      }
      m.dist = m.partner ? Math.abs(m.partner.x - m.x) + Math.abs(m.partner.y - m.y) : 0;
    }
  }
}

// Does building a push items into tile of b?
function feeds(a, b) {
  if (a.t === 'hub') return false;
  const dirs = (a.t === 'splitter') ? [a.d, (a.d + 1) & 3, (a.d + 3) & 3]
    : (a.t === 'sorter') ? [a.d, (a.d + 3) & 3]
    : (a.t === 'bridge' && a.partner) ? [] : [a.d];
  for (const d of dirs) if (a.x + DX[d] === b.x && a.y + DY[d] === b.y) return true;
  return false;
}

export function at(w, x, y) {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return null;
  return w.grid[y * MAP_W + x];
}
export function oreAt(w, x, y) {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return null;
  return w.ore[y * MAP_W + x];
}
export function inBounds(w, x, y) {
  const b = unlockedBounds(w.s.mapI);
  return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
}

export function toolUnlocked(w, t) {
  const tech = MACHINES[t].tech;
  return !tech || !!w.s.tech[tech];
}

export function costOf(w, t) { return machineCost(t, w.counts[t] || 0); }

// Returns '' if ok, else a short reason.
export function canPlace(w, t, x, y) {
  if (!MACHINES[t]) return 'Unknown';
  if (!toolUnlocked(w, t)) return 'Locked — buy it in Tech';
  if (!inBounds(w, x, y)) return 'Outside your land';
  if (at(w, x, y)) return 'Occupied';
  if (rockAt(w, x, y)) return w.s.tech.bridge ? 'Rock — bridge over it' : 'Rock — belt around it (Bridges hop it later)';
  if (t === 'extractor' && !oreAt(w, x, y)) return 'Extractors go on ore';
  if (w.s.cash < costOf(w, t)) return 'Not enough cash';
  return '';
}

export function place(w, t, x, y, d) {
  const why = canPlace(w, t, x, y);
  if (why) return why;
  const cost = costOf(w, t);
  w.s.cash -= cost;
  const m = mk(t, x, y, d & 3);
  m.paid = cost;
  if (m.inb) m.r = defaultRecipe(w, t);
  w.grid[y * MAP_W + x] = m;
  w.list.push(m);
  recalc(w);
  w.events.push({ e: 'place', t });
  return '';
}

export function defaultRecipe(w, t) {
  if (t === 'smelter') return null; // smelters pick from input
  const last = w.s.lastRecipe[t];
  const lastOk = last && RECIPES[last] && RECIPES[last].machine === t && recipeOpen(w, last);
  // Keep the last recipe while it still feeds the current contract; otherwise offer what the contract wants.
  const used = contractTree(w);
  if (lastOk && (!used.size || used.has(last))) return last;
  const list = recipesFor(w, t);
  const direct = contractAt(w.s.ci).needs;
  const want = list.find(k => direct[k]) || list.find(k => used.has(k));
  return want || (lastOk ? last : list.length ? list[0] : null);
}
// Every item the current contract needs, and everything that goes into those.
function contractTree(w) {
  const out = new Set(), todo = Object.keys(contractAt(w.s.ci).needs);
  while (todo.length) { const i = todo.pop(); if (out.has(i)) continue; out.add(i); const r = RECIPES[i]; if (r && r.in) todo.push(...Object.keys(r.in)); }
  return out;
}

export function recipesFor(w, t) {
  return Object.keys(RECIPES).filter(k => RECIPES[k].machine === t && recipeOpen(w, k));
}
export function recipeOpen(w, k) { return w.s.tier >= RECIPES[k].tier; }

export function setRecipe(w, m, r) {
  if (!m.inb) return;
  if (m.r === r) return;
  // Return buffered parts as cash so nothing is lost silently.
  let refund = 0;
  for (const [i, n] of Object.entries(m.inb)) refund += n * ITEMS[i].value;
  for (const i of m.out) refund += ITEMS[i].value;
  m.inb = {}; m.out = []; m.busy = false; m.prog = 0;
  m.r = r;
  w.s.cash += refund;
  w.s.lastRecipe[m.t] = r;
}

export function remove(w, x, y) {
  const m = at(w, x, y);
  if (!m || m.t === 'hub') return false;
  w.grid[y * MAP_W + x] = null;
  w.list.splice(w.list.indexOf(m), 1);
  recalc(w);
  // Full refund of the current price (extractors refund what the last one cost).
  w.s.cash += costOf(w, m.t);
  w.events.push({ e: 'remove', t: m.t });
  return true;
}

// Put a machine where a belt is, facing the way the belt ran. Returns '' if ok, else the reason (and the belt stays).
export function replaceBelt(w, t, x, y) {
  const d = at(w, x, y).d;
  remove(w, x, y);
  const why = place(w, t, x, y, d);
  if (why) place(w, 'belt', x, y, d);
  return why;
}

export function rotate(w, x, y, dir) {
  const m = at(w, x, y);
  if (!m || m.t === 'hub') return false;
  m.d = dir === undefined ? (m.d + 1) & 3 : dir & 3;
  recalc(w);
  return true;
}

// ---------- item transfer ----------
// Try to hand `item` to the building at (x,y), moving in direction `dir`.
function give(w, x, y, item, dir) {
  const t = at(w, x, y);
  if (!t) return false;
  return accept(w, t, item, dir);
}

function accept(w, t, item, dir) {
  switch (t.t) {
    case 'hub': sell(w, item); return true;
    case 'belt': return beltAccept(t, item, dir, w.s.time);
    case 'splitter': case 'sorter':
      if (dir !== t.d || t.buf.length >= 2) return false;
      t.buf.push(item); return true;
    case 'bridge':
      if (dir === ((t.d + 2) & 3) || t.buf.length >= 4) return false;
      // an exit bridge with a hop waiting to land keeps room for it, so a belt feeding it too can't starve the hop
      if (t.hopWait && t.buf.length >= 2) return false;
      t.buf.push(item); return true;
    case 'extractor': return false;
    default: return machineAccept(w, t, item, dir);
  }
}

function beltAccept(b, item, dir, now) {
  if (dir === ((b.d + 2) & 3)) return false;
  const its = b.items;
  if (dir === b.d || dir === b.curve) {
    // a side feed that was just turned away gets the next gap (zipper merge), so it can't starve
    if (b.sideWait !== undefined && now - b.sideWait < 0.15) return false;
    if (its.length && its[its.length - 1].p < GAP) return false;
    its.push({ i: item, p: 0 });
    return true;
  }
  // side-load at the middle
  for (const o of its) if (Math.abs(o.p - 0.5) < GAP) { b.sideWait = now; return false; }
  b.sideWait = undefined;
  let k = 0;
  while (k < its.length && its[k].p > 0.5) k++;
  its.splice(k, 0, { i: item, p: 0.5 });
  return true;
}

// Parts a machine can't use (not in its recipe) pass straight through to its output. A part
// whose slot is full waits, as usual, unless it is holding up different parts further back on
// the same belt: then it passes too, so a mixed belt never jams.
const PASS_CAP = 2;
function passThrough(m, item) {
  if (m.pass.length >= PASS_CAP) return false;
  m.pass.push(item);
  return true;
}
// Is `item` (whose slot is full) holding up something else on the belt behind it? Walks up to
// 8 tiles back. Anything different counts: a part the machine still needs, or one it would
// pass on. A belt carrying only this one item just waits, as usual.
function blocksOthers(w, m, rec, item, dir) {
  const other = (i) => { if (i === item) return false; const k = rec.in[i]; return !k || (m.inb[i] || 0) < k * 2; };
  // Walk back up the feed: belts, and through bridges, splitters and sorters (their buffers count too).
  let b = at(w, m.x - DX[dir], m.y - DY[dir]);
  for (let n = 0; n < 10 && b; n++) {
    let from;
    if (b.t === 'belt') {
      for (const o of b.items) if (other(o.i)) return true;
      from = b.curve >= 0 ? b.curve : b.d;
    } else if (b.t === 'bridge') {
      for (const i of b.buf) if (other(i)) return true;
      for (const f of b.fly) if (other(f.i)) return true;
      // an exit bridge: hop back to the entrance that throws to it
      let src = null;
      for (let k = 2; k <= BRIDGE_RANGE && !src; k++) {
        const o = at(w, b.x - DX[b.d] * k, b.y - DY[b.d] * k);
        if (o && o.t === 'bridge' && o.partner === b) src = o;
      }
      if (src) { for (const i of src.buf) if (other(i)) return true; for (const f of src.fly) if (other(f.i)) return true; b = src; }
      from = b.d;
    } else if (b.t === 'splitter' || b.t === 'sorter') {
      for (const i of b.buf) if (other(i)) return true;
      from = b.d;
    } else return false;
    b = feederOf(w, b, from);
  }
  return false;
}
// What feeds node b: the tile straight behind (moving in `from`), or else a side neighbour aimed at it
// (a bridge entrance or sorter fed from the side).
const FEEDS = { belt: 1, bridge: 1, splitter: 1, sorter: 1 };
function feederOf(w, b, from) {
  const p = at(w, b.x - DX[from], b.y - DY[from]);
  if (p && FEEDS[p.t] && p.d === from) return p;
  if (b.t === 'belt') return null;
  for (let k = 0; k < 4; k++) {
    if (k === b.d || k === ((from + 2) & 3)) continue;
    const q = at(w, b.x + DX[k], b.y + DY[k]);
    if (q && FEEDS[q.t] && q.d === ((k + 2) & 3)) return q;
  }
  return null;
}
function machineAccept(w, m, item, dir) {
  if (dir === ((m.d + 2) & 3)) return false; // not through its output face
  let r = m.r;
  if (m.t === 'smelter') {
    const want = smelterRecipeFor(item);
    if (!want || !recipeOpen(w, want)) return passThrough(m, item);
    if (r !== want) {
      if (m.busy || m.out.length || Object.keys(m.inb).some(k => m.inb[k] > 0)) return false;
      m.r = r = want; m.inb = {};
    }
  }
  if (!r) { warn(w, m, 1); return passThrough(m, item); }
  const rec = RECIPES[r];
  const need = rec.in[item];
  if (!need) return passThrough(m, item);
  const have = m.inb[item] || 0;
  if (have >= need * 2) return blocksOthers(w, m, rec, item, dir) && passThrough(m, item);
  m.inb[item] = have + 1;
  return true;
}

function warn(w, m, code) { m.warn = code; m.warnT = w.s.time; }

const SMELT = {};
for (const [k, r] of Object.entries(RECIPES)) if (r.machine === 'smelter') SMELT[Object.keys(r.in)[0]] = k;
function smelterRecipeFor(item) { return SMELT[item] || null; }

// ---------- selling / contracts ----------
export function itemPrice(w, item) { return ITEMS[item].value * w.fx.market; }

function sell(w, item) {
  const s = w.s;
  const v = itemPrice(w, item);
  s.cash += v; s.earned += v;
  s.stats.delivered++;
  s.stats.byItem[item] = (s.stats.byItem[item] || 0) + 1;
  const b = bucket(w);
  b.cash += v; b.n++; b.items[item] = (b.items[item] || 0) + 1;
  progressContract(w, item, 1);
  const j = rushSold(w, item);
  if (j) { if (j.od) recalc(w); w.events.push({ e: 'rush', k: 'done', job: j }); }
}

export function progressContract(w, item, n) {
  const s = w.s;
  const c = contractAt(s.ci);
  const need = c.needs[item];
  if (!need) return;
  const cur = s.cp[item] || 0;
  if (cur >= need) return;
  s.cp[item] = Math.min(need, cur + n);
  for (const [i, k] of Object.entries(c.needs)) if ((s.cp[i] || 0) < k) return;
  completeContract(w);
}

// A save may already meet the current contract (e.g. its target was lowered in an update): pay it out.
export function settleContract(w) {
  for (let guard = 0; guard < 5; guard++) {
    const c = contractAt(w.s.ci);
    if (!Object.entries(c.needs).every(([i, n]) => (w.s.cp[i] || 0) >= n)) return;
    completeContract(w);
  }
}

function completeContract(w) {
  const s = w.s;
  const c = contractAt(s.ci);
  s.cash += c.reward; s.earned += c.reward;
  if (c.tier) s.tier = Math.max(s.tier, c.tier);
  if (c.map) s.mapI = Math.max(s.mapI, c.map);
  if (c.grant) { for (const t of c.grant) s.tech[t] = 1; recalc(w); }
  w.events.push({ e: 'contract', idx: s.ci, c });
  s.ci++; s.cp = {}; s.cAt = s.time;   // when this contract began (game time), for the "slow going" hint
}

function bucket(w) {
  const sec = Math.floor(w.s.time);
  if (sec !== w.bucketT) {
    w.bucketT = sec;
    w.buckets.push({ t: sec, cash: 0, n: 0, items: {} });
    while (w.buckets.length > 61) w.buckets.shift();
  }
  return w.buckets[w.buckets.length - 1];
}

// Recent throughput over the last ~30 s of sim time.
export function rates(w, span = 30) {
  const nowS = Math.floor(w.s.time);
  let cash = 0, n = 0; const items = {};
  const from = nowS - span;
  for (const b of w.buckets) {
    if (b.t < from || b.t >= nowS) continue;
    cash += b.cash; n += b.n;
    for (const [i, k] of Object.entries(b.items)) items[i] = (items[i] || 0) + k;
  }
  const ran = nowS - Math.floor(w.t0);
  const per = {};
  const seed = w.seed;
  if (ran < span && seed && seed.n > 0) {
    // Just loaded: blend the rate saved last session with what this session has measured so far.
    const old = span - ran;
    for (const [i, k] of Object.entries(items)) per[i] = k / span;
    for (const [i, r] of Object.entries(seed.items)) per[i] = (per[i] || 0) + r * old / span;
    return { cash: (cash + seed.cash * old) / span, n: (n + seed.n * old) / span, items: per };
  }
  // Average over the whole window, or over the time this world has run if shorter (min 10 s).
  const secs = Math.max(10, Math.min(span, ran));
  for (const [i, k] of Object.entries(items)) per[i] = k / secs;
  return { cash: cash / secs, n: n / secs, items: per };
}

// ---------- step ----------
export function step(w, dt) {
  const s = w.s;
  s.time += dt;
  const ms = w.fx.mach, es = BASE_EXT * w.fx.ext, bs = w.beltSpeed;
  const list = w.list;
  for (let k = 0; k < list.length; k++) {
    const m = list[k];
    switch (m.t) {
      case 'belt': stepBelt(w, m, bs * dt); break;
      case 'extractor': {
        if (m.out.length < 2) {
          m.prog += es * dt;
          if (m.prog >= 1) {
            const o = w.ore[m.y * MAP_W + m.x];
            if (o) { m.out.push(o); m.prog -= 1; } else m.prog = 0;
          }
        }
        pushOut(w, m);
        break;
      }
      case 'splitter': {
        if (m.buf.length) {
          const order = [(m.d + 3) & 3, m.d, (m.d + 1) & 3];
          for (let j = 0; j < 3; j++) {
            const d = order[(m.rr + j) % 3];
            if (give(w, m.x + DX[d], m.y + DY[d], m.buf[0], d)) { m.buf.shift(); m.rr = (m.rr + j + 1) % 3; break; }
          }
        }
        break;
      }
      case 'sorter': {
        if (m.buf.length) {
          const d = (m.f && m.buf[0] === m.f) ? (m.d + 3) & 3 : m.d;
          if (give(w, m.x + DX[d], m.y + DY[d], m.buf[0], d)) m.buf.shift();
        }
        break;
      }
      case 'bridge': {
        if (m.partner) {
          if (m.buf.length && m.fly.length < 4) {
            const last = m.fly[m.fly.length - 1];
            if (!last || last.t <= m.dist / bs - GAP / bs) m.fly.push({ i: m.buf.shift(), t: m.dist / bs });
          }
          for (const f of m.fly) f.t -= dt;
          if (m.fly.length && m.fly[0].t <= 0) {
            if (m.partner.buf.length < 4) { m.partner.buf.push(m.fly.shift().i); m.partner.hopWait = false; }
            else m.partner.hopWait = true;
          }
        } else if (m.buf.length) {
          m.prog += bs * dt * 4;
          if (m.prog >= 1 && give(w, m.x + DX[m.d], m.y + DY[m.d], m.buf[0], m.d)) { m.buf.shift(); m.prog = 0; }
          if (m.prog > 1) m.prog = 1;
        }
        break;
      }
      default: stepMachine(w, m, ms * dt);
    }
  }
  w.achT += dt;
  if (w.achT >= 1) {
    w.achT = 0; checkAchievements(w);
    const k = rushTick(w, () => rates(w, 30).items);
    if (k) { if (k === 'odEnd') recalc(w); w.events.push({ e: 'rush', k }); }
  }
}

function stepBelt(w, b, adv) {
  const its = b.items;
  if (!its.length) return;
  let limit = 1;
  for (let k = 0; k < its.length; k++) {
    const o = its[k];
    o.p = Math.min(o.p + adv, limit);
    limit = o.p - GAP;
  }
  if (its[0].p >= 1) {
    if (give(w, b.x + DX[b.d], b.y + DY[b.d], its[0].i, b.d)) its.shift();
  }
}

function pushOut(w, m) {
  if (m.out.length && give(w, m.x + DX[m.d], m.y + DY[m.d], m.out[0], m.d)) m.out.shift();
  else if (m.pass && m.pass.length && give(w, m.x + DX[m.d], m.y + DY[m.d], m.pass[0], m.d)) m.pass.shift();
}

function stepMachine(w, m, adv) {
  const r = m.r && RECIPES[m.r];
  if (r) {
    if (!m.busy && m.out.length === 0) {
      let ok = true;
      for (const [i, n] of Object.entries(r.in)) if ((m.inb[i] || 0) < n) { ok = false; break; }
      if (ok) {
        for (const [i, n] of Object.entries(r.in)) m.inb[i] -= n;
        m.busy = true; m.prog = 0;
      }
    }
    if (m.busy) {
      m.prog += adv / r.time;
      if (m.prog >= 1) {
        m.busy = false; m.prog = 0;
        for (let k = 0; k < r.out; k++) m.out.push(m.r);
        const made = w.s.stats.made;
        made[m.r] = (made[m.r] || 0) + r.out;
      }
    }
  }
  pushOut(w, m);
}

// ---------- offline ----------
// Credits the factory's recent delivery rate for the time away, capped and at reduced efficiency.
export function applyOffline(w, seconds) {
  const s = w.s;
  if (s.paused || seconds < 30) return null;
  const fx = w.fx;
  const cap = fx.offH * 3600;
  const secs = Math.min(seconds, cap);
  const eff = fx.offE;
  let cash = 0, n = 0; const items = {};
  for (const [i, r] of Object.entries(s.rates || {})) {
    if (!ITEMS[i] || !(r > 0)) continue;
    const k = Math.floor(r * secs * eff);
    if (k <= 0) continue;
    items[i] = k; n += k;
  }
  if (!n) return { seconds, secs, cash: 0, n: 0, items, capped: seconds > cap, contracts: 0 };
  const before = s.ci;
  for (const [i, k] of Object.entries(items)) {
    const v = k * itemPrice(w, i);
    cash += v; s.cash += v; s.earned += v;
    s.stats.delivered += k; s.stats.byItem[i] = (s.stats.byItem[i] || 0) + k;
    // Contracts: feed progress, allowing several to complete in a row.
    let left = k, guard = 0;
    while (left > 0 && guard++ < 50) {
      const c = contractAt(s.ci);
      const need = c.needs[i];
      if (!need) break;
      const room = need - (s.cp[i] || 0);
      if (room <= 0) break;
      const use = Math.min(room, left);
      left -= use;
      progressContract(w, i, use);
    }
  }
  return { seconds, secs, cash, n, items, capped: seconds > cap, contracts: s.ci - before };
}

// Snapshot recent rates into the save, for offline credit next time.
export function snapshotRates(w) {
  if (w.s.time - w.t0 < 20) return;
  if (w.s.rush && w.s.rush.od) return;   // an overdrive must not set the pay for time away
  const r = rates(w, 30);   // same window the top bar shows
  w.s.rates = r.items;
  w.s.rateCash = r.cash;
}

// ---------- achievements ----------
export function checkAchievements(w) {
  const s = w.s, a = s.ach, made = s.stats.made;
  const got = (id, cond) => { if (cond && !a[id]) { a[id] = Date.now(); w.events.push({ e: 'ach', id }); } };
  got('first_sale', s.stats.delivered > 0);
  got('first_plate', (made.plate_iron || 0) + (made.plate_copper || 0) > 0);
  got('first_gear', made.gear > 0);
  got('first_circuit', made.circuit > 0);
  got('first_steel', made.steel > 0);
  got('first_motor', made.motor > 0);
  got('first_robot', made.robot_arm > 0);
  got('first_drone', made.drone > 0);
  got('first_sat', made.satellite > 0);
  got('first_quantum', made.quantum_chip > 0);
  got('first_station', made.station > 0);
  got('items_1k', s.stats.delivered >= 1000);
  got('items_100k', s.stats.delivered >= 100000);
  got('cash_1k', s.earned >= 1e3);
  got('cash_100k', s.earned >= 1e5);
  got('cash_10m', s.earned >= 1e7);
  got('cash_1b', s.earned >= 1e9);
  got('contracts_5', s.ci >= 5);
  got('contracts_10', s.ci >= 10);
  got('contracts_story', s.ci >= CONTRACTS.length);
  got('belts_100', (w.counts.belt || 0) >= 100);
  got('belts_500', (w.counts.belt || 0) >= 500);
  got('ext_20', (w.counts.extractor || 0) >= 20);
  got('splitter', (w.counts.splitter || 0) > 0);
  got('map_max', s.mapI >= MAP_SIZES.length - 1);
  const r = rates(w, 30);
  got('tput_60', r.n * 60 >= 60);
  got('tput_600', r.n * 60 >= 600);
  got('income_1k', r.cash >= 1000);
  got('tech_all', TECH.every(t => s.tech[t.id]));
}
export function markAch(w, id) {
  if (!w.s.ach[id]) { w.s.ach[id] = Date.now(); w.events.push({ e: 'ach', id }); }
}
export const ACH_COUNT = ACHIEVEMENTS.length;

// ---------- tech ----------
export function techState(w, t) {
  const s = w.s;
  if (s.tech[t.id]) return 'owned';
  if (s.tier < t.tier) return 'tier';
  if (t.req.some(r => !s.tech[r])) return 'req';
  if (s.cash < t.cost) return 'poor';
  return 'buy';
}
export function buyTech(w, id) {
  const t = TECH_BY_ID[id];
  if (!t || techState(w, t) !== 'buy') return false;
  w.s.cash -= t.cost;
  w.s.tech[id] = 1;
  recalc(w);
  w.events.push({ e: 'tech', id });
  return true;
}

// ---------- blueprints (copy / paste a block of machines) ----------
// A blueprint is { w, h, parts: [{ x, y, t, d, r?, f? }] } with x, y relative to its top-left.
export function captureBlueprint(w, ax, ay, bx, by) {
  const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), y0 = Math.min(ay, by), y1 = Math.max(ay, by);
  const parts = [];
  for (const m of w.list) {
    if (m.t === 'hub' || !MACHINES[m.t]) continue;
    if (m.x < x0 || m.x > x1 || m.y < y0 || m.y > y1) continue;
    const p = { x: m.x - x0, y: m.y - y0, t: m.t, d: m.d };
    if (m.inb && m.r) p.r = m.r;
    if (m.t === 'sorter' && m.f) p.f = m.f;
    parts.push(p);
  }
  if (!parts.length) return null;
  // trim to the machines' own bounds
  const mx = Math.min(...parts.map(p => p.x)), my = Math.min(...parts.map(p => p.y));
  for (const p of parts) { p.x -= mx; p.y -= my; }
  return { w: Math.max(...parts.map(p => p.x)) + 1, h: Math.max(...parts.map(p => p.y)) + 1, parts };
}

// Quarter turn clockwise.
export function rotateBlueprint(bp) {
  return {
    w: bp.h, h: bp.w,
    parts: bp.parts.map(p => ({ ...p, x: bp.h - 1 - p.y, y: p.x, d: (p.d + 1) & 3 })),
  };
}

// What pasting at (ax, ay) would do: each part marked ok/bad, plus the total cost of the ok ones.
export function planBlueprint(w, bp, ax, ay) {
  const counts = { ...w.counts };
  let cash = w.s.cash, cost = 0;
  const parts = bp.parts.map(p => {
    const x = ax + p.x, y = ay + p.y, t = p.t;
    let why = '';
    if (!MACHINES[t]) why = 'Unknown';
    else if (!toolUnlocked(w, t)) why = 'Locked';
    else if (!inBounds(w, x, y)) why = 'Outside your land';
    else if (at(w, x, y)) why = 'Occupied';
    else if (rockAt(w, x, y)) why = 'Rock';
    else if (t === 'extractor' && !oreAt(w, x, y)) why = 'Extractors go on ore';
    let c = 0;
    if (!why) {
      c = machineCost(t, counts[t] || 0);
      if (cash < c) why = 'Not enough cash';
      else { cash -= c; cost += c; counts[t] = (counts[t] || 0) + 1; }
    }
    return { x, y, t, d: p.d, why, cost: c };
  });
  return { parts, cost, ok: parts.filter(p => !p.why).length };
}

export function pasteBlueprint(w, bp, ax, ay) {
  let placed = 0, cost = 0;
  const skipped = {};
  for (const p of bp.parts) {
    const x = ax + p.x, y = ay + p.y;
    const c = MACHINES[p.t] ? costOf(w, p.t) : 0;
    const why = place(w, p.t, x, y, p.d);
    if (why) { skipped[why] = (skipped[why] || 0) + 1; continue; }
    placed++; cost += c;
    const m = at(w, x, y);
    if (p.r && m.inb && RECIPES[p.r] && RECIPES[p.r].machine === m.t && recipeOpen(w, p.r)) m.r = p.r;
    if (p.f && m.t === 'sorter' && ITEMS[p.f]) m.f = p.f;
  }
  if (placed) w.events.push({ e: 'paste', n: placed });
  return { placed, cost, skipped };
}
