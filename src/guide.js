// The first lesson shows instead of tells: where the next extractor, belt line or smelter could go.
// Everything here only looks at the world; main.js draws the answer as see-through pieces to trace.
import { MAP_W } from './data.js';
import { DX, DY, at, inBounds, rockAt, oreAt } from './sim.js';

const key = (x, y) => y * MAP_W + x;
const free = (w, x, y) => inBounds(w, x, y) && !at(w, x, y) && !rockAt(w, x, y);
const isHub = (w, x, y) => { const m = at(w, x, y); return !!m && m.t === 'hub'; };

// The pieces an item passes on its way from tile (x, y), and whether it ends in the Hub.
export function follow(w, x, y) {
  const path = [], seen = new Set();
  for (let m = at(w, x, y); m; m = at(w, x, y)) {
    if (m.t === 'hub') return { hub: true, path };
    if (seen.has(m) || m.t === 'extractor') break;
    seen.add(m); path.push(m); x = m.x + DX[m.d]; y = m.y + DY[m.d];
  }
  return { hub: false, path };
}
const front = (m) => [m.x + DX[m.d], m.y + DY[m.d]];
export function extractors(w, ore) {
  return w.list.filter(m => m.t === 'extractor' && oreAt(w, m.x, m.y) === ore).map(m => ({ m, ...follow(w, ...front(m)) }));
}

// Cheapest way to the Hub, or to any belt already going there, from every open tile.
// Loose belts count as open: dragging over them turns them.
function field(w) {
  const dist = new Map(), next = new Map(), q = [];
  const seed = (x, y) => { dist.set(key(x, y), 0); q.push([0, x, y]); };
  for (const m of w.list) if (m.t === 'belt' && follow(w, m.x, m.y).hub) seed(m.x, m.y);
  for (let y = w.hub.y; isHub(w, w.hub.x, y); y++) for (let x = w.hub.x; isHub(w, x, y); x++) seed(x, y);
  while (q.length) {
    let b = 0;
    for (let i = 1; i < q.length; i++) if (q[i][0] < q[b][0]) b = i;
    const [c, x, y] = q.splice(b, 1)[0];
    if (c > dist.get(key(x, y))) continue;
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d], ny = y + DY[d], k = key(nx, ny), m = at(w, nx, ny);
      if (dist.get(k) === 0 || !(free(w, nx, ny) || (m && m.t === 'belt'))) continue;
      const n = c + 1 + (oreAt(w, nx, ny) ? 2 : 0);
      if (!dist.has(k) || n < dist.get(k)) { dist.set(k, n); next.set(k, [x, y, (d + 2) & 3]); q.push([n, nx, ny]); }
    }
  }
  return { dist, next };
}
// Belt tiles from (x, y) to where they join, and the joining tile itself.
function walk(f, x, y) {
  const belts = [];
  for (let n = f.next.get(key(x, y)); n; n = f.next.get(key(x, y))) { belts.push({ t: 'belt', x, y, d: n[2] }); x = n[0]; y = n[1]; }
  return { belts, to: [x, y] };
}

// An extractor that leads nowhere yet: the belt it needs, or the way it should turn first.
export function finishLine(w, ore) {
  const loose = extractors(w, ore).find(e => !e.hub);
  if (!loose) return null;
  const f = field(w), m = loose.m;
  if (f.dist.has(key(...front(m)))) return { kind: 'belt', from: [m.x, m.y], ...walk(f, ...front(m)) };
  let best = null;
  for (let d = 0; d < 4; d++) {
    const c = f.dist.get(key(m.x + DX[d], m.y + DY[d]));
    if (c !== undefined && (!best || c < best.c)) best = { c, d };
  }
  return best && { kind: 'turn', part: { t: 'extractor', x: m.x, y: m.y, d: best.d } };
}
// The free ore tile that needs the fewest belts.
export function newExtractor(w, ore) {
  const f = field(w);
  let best = null;
  for (let y = 0; y < w.grid.length / MAP_W; y++) for (let x = 0; x < MAP_W; x++) {
    if (oreAt(w, x, y) !== ore || !free(w, x, y)) continue;
    for (let d = 0; d < 4; d++) {
      let c = f.dist.get(key(x + DX[d], y + DY[d]));
      if (c === undefined) continue;
      c += (Math.abs(x - w.hub.x) + Math.abs(y - w.hub.y)) * 0.01;
      if (!best || c < best.c) best = { c, part: { t: 'extractor', x, y, d } };
    }
  }
  return best && { kind: 'extractor', part: best.part };
}
// The belt a smelter should replace: last before the Hub, on the line with the most ore still slipping past.
export function smelterSpot(w, ore) {
  const lines = extractors(w, ore).filter(e => e.hub && e.path.some(m => m.t === 'belt'));
  let best = null;
  for (const e of lines) {
    const belt = e.path.filter(m => m.t === 'belt').pop();
    const need = lines.filter(o => o.path.includes(belt)).length - e.path.filter(m => m.t === 'smelter').length;
    if (need > 0 && (!best || need > best.need)) best = { need, belt };
  }
  return best && { kind: 'smelter', part: { t: 'smelter', x: best.belt.x, y: best.belt.y, d: best.belt.d } };
}
