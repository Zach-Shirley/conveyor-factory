// Real-layout player: plays the actual engine by placing tiles. It builds production modules
// (extractors, machines, routed belts) for the current contract, buys tech, and pays a time cost
// for every action, like a person would. Usage: node tools/bot.mjs [minutes] [seed] [actionScale]
import { ITEMS, RECIPES, MACHINES, TECH, MAP_W, MAP_H, contractAt } from '../src/data.js';
import * as S from '../src/sim.js';
import { takeRush, skipRush } from '../src/rush.js';

const MINUTES = +(process.argv[2] || 30), SEED = +(process.argv[3] || 12345), ACT = +(process.argv[4] || 1);
const T_MACHINE = 3 * ACT, T_BELT = 0.35 * ACT, T_THINK = 8 * ACT; // seconds of player time
const w = S.makeWorld(S.newState(SEED, process.env.BIOME || 'plains'));
const s = w.s;
const C = MAP_W >> 1;
let busy = 0, modules = 0, failed = 0;
const log = [];
const hubNet = new Set();             // belt keys that lead to the hub
const feed = new Map();               // machine key -> Map(item -> Set of belt keys)
const key = (x, y) => y * MAP_W + x;
const free = (x, y) => S.inBounds(w, x, y) && !S.at(w, x, y) && !S.rockAt(w, x, y);

// ---------- routing ----------
// Dijkstra over free tiles from `start`, to a tile whose neighbour accepts (by `goal`).
// With the Bridge owned it may also hop 2–5 tiles in a straight line (entrance + exit bridge).
// Returns [{x,y,d,t}] pieces to place (empty if start's neighbour is directly a goal), or null.
function route(start, inDir, goal) {
  if (goal(start.x, start.y, inDir, true)) return [];   // producer's front is directly a goal
  if (!free(start.x, start.y)) return null;
  const canBridge = !!s.tech.bridge;
  const nk = (x, y, fd) => key(x, y) * 5 + fd + 1;      // fd = forced direction at a bridge exit, else -1
  const dist = new Map(), prev = new Map();
  const q = [[0, start.x, start.y, -1]];
  dist.set(nk(start.x, start.y, -1), 0);
  const build = (x, y, fd, d) => {
    // walk back: each node's piece points to the next node
    const path = [{ x, y, d, t: fd >= 0 ? 'bridge' : 'belt' }];
    let k = nk(x, y, fd);
    while (prev.has(k)) {
      const p = prev.get(k);
      path.unshift({ x: p.x, y: p.y, d: p.d, t: (p.jump || p.fd >= 0) ? 'bridge' : 'belt' });
      k = nk(p.x, p.y, p.fd);
    }
    const seen = new Set();
    for (const p of path) { const kk = key(p.x, p.y); if (seen.has(kk)) return null; seen.add(kk); }
    return bridgesValid(path) ? path : null;
  };
  while (q.length) {
    q.sort((a, b) => a[0] - b[0]);
    const [c, x, y, fd] = q.shift();
    if (c > dist.get(nk(x, y, fd))) continue;
    if (c > 250) break;
    for (let d = 0; d < 4; d++) {
      if (fd >= 0 && d !== fd) continue;
      // no reversing into where items come from at the first tile
      if (x === start.x && y === start.y && d === ((inDir + 2) & 3)) continue;
      const nx = x + S.DX[d], ny = y + S.DY[d];
      if (goal(nx, ny, d, false)) { const p = build(x, y, fd, d); if (p) return p; continue; }
      const push = (cost, tx, ty, tfd, jump) => {
        const k2 = nk(tx, ty, tfd);
        if (!dist.has(k2) || cost < dist.get(k2)) { dist.set(k2, cost); prev.set(k2, { x, y, d, fd, jump }); q.push([cost, tx, ty, tfd]); }
      };
      if (free(nx, ny)) push(c + 1 + (S.oreAt(w, nx, ny) ? 4 : 0) + nearHubPenalty(nx, ny), nx, ny, -1, false);
      // hop: this tile becomes an entrance bridge, landing 2–5 tiles ahead becomes the exit
      if (canBridge && fd < 0) {
        let blocked = false;
        for (let k = 1; k <= 5; k++) {
          const lx = x + S.DX[d] * k, ly = y + S.DY[d] * k;
          if (!S.inBounds(w, lx, ly)) break;
          if (k >= 2 && blocked && free(lx, ly)) { push(c + k + 8, lx, ly, d, true); break; }
          if (!free(lx, ly)) blocked = true;
        }
      }
    }
  }
  return null;
}
// Every bridge we add must pair exactly as intended, and not re-pair existing bridges.
function bridgesValid(path) {
  const mine = new Map(path.filter(p => p.t === 'bridge').map(p => [key(p.x, p.y), p]));
  if (!mine.size) return true;
  const bridgeAt = (x, y, d) => { const p = mine.get(key(x, y)); if (p) return p.d === d ? p : null; const m = S.at(w, x, y); return m && m.t === 'bridge' && m.d === d ? m : null; };
  const list = path.filter(p => p.t === 'bridge');
  for (let i = 0; i < list.length; i++) {
    const b = list[i], d = b.d;
    const entrance = i % 2 === 0;
    let first = null;
    for (let k = 1; k <= 5 && !first; k++) first = bridgeAt(b.x + S.DX[d] * k, b.y + S.DY[d] * k, d);
    if (entrance ? first !== list[i + 1] : first) return false;
    // nothing behind may now pair onto us
    for (let k = 1; k <= 5; k++) { const o = bridgeAt(b.x - S.DX[d] * k, b.y - S.DY[d] * k, d); if (o && !mine.has(key(o.x, o.y))) return false; }
  }
  return true;
}
// keep the ring around the hub open so many lines can reach it
function nearHubPenalty(x, y) { return (Math.abs(x - C) <= 2 && Math.abs(y - C) <= 2) ? 2 : 0; }

