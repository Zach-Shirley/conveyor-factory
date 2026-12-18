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

test('blueprint copy, rotate and paste keeps machines, recipes and sorter filters', () => {
  const s = S.newState(9); s.cash = 1e7; s.tier = 3; s.mapI = 2; for (const k of ['assembler', 'sorter', 'splitter']) s.tech[k] = 1;
  const w = S.makeWorld(s);
  const b = S.unlockedBounds(s.mapI);
  // find an empty 3x2 spot away from ore
  let ax, ay;
  outer: for (let y = b.y0; y < b.y1 - 6; y++) for (let x = b.x0; x < b.x1 - 8; x++) {
    for (let k = 0; k < 9; k++) for (let j = 0; j < 6; j++) if (S.at(w, x + k, y + j) || S.oreAt(w, x + k, y + j)) continue;
    let clear = true;
    for (let k = 0; k < 9 && clear; k++) for (let j = 0; j < 6; j++) if (S.at(w, x + k, y + j)) { clear = false; break; }
    if (clear) { ax = x; ay = y; break outer; }
  }
  assert.ok(ax !== undefined);
  assert.equal(S.place(w, 'belt', ax, ay, 0), '');
  assert.equal(S.place(w, 'assembler', ax + 1, ay, 0), '');
  S.setRecipe(w, S.at(w, ax + 1, ay), 'gear');
  const st = S.toolUnlocked(w, 'sorter');
  if (st) { assert.equal(S.place(w, 'sorter', ax + 2, ay + 1, 1), ''); S.at(w, ax + 2, ay + 1).f = 'plate_iron'; }
  const bp = S.captureBlueprint(w, ax - 1, ay - 1, ax + 3, ay + 2);
  assert.equal(bp.parts.length, st ? 3 : 2);
  assert.equal(bp.w, st ? 3 : 2);
  const cash0 = s.cash;
  const plan = S.planBlueprint(w, bp, ax + 4, ay);
  assert.equal(plan.ok, bp.parts.length);
  const r = S.pasteBlueprint(w, bp, ax + 4, ay);
  assert.equal(r.placed, bp.parts.length);
  assert.equal(Math.round(cash0 - s.cash), Math.round(plan.cost));
  assert.equal(S.at(w, ax + 5, ay).r, 'gear');
  if (st) assert.equal(S.at(w, ax + 6, ay + 1).f, 'plate_iron');
  // pasting on top of itself skips occupied tiles
  const again = S.pasteBlueprint(w, bp, ax + 4, ay);
  assert.equal(again.placed, 0);
  assert.equal(again.skipped.Occupied, bp.parts.length);
  // rotation: 4 quarter turns give the original back
  let rb = bp; for (let k = 0; k < 4; k++) rb = S.rotateBlueprint(rb);
  assert.deepEqual(rb, bp);
  const r1 = S.rotateBlueprint(bp);
  assert.equal(r1.w, bp.h);
  assert.equal(r1.parts.find(p => p.t === 'belt').d, 1);
});

test('late game: an old save past Constellation gets tier 8 and the quantum chip recipe', () => {
  const s = S.migrate({ v: 1, seed: 3, ci: 18, tier: 7, mapI: 4, cash: 0, b: [] });
  assert.equal(s.tier, 8);
  const w = S.makeWorld(s);
  assert.ok(S.recipeOpen(w, 'quantum_chip'));
  assert.ok(S.recipeOpen(w, 'station'));
  assert.equal(S.recipesFor(w, 'fabricator').includes('station'), true);
});

test('a machine passes parts it cannot use through, so mixed belts never jam', () => {
  const s = S.newState(42); s.cash = 1e6; s.tech.assembler = 1;
  const w = S.makeWorld(s);
  const o = findOre(w, 'ore_iron');
  assert.equal(S.place(w, 'extractor', o.x, o.y, 0), '');
  S.place(w, 'belt', o.x + 1, o.y, 0);
  assert.equal(S.place(w, 'assembler', o.x + 2, o.y, 0), '');
  S.setRecipe(w, S.at(w, o.x + 2, o.y), 'gear'); // wants plates; gets ore
  beltTo(w, o.x + 3, o.y, C, o.y < C ? C - 1 : C + 1);
  for (let i = 0; i < 60 * 60; i++) S.step(w, 1 / 60);
  assert.ok((s.stats.byItem.ore_iron || 0) > 10, 'ore passed through: ' + JSON.stringify(s.stats.byItem));
  // save keeps items waiting to pass
  const w2 = S.makeWorld(S.migrate(JSON.parse(S.serialize(w))));
  assert.ok(S.at(w2, o.x + 2, o.y));
});

