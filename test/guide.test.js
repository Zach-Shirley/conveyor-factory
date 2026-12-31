// Someone who only does what the see-through pieces show must get from an empty map to a paid plate order.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/sim.js';
import { finishLine, newExtractor, smelterSpot, extractors } from '../src/guide.js';

const run = (w, s, until) => { for (let i = 0; i < s * 20 && !until(); i++) S.step(w, 1 / 20); return until(); };
const pay = (w, cost, why) => assert.ok(run(w, 240, () => w.s.cash >= cost), `cannot afford ${why}: $${w.s.cash}`);
function layBelts(w, g) {
  for (const b of g.belts) {
    if (S.at(w, b.x, b.y)) { S.rotate(w, b.x, b.y, b.d); continue; }
    pay(w, S.costOf(w, 'belt'), 'a belt');
    assert.equal(S.place(w, 'belt', b.x, b.y, b.d), '');
  }
}
function putSmelter(w) {
  const g = smelterSpot(w, 'ore_iron');
  if (!g) return false;
  pay(w, S.costOf(w, 'smelter'), 'a smelter');
  assert.equal(S.replaceBelt(w, 'smelter', g.part.x, g.part.y), '');
  return true;
}
for (const biome of ['plains', 'canyon']) test(`following the pieces works on 60 ${biome} maps`, () => {
  for (let seed = 1; seed <= 60; seed++) {
    const w = S.makeWorld(S.newState(seed * 7919, biome));
    for (let n = 0; n < 3; n++) {
      const g = newExtractor(w, 'ore_iron');
      assert.ok(g, `no spot, seed ${seed}`);
      pay(w, S.costOf(w, 'extractor'), 'an extractor');
      assert.equal(S.place(w, 'extractor', g.part.x, g.part.y, g.part.d), '');
      const f = finishLine(w, 'ore_iron');
      if (f) { assert.equal(f.kind, 'belt'); layBelts(w, f); }
      assert.equal(finishLine(w, 'ore_iron'), null, `still loose, seed ${seed}`);
    }
    assert.ok(run(w, 240, () => w.s.ci >= 1), `contract 1, seed ${seed}`);
    pay(w, 40, 'the smelter tech');
    S.buyTech(w, 'smelter');
    let n = 0;
    while (n < 3 && putSmelter(w)) n++;
    assert.ok(n >= 1, `no smelter spot, seed ${seed}`);
    assert.ok(run(w, 400, () => w.s.ci >= 2), `plate order, seed ${seed}: ${JSON.stringify(w.s.cp)}`);
  }
});
test('it recovers from odd building', () => {
  const w = S.makeWorld(S.newState(7919, 'plains'));
  w.s.cash = 1e4;
  const g = newExtractor(w, 'ore_iron').part;
  S.place(w, 'extractor', g.x, g.y, (g.d + 2) & 3); // facing away
  const f = finishLine(w, 'ore_iron');
  assert.ok(f);
  if (f.kind === 'turn') S.rotate(w, g.x, g.y, f.part.d);
  const b = finishLine(w, 'ore_iron');
  if (b) { // a first belt laid sideways, then the line as shown
    S.place(w, 'belt', b.belts[0].x, b.belts[0].y, (b.belts[0].d + 1) & 3);
    const again = finishLine(w, 'ore_iron');
    if (again) layBelts(w, again);
  }
  assert.equal(finishLine(w, 'ore_iron'), null);
  assert.equal(extractors(w, 'ore_iron')[0].hub, true);
});
test('a machine dropped on a belt takes its place and its direction; too little cash changes nothing', () => {
  const w = S.makeWorld(S.newState(7919, 'plains'));
  w.s.tech.smelter = 1;
  S.recalc(w);
  const g = newExtractor(w, 'ore_iron').part, x = g.x + S.DX[g.d], y = g.y + S.DY[g.d];
  w.s.cash = 1000;
  S.place(w, 'belt', x, y, g.d);
  w.s.cash = 5;
  assert.notEqual(S.replaceBelt(w, 'smelter', x, y), '');
  assert.equal(S.at(w, x, y).t, 'belt');
  assert.equal(w.s.cash, 5);
  w.s.cash = 1000;
  assert.equal(S.replaceBelt(w, 'smelter', x, y), '');
  assert.equal(S.at(w, x, y).t, 'smelter');
  assert.equal(S.at(w, x, y).d, g.d);
});