const hubGoal = (x, y, d) => {
  const m = S.at(w, x, y);
  if (!m) return false;
  if (m.t === 'hub') return true;
  return m.t === 'belt' && hubNet.has(key(x, y)) && d !== ((m.d + 2) & 3);
};
// Into machine M directly, or merged onto any belt already feeding M (mixed belts are fine:
// a machine passes parts it can't take through to its output, so they never jam).
function intoGoal(M, item) {
  const fm = feed.get(key(M.x, M.y));
  const mixed = process.env.NOMIX ? null : fm;
  return (x, y, d) => {
    const m = S.at(w, x, y);
    if (!m) return false;
    if (m === M) return d !== ((M.d + 2) & 3);
    if (m.t !== 'belt' || d === ((m.d + 2) & 3)) return false;
    const k = key(x, y);
    if (fm.get(item).has(k)) return true;
    if (mixed) for (const set of mixed.values()) if (set.has(k)) return true;
    return false;
  };
}

// ---------- building ----------
let placedNow = [], oreShort = null, scrapped = 0;
const built = [], failsBy = {};
let failRow = 0, rebuilds = 0, stagedN = 0;   // {item, income, ores, tiles}
function placeOrFail(t, x, y, d) {
  const r = S.place(w, t, x, y, d);
  if (r) throw new Error(r);
  placedNow.push([x, y]);
  busy += T_MACHINE;
}
let bridgesBuilt = 0;
function layBelts(path, net) {
  for (const p of path) {
    const r = S.place(w, p.t || 'belt', p.x, p.y, p.d);
    if (r) throw new Error(p.t + ' ' + r);
    placedNow.push([p.x, p.y]);
    if (p.t === 'bridge') { busy += T_MACHINE; bridgesBuilt++; } else { net.add(key(p.x, p.y)); busy += T_BELT; }
  }
}

function oreTiles(type, near) {
  const b = S.unlockedBounds(s.mapI), out = [];
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++)
    if (S.oreAt(w, x, y) === type && !S.at(w, x, y)) out.push({ x, y, k: Math.abs(x - near.x) + Math.abs(y - near.y) });
  return out.sort((a, b) => a.k - b.k);
}