test('mixed belt: a full slot only passes when it blocks a needed part', () => {
  const s = S.newState(42); s.cash = 1e6; s.tech.assembler = 1; s.tier = 3;
  const w = S.makeWorld(s);
  const b = S.unlockedBounds(s.mapI);
  let x = b.x0 + 1, y = b.y0 + 1;
  while (S.at(w, x, y) || S.at(w, x + 1, y) || S.at(w, x + 2, y)) x++;
  S.place(w, 'belt', x, y, 0); S.place(w, 'assembler', x + 1, y, 0); S.place(w, 'belt', x + 2, y, 0);
  const A = S.at(w, x + 1, y); S.setRecipe(w, A, 'circuit');
  A.inb = { plate_iron: 2 };                 // plate slot full, no wire
  const belt = S.at(w, x, y);
  belt.items = [{ i: 'plate_iron', p: 0.9 }]; // only plates behind: wait
  for (let i = 0; i < 30; i++) S.step(w, 1 / 60);
  assert.equal(belt.items.length, 1, 'plate waits on a plate-only belt');
  belt.items.push({ i: 'wire', p: 0.4 });  // wire stuck behind the plate: pass the plate
  for (let i = 0; i < 120; i++) S.step(w, 1 / 60);
  assert.ok((A.inb.wire || 0) >= 1, 'wire got in: ' + JSON.stringify(A.inb));
});

test('mixed belt: a full slot passes when a needed part is a few tiles back', () => {
  const s = S.newState(42); s.cash = 1e6; s.tech.assembler = 1; s.tier = 3;
  const w = S.makeWorld(s);
  const b = S.unlockedBounds(s.mapI);
  let x = b.x0 + 1, y = b.y0 + 1;
  while ([0, 1, 2, 3, 4].some(k => S.at(w, x + k, y))) x++;
  for (let k = 0; k < 3; k++) S.place(w, 'belt', x + k, y, 0);
  S.place(w, 'assembler', x + 3, y, 0); S.place(w, 'belt', x + 4, y, 0);
  const A = S.at(w, x + 3, y); S.setRecipe(w, A, 'circuit');
  A.inb = { plate_iron: 2 };
  // plates fill the tile next to the machine; wire sits two tiles back
  S.at(w, x + 2, y).items = [0.9, 0.65, 0.4, 0.15].map(p => ({ i: 'plate_iron', p }));
  S.at(w, x, y).items = [{ i: 'wire', p: 0.9 }];
  for (let i = 0; i < 600; i++) S.step(w, 1 / 60);
  assert.ok((A.inb.wire || 0) >= 1, 'wire got in: ' + JSON.stringify(A.inb));
});

test('canyon biome: rock blocks building, plains and old saves have none', () => {
  const w = S.makeWorld(S.newState(777, 'canyon'));
  w.s.cash = 1e6; w.s.mapI = 4;
  let rx = -1, ry = -1;
  for (let y = 0; y < 48 && rx < 0; y++) for (let x = 0; x < 48; x++) if (S.rockAt(w, x, y)) { rx = x; ry = y; break; }
  assert.ok(rx >= 0, 'canyon has rock');
  assert.equal(S.oreAt(w, rx, ry), null, 'rock never sits on ore');
  assert.match(S.place(w, 'belt', rx, ry, 0), /Rock/);
  // the start ring around the hub stays clear
  for (let y = 20; y <= 28; y++) for (let x = 20; x <= 28; x++) assert.equal(S.rockAt(w, x, y), false);
  // same seed, same canyon
  const w2 = S.makeWorld(S.newState(777, 'canyon'));
  assert.deepEqual([...w2.rock], [...w.rock]);
  // an old save (no biome field) loads as plains
  const old = JSON.parse(S.serialize(S.makeWorld(S.newState(777)))); delete old.biome;
  const m = S.migrate(old);
  assert.equal(m.biome, 'plains');
  assert.equal(S.makeWorld(m).rock, null);
  // the biome survives a save round trip
  assert.equal(S.migrate(JSON.parse(S.serialize(w))).biome, 'canyon');
});

test('mixed feed through a bridge: a full slot passes when another part waits behind the bridge', () => {
  const s = S.newState(42); s.cash = 1e6; s.tech.assembler = 1; s.tech.bridge = 1; s.tier = 3;
  const w = S.makeWorld(s);
  const b = S.unlockedBounds(s.mapI);
  let x = b.x0 + 1, y = b.y0 + 1;
  while ([0, 1, 2, 3, 4, 5, 6, 7].some(k => S.at(w, x + k, y))) x++;
  S.place(w, 'belt', x, y, 0); S.place(w, 'bridge', x + 1, y, 0); S.place(w, 'bridge', x + 4, y, 0);
  S.place(w, 'assembler', x + 5, y, 0); S.place(w, 'belt', x + 6, y, 0);
  const A = S.at(w, x + 5, y); S.setRecipe(w, A, 'circuit');
  A.inb = { plate_iron: 2 };
  assert.equal(S.at(w, x + 1, y).partner, S.at(w, x + 4, y), 'bridges paired');
  // the exit bridge holds plates the machine already has plenty of; wire waits on the belt behind
  S.at(w, x + 4, y).buf = ['plate_iron', 'plate_iron', 'plate_iron', 'plate_iron'];
  S.at(w, x + 1, y).buf = ['plate_iron', 'wire'];
  S.at(w, x, y).items = [{ i: 'wire', p: 0.5 }];
  for (let i = 0; i < 900; i++) S.step(w, 1 / 60);
  assert.ok((A.inb.wire || 0) >= 1 || (w.s.stats.made.circuit || 0) > 0, 'wire got in: ' + JSON.stringify(A.inb));
});

