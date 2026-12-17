// Economy-model player: buys tech and production lines greedily, using the game's real
// recipe times, machine costs, speed upgrades and ore-patch tile counts. Prints the arc.
// Usage: node tools/econ.mjs [secondsPerMachinePlaced]
import { ITEMS, RECIPES, MACHINES, TECH, CONTRACTS, machineCost, contractAt } from '../src/data.js';
import { newState, makeWorld, unlockedBounds, computeFx, oreAt } from '../src/sim.js';

const ACTION_S = +(process.argv[2] || 5);   // player seconds per machine placed (incl. its belts)
const w = makeWorld(newState(12345));
const s = { cash: 60, earned: 0, tech: {}, tier: 0, mapI: 0, ci: 0, cp: {}, t: 0 };
const counts = { extractor: 0 };
const lines = [];
let busyUntil = 0, scrapped = 0;
const log = [];

function patchTiles(mapI) {
  const b = unlockedBounds(mapI); const c = {};
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { const o = oreAt(w, x, y); if (o) c[o] = (c[o] || 0) + 1; }
  return c;
}
const fx = () => computeFx(s);
function recipeRate(item, f) { const r = RECIPES[item]; return r.out / r.time * f.mach; }
function chain(item, rate, f, acc) {
  if (!RECIPES[item]) { acc.ext[item] = (acc.ext[item] || 0) + rate / (0.5 * f.ext); return acc; }
  const r = RECIPES[item];
  acc.m[r.machine] = (acc.m[r.machine] || 0) + rate / recipeRate(item, f);
  for (const [i, n] of Object.entries(r.in)) chain(i, rate * n / r.out, f, acc);
  return acc;
}
function lineFor(item, scale = 1) {
  const f = fx(); const rate = (RECIPES[item] ? recipeRate(item, f) : 0.5 * f.ext) * scale;
  return { item, rate, acc: chain(item, rate, f, { m: {}, ext: {} }), f };
}
function lineCost(L) {
  let cost = 0, nMach = 0;
  for (const [t, n] of Object.entries(L.acc.m)) { cost += n * MACHINES[t].cost; nMach += n; }
  let ex = 0; for (const n of Object.values(L.acc.ext)) ex += n;
  for (let k = 0; k < Math.ceil(ex); k++) cost += machineCost('extractor', counts.extractor + k);
  nMach += ex;
  cost += nMach * 6 * 2;
  return { cost, nMach, ex };
}
function usedOre() { const u = {}; for (const L of lines) for (const [o, n] of Object.entries(L.acc.ext)) u[o] = (u[o] || 0) + n * (L.f.ext); return u; }
// ore use measured in base-rate extractor tiles; upgrades free tiles up because one extractor mines more.
function oreFits(L) {
  const cap = patchTiles(s.mapI), u = usedOre(), f = fx();
  for (const [o, n] of Object.entries(L.acc.ext)) if (((u[o] || 0) / f.ext) + n > (cap[o] || 0)) return false;
  return true;
}
function machineOpen(item) {
  if (!RECIPES[item]) return true;
  const r = RECIPES[item]; const t = MACHINES[r.machine].tech;
  if (t && !s.tech[t]) return false;
  if (s.tier < r.tier) return false;
  return Object.keys(r.in).every(machineOpen);
}
function lineRateNow(L) { const f = fx(); return L.rate * Math.min(f.mach / L.f.mach, f.ext / L.f.ext); }
function income() {
  const f = fx(); const per = {};
  for (const L of lines) per[L.item] = (per[L.item] || 0) + lineRateNow(L);
  let cash = 0; for (const [i, r] of Object.entries(per)) cash += r * ITEMS[i].value * f.market;
  return { cash, per };
}
const techReady = (t) => !s.tech[t.id] && s.tier >= t.tier && t.req.every(r => s.tech[r]);
function neededTech(item) {
  const r = RECIPES[item]; if (!r) return null;
  const t = MACHINES[r.machine].tech;
  if (t && !s.tech[t]) {
    let T = TECH.find(x => x.id === t);
    while (T.req.some(q => !s.tech[q])) T = TECH.find(x => x.id === T.req.find(q => !s.tech[q]));
    return T;
  }
  for (const i of Object.keys(r.in)) { const n = neededTech(i); if (n) return n; }
  return null;
}
while (s.t < 10 * 3600 && s.ci < CONTRACTS.length) {
  const inc = income();
  s.cash += inc.cash; s.earned += inc.cash;
  const c = contractAt(s.ci);
  for (const [i, n] of Object.entries(c.needs)) s.cp[i] = Math.min(n, (s.cp[i] || 0) + (inc.per[i] || 0));
  if (Object.entries(c.needs).every(([i, n]) => s.cp[i] >= n)) {
    s.cash += c.reward; s.earned += c.reward;
    if (c.tier) s.tier = Math.max(s.tier, c.tier); if (c.map) s.mapI = Math.max(s.mapI, c.map);
    log.push({ ci: s.ci + 1, t: s.t, inc: inc.cash, lines: lines.length, ext: counts.extractor, text: c.text });
    s.ci++; s.cp = {};
  }
  s.t += 1;
  if (s.t < busyUntil) continue;
  const f = fx();
  let bought = false;
  for (const t of TECH) {
    if (!techReady(t) || !t.fx || t.cost > s.cash) continue;
    let gain = 0;
    const k = Object.keys(t.fx)[0];
    if (k === 'market') gain = inc.cash * (t.fx.market / f.market - 1);
    else if (k === 'ext' || k === 'mach') { const f2 = { ...f, ...t.fx }; gain = inc.cash * (Math.min(f2.ext, f2.mach) / Math.min(f.ext, f.mach) - 1) * 0.8 + inc.cash * 0.1; }
    else if (k === 'belt') gain = inc.cash * 0.05;
    if (gain > 0 && t.cost / gain < 300) { s.cash -= t.cost; s.tech[t.id] = 1; bought = true; busyUntil = s.t + 3; break; }
  }
  if (bought) continue;
  let target = null, worst = -1;
  for (const [i, n] of Object.entries(c.needs)) { const left = n - (s.cp[i] || 0); if (left <= 0) continue; const r = inc.per[i] || 0; const eta = r ? left / r : 1e9; if (eta > worst) { worst = eta; target = i; } }
  if (!target) continue;
  if (!machineOpen(target)) {
    const T = neededTech(target);
    if (T && techReady(T) && s.cash >= T.cost) { s.cash -= T.cost; s.tech[T.id] = 1; busyUntil = s.t + 3; }
    continue;
  }
  let item = target;
  if (worst < 180) {
    let best = null, bestV = 0;
    for (const k of Object.keys(ITEMS)) { if (!machineOpen(k)) continue; const L = lineFor(k); const lc = lineCost(L); const v = L.rate * ITEMS[k].value / lc.cost; if (v > bestV && oreFits(L)) { bestV = v; best = k; } }
    if (best) item = best;
  }
  let L = lineFor(item), sc = 1;
  while (!oreFits(L) && sc > 0.1) { sc /= 2; L = lineFor(item, sc); }
  if (!oreFits(L)) {
    // ore-limited: buy a drill upgrade if possible, else scrap the least valuable line using that ore
    const up = TECH.find(t => techReady(t) && t.fx && t.fx.ext);
    if (up && s.cash >= up.cost) { s.cash -= up.cost; s.tech[up.id] = 1; busyUntil = s.t + 3; continue; }
    const ores = Object.keys(lineFor(item).acc.ext);
    let worstI = -1, wv = Infinity;
    lines.forEach((Lx, k) => { if (Lx.item === item || c.needs[Lx.item]) return; if (!ores.some(o => Lx.acc.ext[o])) return; const v = ITEMS[Lx.item].value * Lx.rate; if (v < wv) { wv = v; worstI = k; } });
    if (worstI >= 0) { const Lx = lines.splice(worstI, 1)[0]; s.cash += lineCost(Lx).cost * 0.9; busyUntil = s.t + 10; scrapped++; }
    continue;
  }
  const lc = lineCost(L);
  if (s.cash >= lc.cost) {
    s.cash -= lc.cost; counts.extractor += Math.ceil(lc.ex);
    lines.push(L); busyUntil = s.t + lc.nMach * ACTION_S;
  }
}
const hm = (t) => `${Math.floor(t / 3600)}h${String(Math.floor(t % 3600 / 60)).padStart(2, '0')}m`;
for (const e of log) console.log(`#${String(e.ci).padStart(2)} ${hm(e.t).padEnd(7)} inc $${e.inc.toFixed(1).padStart(10)}/s lines ${String(e.lines).padStart(3)} ext ${String(e.ext).padStart(4)}  ${e.text}`);
const u = usedOre(), f = fx();
console.log('end', hm(s.t), 'scrapped', scrapped, 'contracts', s.ci, 'tech', Object.keys(s.tech).length + '/' + TECH.length, 'extractors', counts.extractor,
  '\nore tiles used', JSON.stringify(Object.fromEntries(Object.entries(u).map(([k, v]) => [k, Math.round(v / f.ext)]))), '\npatch tiles', JSON.stringify(patchTiles(s.mapI)));
if (process.env.DBG) for (const it of ['satellite','drone','robot_arm','processor','motor','circuit','gear','plate_iron']) { const L = lineFor(it); const lc = lineCost(L); const ex = Object.values(L.acc.ext).reduce((a,b)=>a+b,0); console.log(it, 'rate', L.rate.toFixed(3), 'ext', ex.toFixed(1), 'cost', lc.cost.toExponential(2), 'value/s', (L.rate*ITEMS[it].value).toFixed(1), 'oreFits', oreFits(L)); }