// Build one producer of `item`, delivering into goal. `anchor` = where the goal is (for siting).
function buildProducer(item, goal, net, anchor) {
  if (!RECIPES[item]) {
    for (const o of oreTiles(item, anchor).slice(0, 25)) {
      for (const d of dirsToward(o, anchor)) {
        const f = { x: o.x + S.DX[d], y: o.y + S.DY[d] };
        w.grid[key(o.x, o.y)] = { t: 'tmp' };
        const path = route(f, d, goal);
        w.grid[key(o.x, o.y)] = null;
        if (!path) continue;
        placeOrFail('extractor', o.x, o.y, d);
        layBelts(path, net);
        return true;
      }
    }
    oreShort = item;
    if (process.env.DBG) console.log('  no ore route', item, 'free tiles', oreTiles(item, anchor).length, 'anchor', anchor.x, anchor.y);
    return false;
  }
  const r = RECIPES[item];
  const mt = r.machine;
  if (mt === 'smelter') return buildSmelter(item, goal, net, anchor);
  // site the machine: free tiles near the anchor (prefer near its ore for smelters), not on ore
  const ins = Object.keys(r.in);
  // machines that eat raw ore (forge: coal) sit near that ore
  const raw = ins.find(i => !RECIPES[i]);
  const siteNear = raw ? (oreTiles(raw, anchor)[0] || anchor) : anchor;
  const cands = [];
  const b = S.unlockedBounds(s.mapI);
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) {
    if (!free(x, y) || S.oreAt(w, x, y)) continue;
    if (Math.abs(x - C) <= 2 && Math.abs(y - C) <= 2) continue;
    let nf = 0; for (let d = 0; d < 4; d++) if (free(x + S.DX[d], y + S.DY[d])) nf++;
    if (nf < Math.min(4, ins.length + 2)) continue;
    // prefer open ground: count free tiles within 2
    let open = 0; for (let yy = y - 2; yy <= y + 2; yy++) for (let xx = x - 2; xx <= x + 2; xx++) if (free(xx, yy)) open++;
    cands.push({ x, y, k: Math.abs(x - siteNear.x) + Math.abs(y - siteNear.y) * 1.01 + (25 - open) * 0.6 });
  }
  cands.sort((a, b) => a.k - b.k);
  // after failures with this item, try other sites first
  const skip = raw ? Math.min(cands.length - 1, (failsBy[item] || 0) * 7) | 0 : 0;
  for (const c of cands.slice(skip, skip + 30)) {
    for (const d of dirsToward(c, anchor)) {
      const f = { x: c.x + S.DX[d], y: c.y + S.DY[d] };
      // temporarily occupy the machine's tile so routes avoid it
      const path = route(f, d, goal);
      if (!path || path.some(p => p.x === c.x && p.y === c.y)) continue;
      placeOrFail(mt, c.x, c.y, d);
      const M = S.at(w, c.x, c.y);
      if (mt !== 'smelter') S.setRecipe(w, M, item);
      layBelts(path, net);
      const fm = new Map(); for (const i of ins) fm.set(i, new Set());
      feed.set(key(c.x, c.y), fm);
      // feed each input with enough producers
      const fx = w.fx;
      for (const i of ins) {
        const need = r.in[i] / r.time * fx.mach;                       // per sec at full speed
        const prod = RECIPES[i] ? RECIPES[i].out / RECIPES[i].time * fx.mach : 0.5 * fx.ext;
        const k = Math.max(1, Math.ceil(need / prod - 0.2));
        let j = 0;
        while (j < k && redirect(i, intoGoal(M, i), fm.get(i))) j++;
        for (; j < k; j++) if (!buildProducer(i, intoGoal(M, i), fm.get(i), { x: c.x, y: c.y })) { if (j === 0) throw new Error('no feed'); break; }
      }
      return true;
    }
  }
  if (process.env.DBG) console.log('  no site', item, 'cands', cands.length, 'anchor', anchor.x, anchor.y);
  return false;
}
// Reuse a line already shipping `item` to the hub, the way a person would: cut the belt just in
// front of its top machine and route that machine's output into `goal` instead.
let redirUndo = [], redirects = 0;
function redirect(item, goal, net) {
  if (process.env.NOREDIR || !RECIPES[item]) return false;
  if (contractAt(s.ci).needs[item]) return false;            // still shipping it for the contract
  for (let bi = built.length - 1; bi >= 0; bi--) {
    const mod = built[bi];
    if (mod.item !== item || mod.redirected || !mod.head) continue;
    const head = S.at(w, mod.head.x, mod.head.y);
    if (!head || head.r !== item) continue;
    const fx = head.x + S.DX[head.d], fy = head.y + S.DY[head.d];
    const b = S.at(w, fx, fy);
    if (!b || b.t !== 'belt' || !hubNet.has(key(fx, fy))) continue;
    let shared = false;
    for (let d = 0; d < 4; d++) {
      const n = S.at(w, fx - S.DX[d], fy - S.DY[d]);
      if (n && n !== head && (n.d === d || n.t === 'splitter')) shared = true;
    }
    if (shared) { if (process.env.DBG) console.log('  redirect shared', item); continue; }
    const bd = b.d;
    S.remove(w, fx, fy); hubNet.delete(key(fx, fy));
    const path = route({ x: fx, y: fy }, head.d, goal);
    if (!path) { if (process.env.DBG) console.log('  redirect no route', item, fx, fy); S.place(w, 'belt', fx, fy, bd); hubNet.add(key(fx, fy)); continue; }
    layBelts(path, net);
    mod.redirected = true; redirUndo.push({ x: fx, y: fy, d: bd, mod });
    busy += T_THINK;
    return true;
  }
  return false;
}
// Smelter right in front of an extractor (direct insertion), then route the plates out.
function buildSmelter(item, goal, net, anchor) {
  const r = RECIPES[item], ore = Object.keys(r.in)[0];
  for (const o of oreTiles(ore, anchor).slice(0, 60)) {
    for (const d of dirsToward(o, anchor)) {
      const sx = o.x + S.DX[d], sy = o.y + S.DY[d];
      if (!free(sx, sy)) continue;
      for (const d2 of dirsToward({ x: sx, y: sy }, anchor)) {
        if (d2 === ((d + 2) & 3)) continue;
        const f = { x: sx + S.DX[d2], y: sy + S.DY[d2] };
        if (f.x === o.x && f.y === o.y) continue;
        // pretend the smelter tile is taken while routing
        w.grid[key(sx, sy)] = { t: 'tmp' }; w.grid[key(o.x, o.y)] = { t: 'tmp' };
        const path = route(f, d2, goal);
        w.grid[key(sx, sy)] = null; w.grid[key(o.x, o.y)] = null;
        if (!path) continue;
        placeOrFail('extractor', o.x, o.y, d);
        placeOrFail('smelter', sx, sy, d2);
        layBelts(path, net);
        const M = S.at(w, sx, sy);
        const fm = new Map([[ore, new Set()]]); feed.set(key(sx, sy), fm);
        const need = r.in[ore] / r.time * w.fx.mach, prod = 0.5 * w.fx.ext;
        const k = Math.max(1, Math.ceil(need / prod - 0.2)) - 1;
        for (let j = 0; j < k; j++) if (!buildProducer(ore, intoGoal(M, ore), fm.get(ore), { x: sx, y: sy })) break;
        return true;
      }
    }
  }
  oreShort = ore;
  if (process.env.DBG) console.log('  no smelter spot', item, 'free ore', oreTiles(ore, anchor).length, 'anchor', anchor.x, anchor.y);
  return false;
}
function dirsToward(from, to) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const order = Math.abs(dx) >= Math.abs(dy) ? [dx >= 0 ? 0 : 2, dy >= 0 ? 1 : 3, dy >= 0 ? 3 : 1, dx >= 0 ? 2 : 0] : [dy >= 0 ? 1 : 3, dx >= 0 ? 0 : 2, dx >= 0 ? 2 : 0, dy >= 0 ? 3 : 1];
  return order;
}