test('contract start time is saved (slow-going hint survives a reload)', () => {
  const s = S.newState(5); s.cash = 1e6;
  const w = S.makeWorld(s);
  w.s.time = 500; w.s.cp = { ore_iron: 20 }; S.settleContract(w);
  assert.equal(w.s.ci, 1);
  assert.equal(S.migrate(JSON.parse(S.serialize(w))).cAt, 500);
});

test('mixed feed through a bridge entrance fed from the side still lets the waiting part in', () => {
  const s = S.newState(42); s.cash = 1e6; s.tech.assembler = 1; s.tech.bridge = 1; s.tier = 3;
  const w = S.makeWorld(s);
  const b = S.unlockedBounds(s.mapI);
  let x = b.x0 + 1, y = b.y0 + 2;
  while ([0, 1, 2, 3, 4, 5, 6].some(k => S.at(w, x + k, y) || S.at(w, x + k, y - 1))) x++;
  S.place(w, 'belt', x + 1, y - 1, 1); S.place(w, 'bridge', x + 1, y, 0); S.place(w, 'bridge', x + 4, y, 0);
  S.place(w, 'assembler', x + 5, y, 0); S.place(w, 'belt', x + 6, y, 0);
  const A = S.at(w, x + 5, y); S.setRecipe(w, A, 'circuit');
  A.inb = { plate_iron: 2 };
  assert.equal(S.at(w, x + 1, y).partner, S.at(w, x + 4, y), 'bridges paired');
  S.at(w, x + 4, y).buf = ['plate_iron', 'plate_iron', 'plate_iron', 'plate_iron'];
  S.at(w, x + 1, y).buf = ['plate_iron', 'plate_iron'];
  S.at(w, x + 1, y - 1).items = [{ i: 'wire', p: 0.5 }];
  for (let i = 0; i < 900; i++) S.step(w, 1 / 60);
  assert.ok((A.inb.wire || 0) >= 1 || (w.s.stats.made.circuit || 0) > 0, 'wire got in: ' + JSON.stringify(A.inb));
});

test('a belt feeding an exit bridge from the side cannot starve the hop', () => {
  const s = S.newState(42); s.cash = 1e6; s.tech.bridge = 1; s.tier = 3;
  const w = S.makeWorld(s);
  const b = S.unlockedBounds(s.mapI);
  let x = b.x0 + 1, y = b.y0 + 2;
  while ([0, 1, 2, 3, 4, 5, 6].some(k => S.at(w, x + k, y) || S.at(w, x + k, y - 1))) x++;
  S.place(w, 'bridge', x + 1, y, 0); S.place(w, 'bridge', x + 4, y, 0); S.place(w, 'belt', x + 4, y - 1, 1); S.place(w, 'belt', x + 5, y, 0);
  const E = S.at(w, x + 1, y), X = S.at(w, x + 4, y), side = S.at(w, x + 4, y - 1), out = S.at(w, x + 5, y);
  let landed = 0;
  for (let i = 0; i < 3600; i++) {
    if (E.buf.length < 4) E.buf.push('gear');
    if (!side.items.length || side.items[side.items.length - 1].p > 0.3) side.items.push({ i: 'plate_iron', p: 0 });
    S.step(w, 1 / 60);
    landed += out.items.filter(o => o.i === 'gear' && !o.seen && (o.seen = 1)).length;
    out.items.length = 0;
  }
  assert.ok(landed > 20, 'gears landed: ' + landed);
});

test('a side feed onto a saturated belt gets a fair share (zipper merge)', () => {
  const s = S.newState(42); s.cash = 1e6; s.tier = 3;
  const w = S.makeWorld(s);
  const b = S.unlockedBounds(s.mapI);
  let x = b.x0 + 1, y = b.y0 + 2;
  while ([0, 1, 2, 3].some(k => S.at(w, x + k, y) || S.at(w, x + k, y - 1))) x++;
  S.place(w, 'belt', x, y, 0); S.place(w, 'belt', x + 1, y, 0); S.place(w, 'belt', x + 2, y, 0); S.place(w, 'belt', x + 1, y - 1, 1);
  const src = S.at(w, x, y), side = S.at(w, x + 1, y - 1), end = S.at(w, x + 2, y);
  const got = { a: 0, b: 0 };
  for (let i = 0; i < 3600; i++) {
    if (!src.items.length || src.items[src.items.length - 1].p > 0.3) src.items.push({ i: 'plate_iron', p: 0 });
    if (!side.items.length || side.items[side.items.length - 1].p > 0.3) side.items.push({ i: 'glass', p: 0 });
    S.step(w, 1 / 60);
    while (end.items.length && end.items[0].p > 0.9) { const o = end.items.shift(); got[o.i === 'glass' ? 'b' : 'a']++; }
  }
  assert.ok(got.b > got.a * 0.25, 'side share: ' + JSON.stringify(got));
});
