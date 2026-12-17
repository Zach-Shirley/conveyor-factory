import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/sim.js';
import { MAP_W } from '../src/data.js';

function findOre(w, type) {
  const b = S.unlockedBounds(w.s.mapI);
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) if (S.oreAt(w, x, y) === type) return { x, y };
}
const C = MAP_W >> 1;

// Lay belts from (x,y) stepping toward hub edge along x then y.
function beltTo(w, x, y, tx, ty) {
  const path = [];
  while (x !== tx) { const d = tx > x ? 0 : 2; path.push([x, y, d]); x += tx > x ? 1 : -1; }
  while (y !== ty) { const d = ty > y ? 1 : 3; path.push([x, y, d]); y += ty > y ? 1 : -1; }
  for (const [px, py, d] of path) { const r = S.place(w, 'belt', px, py, d); if (r && r !== 'Occupied') throw new Error(r + ' at ' + px + ',' + py); }
}

test('extractor to hub delivers ore and completes contract 1', () => {
  const s = S.newState(42); s.cash = 1e6;
  const w = S.makeWorld(s);
  const o = findOre(w, 'ore_iron');
  assert.ok(o);
  // extractor faces east, belt from x+1 to hub column C-2 then down/up to hub row
  assert.equal(S.place(w, 'extractor', o.x, o.y, 0), '');
  beltTo(w, o.x + 1, o.y, C, o.y < C ? C - 1 : C + 1);
  for (let i = 0; i < 20 * 60 * 2; i++) S.step(w, 1 / 60);
  assert.ok(s.stats.delivered > 0, 'delivered ' + s.stats.delivered);
});

test('save round-trip keeps buildings and items', () => {
  const s = S.newState(7); s.cash = 1e6;
  const w = S.makeWorld(s);
  const o = findOre(w, 'ore_iron');
  S.place(w, 'extractor', o.x, o.y, 0);
  for (let k = 1; k < 5; k++) S.place(w, 'belt', o.x + k, o.y, 0);
  for (let i = 0; i < 600; i++) S.step(w, 1 / 60);
  const json = S.serialize(w);
  const w2 = S.makeWorld(S.migrate(JSON.parse(json)));
  assert.equal(w2.list.length, w.list.length);
  const n1 = w.list.reduce((a, m) => a + (m.items ? m.items.length : 0), 0);
  const n2 = w2.list.reduce((a, m) => a + (m.items ? m.items.length : 0), 0);
  assert.equal(n1, n2);
});

test('migrate accepts a minimal old save', () => {
  const s = S.migrate({ seed: 5, cash: 10 });
  const w = S.makeWorld(s);
  assert.equal(w.s.cash, 10);
  assert.ok(w.s.stats.byItem);
});

test('offline credit is capped', () => {
  const s = S.newState(3); s.rates = { plate_iron: 1 };
  const w = S.makeWorld(s);
  const r = S.applyOffline(w, 100 * 3600);
  assert.equal(r.secs, 2 * 3600);
  assert.ok(r.capped);
  assert.equal(r.items.plate_iron, Math.floor(7200 * 0.4));
});

test('rates after reload blend the saved snapshot', () => {
  const s = S.newState(9); s.rates = { plate_iron: 2 }; s.rateCash = 6;
  const w = S.makeWorld(s);
  S.step(w, 1);
  const r = S.rates(w, 30);
  assert.ok(r.cash > 5 && r.cash <= 6, 'cash ' + r.cash);
  assert.ok(Math.abs(r.items.plate_iron - 2 * 29 / 30) < 0.01);
});

test('migrate grants land and tier from contracts already done', () => {
  const s = S.migrate({ seed: 5, ci: 5, mapI: 1, tier: 2 });
  assert.equal(s.mapI, 2);
  assert.equal(s.tier, 3);
});

test('contract 5 grants the bridge for free', () => {
  const s = S.newState(4); s.ci = 4; s.cp = { wire: 450, gear: 149 };
  const w = S.makeWorld(s);
  S.progressContract(w, 'gear', 1);
  assert.equal(w.s.ci, 5);
  assert.ok(w.s.tech.bridge);
  assert.equal(w.s.mapI, 2);
  assert.ok(S.toolUnlocked(w, 'bridge'));
});

test('old save past the lowered motor target gets the contract on load', () => {
  const s = S.migrate({ seed: 6, ci: 8, cp: { motor: 350 }, tier: 4, mapI: 3, cash: 0 });
  const w = S.makeWorld(s);
  assert.equal(w.s.ci, 9);
  assert.equal(w.s.cash, 90000);
  assert.ok(w.events.some(e => e.e === 'contract'));
});
