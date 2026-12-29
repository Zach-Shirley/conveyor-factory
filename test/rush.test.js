import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/sim.js';
import { CONTRACTS, contractAt } from '../src/data.js';
import { makeOffers, takeRush, skipRush, canMake, overdriveLeft, OVERDRIVE, OVERDRIVE_TIME, RUSH_FROM, RUSH_GAP } from '../src/rush.js';

function world(ci = 3, tier = 2, tech = { smelter: 1, splitter: 1, assembler: 1 }) {
  const s = S.newState(42); Object.assign(s, { ci, tier, tech, mapI: 1 });
  return S.makeWorld(s);
}
const run = (w, secs) => { for (let i = 0; i < secs * 20; i++) S.step(w, 1 / 20); };
/** Put items straight onto a belt that runs into the Hub. */
function deliver(w, item, n) {
  const hx = w.hub.x - 1, hy = w.hub.y + 1;
  if (!S.at(w, hx, hy)) S.place(w, 'belt', hx, hy, 0);
  for (let k = 0; k < n; k++) { S.at(w, hx, hy).items.push({ i: item, p: 1 }); S.step(w, 1 / 60); }
}

test('no offers before the first contracts are done', () => {
  const w = world(RUSH_FROM - 1, 1, { smelter: 1 });
  run(w, 30); assert.equal(w.s.rush, null);
});

test('offers: only what this factory can make, never what the contract already wants', () => {
  for (let ci = RUSH_FROM; ci < CONTRACTS.length + 5; ci++) for (const all of [false, true]) {
    const w = world(ci, Math.min(8, ci), all ? { smelter: 1, assembler: 1, forge: 1, fabricator: 1 } : { smelter: 1 });
    const o = makeOffers(w);
    assert.ok(o.length >= 2, `contract ${ci}: ${o.length} offers`);
    assert.equal(new Set(o.map(x => x.i)).size, o.length);
    for (const x of o) { assert.ok(canMake(w, x.i)); assert.ok(!contractAt(ci).needs[x.i]); assert.ok(x.n > 0 && x.cash > 0 && Number.isFinite(x.cash)); }
  }
});

test('an order the factory already covers is not offered while there is something else', () => {
  const w = world();
  for (let k = 0; k < 200; k++) for (const x of makeOffers(w, { ore_iron: 50, ore_copper: 50, stone: 50 })) assert.ok(!['ore_iron', 'ore_copper', 'stone'].includes(x.i), x.i);
});

test('finishing an order pays once, then new offers wait a while', () => {
  const w = world(); run(w, 8);
  assert.ok(w.s.rush.offers); assert.ok(takeRush(w, 0)); assert.equal(takeRush(w, 0), false);
  const j = w.s.rush.job, before = w.s.cash, spent = w.s.earned;
  deliver(w, j.i, j.n);
  assert.equal(w.s.rush.job, null); assert.equal(w.s.rush.done, 1);
  assert.ok(w.s.earned - spent >= j.cash); assert.ok(w.s.cash > before);
  run(w, RUSH_GAP - 5); assert.equal(w.s.rush.offers, null);
  run(w, 10); assert.ok(w.s.rush.offers);
});

test('running late takes nothing away', () => {
  const w = world(); run(w, 8); takeRush(w, 0);
  const cash = w.s.cash; run(w, w.s.rush.job.secs + 2);
  assert.equal(w.s.rush.job, null); assert.equal(w.s.cash, cash); assert.equal(w.s.rush.done, 0);
});

test('overdrive speeds the factory up, then ends', () => {
  const w = world(); run(w, 8);
  const speed = w.beltSpeed; takeRush(w, w.s.rush.offers.length - 1);
  assert.ok(w.s.rush.job.od); deliver(w, w.s.rush.job.i, w.s.rush.job.n);
  assert.equal(w.beltSpeed, speed * OVERDRIVE); assert.ok(overdriveLeft(w) > OVERDRIVE_TIME - 5);
  run(w, OVERDRIVE_TIME + 2); assert.equal(w.beltSpeed, speed);
});

test('saves: an order survives a reload, old saves load, broken data is dropped', () => {
  const w = world(); run(w, 8); takeRush(w, 1);
  const again = S.makeWorld(S.migrate(JSON.parse(S.serialize(w))));
  assert.equal(again.s.rush.job.i, w.s.rush.job.i); assert.equal(again.s.rush.job.end, w.s.rush.job.end);
  const old = JSON.parse(S.serialize(w)); delete old.rush;
  assert.equal(S.migrate(old).rush, null);
  assert.equal(S.migrate({ ...old, rush: { job: { i: 'nonsense', n: 3 }, offers: [{}] } }).rush.job, null);
});

test('turning offers down is free', () => {
  const w = world(); run(w, 8); const cash = w.s.cash;
  assert.ok(skipRush(w)); assert.equal(w.s.cash, cash); assert.equal(w.s.rush.offers, null);
});