// rough cash needed for a module (machines + ~8 belts per link)
function estCost(item) {
  if (!RECIPES[item]) return S.costOf(w, 'extractor') + 16;
  const r = RECIPES[item]; const fx = w.fx;
  let c = MACHINES[r.machine].cost + 16;
  for (const [i, n] of Object.entries(r.in)) {
    const need = n / r.time * fx.mach, prod = RECIPES[i] ? RECIPES[i].out / RECIPES[i].time * fx.mach : 0.5 * fx.ext;
    c += Math.max(1, Math.ceil(need / prod - 0.2)) * estCost(i);
  }
  return c;
}
// income lines may only use ore that still has plenty of free tiles (keep it for contracts)
function oresOf(item, acc = new Set()) { if (!RECIPES[item]) acc.add(item); else for (const i of Object.keys(RECIPES[item].in)) oresOf(i, acc); return acc; }
function oreSpare(item) { for (const o of oresOf(item)) if (oreTiles(o, { x: C, y: C }).length < 14) return false; return true; }
function canMake(item) {
  if (!RECIPES[item]) return oreTiles(item, { x: C, y: C }).length > 0;
  const r = RECIPES[item], t = MACHINES[r.machine].tech;
  if (t && !s.tech[t]) return false;
  if (!S.recipeOpen(w, item)) return false;
  return Object.keys(r.in).every(canMake);
}
function techFor(item) {
  const r = RECIPES[item]; if (!r) return null;
  const t = MACHINES[r.machine].tech;
  if (t && !s.tech[t]) { let T = TECH.find(x => x.id === t); while (T.req.some(q => !s.tech[q])) T = TECH.find(x => x.id === T.req.find(q => !s.tech[q])); return T; }
  for (const i of Object.keys(r.in)) { const n = techFor(i); if (n) return n; }
  return null;
}

// ---------- play ----------
const minuteLog = [];
let lastCi = 0, rushSeen = 0, rushBuilt = 0;
for (let t = 0; t < MINUTES * 60; t += 0.25) {
  S.step(w, 0.25);
  if (s.ci !== lastCi) { log.push(`#${s.ci} done at ${mmss(s.time)} (cash $${s.cash.toFixed(0)}, ${w.list.length} buildings)`); lastCi = s.ci; }
  if (Math.floor(s.time) % 60 === 0 && Math.abs(s.time % 60) < 0.25) { const r = S.rates(w, 30); minuteLog.push(`${mmss(s.time)} $${r.cash.toFixed(1)}/s ${(r.n * 60).toFixed(0)}/min ext ${w.counts.extractor || 0} bld ${w.list.length}`); }
  if (process.env.DUMP && Math.abs(s.time - process.env.DUMP * 60) < 0.13) {
    for (const m of w.list) if (m.inb && m.t !== 'smelter') {
      const fr = S.at(w, m.x + S.DX[m.d], m.y + S.DY[m.d]);
      const behind = [0, 1, 2, 3].map(d => { const b = S.at(w, m.x - S.DX[d], m.y - S.DY[d]); return b && b.t === 'belt' && b.d === d ? b.items.map(o => o.i).join('+') || '-' : null; }).filter(x => x !== null);
      console.log('DUMP', m.t, m.x, m.y, 'r', m.r, 'busy', m.busy, 'inb', JSON.stringify(m.inb), 'out', m.out.join(','), 'pass', (m.pass || []).join(','), 'front', fr ? fr.t + (fr.items ? '[' + fr.items.length + ']' : '') : 'none', 'in', behind.join(' | '));
    }
  }
  if (busy > 0) { busy -= 0.25; continue; }
  w.events.length = 0;
  // 1) unlock tech the contract needs, or upgrades worth it
  const c = contractAt(s.ci);
  let target = null, worst = -1;
  const r = S.rates(w, 30);
  for (const [i, n] of Object.entries(c.needs)) { const left = n - (s.cp[i] || 0); const rate = r.items[i] || 0; const eta = rate ? left / rate : 1e9; if (left > 0 && eta > worst) { worst = eta; target = i; } }
  if (target && !canMake(target)) {
    const T = techFor(target);
    if (T && S.techState(w, T) === 'buy') { S.buyTech(w, T.id); busy += T_THINK; }
    continue;
  }
  const up = TECH.find(T => T.fx && S.techState(w, T) === 'buy' && T.cost < r.cash * 240 && (T.fx.ext || T.fx.mach || T.fx.market))
    || TECH.find(T => S.techState(w, T) === 'buy' && T.cost * 4 < s.cash);
  if (up) { S.buyTech(w, up.id); busy += T_THINK; continue; }
  // 2) build for the contract, or for income when the contract is on track
  let item = target;
  if (!item || worst < 150) {
    let best = null, bv = 0;
    for (const k of Object.keys(ITEMS)) { if (!canMake(k) || !oreSpare(k)) continue; const rr = RECIPES[k]; const rate = rr ? rr.out / rr.time : 0.5; const v = rate * ITEMS[k].value / estCost(k); if (v > bv) { bv = v; best = k; } }
    item = best || item;
  }
  // RUSH=dear or RUSH=simple takes that rush order and builds one line for it; anything else turns them down
  const rj = s.rush;
  if (rj && rj.offers) { rushSeen++; if (process.env.RUSH) takeRush(w, process.env.RUSH === 'dear' ? 0 : rj.offers.length - 1); else skipRush(w); busy += T_THINK; continue; }
  if (rj && rj.job && rushBuilt < 2 && (r.items[rj.job.i] || 0) * (rj.job.end - s.time) < rj.job.n - rj.job.have && s.cash >= estCost(rj.job.i)) { item = rj.job.i; rushBuilt++; }
  if (rj && !rj.job) rushBuilt = 0;
  if (!item) continue;
  // Staging, the way a person builds a deep product: after the target failed to lay out in one
  // piece, first ship each missing part to the Hub on its own line, then turn those lines into it.
  let staged = false;
  if (process.env.STAGE && item === target && RECIPES[item] && RECIPES[item].machine === 'fabricator' && RECIPES[item].tier >= 6 && (failsBy[item] || 0) >= 1) {
    const missing = Object.keys(RECIPES[item].in).filter(i => RECIPES[i] && !c.needs[i] && canMake(i)
      && !built.some(m => m.item === i && m.head && !m.redirected));
    if (missing.length) { item = missing[0]; staged = true; }
  }
  if (s.cash < estCost(item)) continue;
  busy += T_THINK;
  placedNow = []; oreShort = null; redirUndo = [];
  const isIncome = item !== target && !staged;
  let ok = false;
  // site a product next to the lines that already make its parts, so they can be turned into it
  let anchor = { x: C, y: C };
  if (process.env.STAGE && RECIPES[item] && RECIPES[item].machine === 'fabricator' && RECIPES[item].tier >= 6) {
    const heads = built.filter(m => m.head && !m.redirected && RECIPES[item].in[m.item] && !c.needs[m.item]).map(m => m.head);
    if (heads.length) anchor = { x: Math.round(heads.reduce((a, h) => a + h.x, 0) / heads.length), y: Math.round(heads.reduce((a, h) => a + h.y, 0) / heads.length) };
  }
  try { ok = buildProducer(item, hubGoal, hubNet, anchor); } catch (e) { ok = false; if (process.env.DBG) console.log('fail', item, e.message, placedNow.length); }
  if (!ok && process.env.DBG) console.log('fail?', item, mmss(s.time), placedNow.length);
  if (!ok) failsBy[item] = (failsBy[item] || 0) + 1;
  if (ok && staged) stagedN++;
  failRow = ok ? 0 : failRow + 1;
  if (!ok && !isIncome && (staged ? failRow >= 12 : failRow >= 6)) {
    // Cramped: tear the whole factory down (full refund) and lay it out again on today's land.
    for (const m of w.list.slice()) S.remove(w, m.x, m.y);
    hubNet.clear(); feed.clear(); built.length = 0; for (const k in failsBy) delete failsBy[k];
    // a deep product (its parts are made products too) is staged from the start next time
    if (target && RECIPES[target] && RECIPES[target].machine === 'fabricator' && RECIPES[target].tier >= 6) failsBy[target] = 1;
    busy += 0.3 * ACT * 60 + T_THINK * 3; failRow = 0; rebuilds++;
    if (process.env.DBG) console.log('rebuild at', mmss(s.time));
    continue;
  }
  if (ok) {
    for (const u of redirUndo) { const i = built.indexOf(u.mod); if (i >= 0) built.splice(i, 1); redirects++; }
    // the module's top machine: makes `item` and ships into the hub network
    const head = placedNow.map(([x, y]) => S.at(w, x, y)).find(m => m && m.r === item && hubNet.has(key(m.x + S.DX[m.d], m.y + S.DY[m.d])));
    modules++; built.push({ item, income: isIncome, ores: oresOf(item), tiles: placedNow.slice(), head: head && { x: head.x, y: head.y } });
  }
  else if (oreShort && !isIncome) {
    // Out of free ore for a contract: scrap the least valuable income module using that ore
    // (its machines only; its belts may carry other modules' items).
    for (const [x, y] of placedNow) { S.remove(w, x, y); const k = key(x, y); hubNet.delete(k); feed.delete(k); }
    let pick = -1, pv = Infinity;
    built.forEach((m, i) => { if (m.income && m.ores.has(oreShort)) { const v = ITEMS[m.item].value; if (v < pv) { pv = v; pick = i; } } });
    if (pick >= 0) {
      for (const [x, y] of built[pick].tiles) { const m = S.at(w, x, y); if (m && m.t !== 'belt' && m.t !== 'bridge') { S.remove(w, x, y); feed.delete(key(x, y)); } }
      built.splice(pick, 1); scrapped++; busy += T_THINK * 2;
    } else failed++;
  } else { failed++; for (const [x, y] of placedNow) { S.remove(w, x, y); const k = key(x, y); hubNet.delete(k); feed.delete(k); } busy += T_THINK; }
  // a failed build gives redirected lines back to the hub
  if (!ok) for (const u of redirUndo) { if (!S.at(w, u.x, u.y)) { S.place(w, 'belt', u.x, u.y, u.d); hubNet.add(key(u.x, u.y)); } u.mod.redirected = false; }
}
function mmss(t) { return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`; }
console.log(log.join('\n'));
console.log(minuteLog.filter((_, i) => i % 5 === 4 || i < 5).join('\n'));
const R = S.rates(w, 30);
console.log(`end ${mmss(s.time)} contract #${s.ci + 1} cash $${s.cash.toFixed(0)} earned $${s.earned.toFixed(0)} income $${R.cash.toFixed(1)}/s modules ${modules} failed ${failed} bridges ${w.counts.bridge || 0} redirects ${redirects} staged ${stagedN} scrapped ${scrapped} rebuilds ${rebuilds} tech ${Object.keys(s.tech).join(',')}`);
console.log(`rush orders offered ${rushSeen}, finished ${s.rush ? s.rush.done : 0}`);
console.log('made', JSON.stringify(s.stats.made));
if (process.env.MAP) {
  const b = S.unlockedBounds(s.mapI); const ch = { belt: '>v<^', extractor: 'E', smelter: 'S', assembler: 'A', forge: 'F', splitter: 'P', hub: 'H' };
  for (let y = b.y0; y <= b.y1; y++) { let line = ''; for (let x = b.x0; x <= b.x1; x++) { const m = S.at(w, x, y); line += m ? (m.t === 'belt' ? '>v<^'[m.d] : (ch[m.t] || '?')) : (S.oreAt(w, x, y) ? '.' : ' '); } console.log(line); }
}
if (process.env.SAVE) {
  // Write the bot's factory as a game save (for staged play-tests).
  const fs = await import('node:fs');
  s.tut = 99; for (let i = 0; i < s.ci; i++) s.tips[i] = 1;
  fs.writeFileSync(process.env.SAVE, S.serialize(w));
}
