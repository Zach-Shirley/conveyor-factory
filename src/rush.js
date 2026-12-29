// Rush orders: beside the story contract, a buyer offers three jobs and you take one.
// Each wants something the main contract doesn't, so it is a choice of what to build next.
// Missing one costs nothing: whatever you delivered was sold as usual.
import { ITEMS, RECIPES, MACHINES, MAP_W, MAP_H, MAP_SIZES, contractAt } from './data.js';

export const RUSH_FROM = 2;        // contracts done before the first offer
export const RUSH_GAP = 75;        // game seconds between one order and the next offers
export const OVERDRIVE = 1.5;      // belts, drills and machines while the overdrive prize runs
export const OVERDRIVE_TIME = 120;

const machineOpen = (w, t) => { const m = MACHINES[t]; return !m.tech || !!w.s.tech[m.tech]; };
/** Can this factory make the item with the land, machines and recipes it has? */
export function canMake(w, item) {
  const r = RECIPES[item];
  if (!r) return hasOre(w, item);
  return w.s.tier >= r.tier && machineOpen(w, r.machine) && Object.keys(r.in).every(i => canMake(w, i));
}
function hasOre(w, item) {
  const k = w.s.mapI, size = MAP_SIZES[k], x0 = (MAP_W >> 1) - (size >> 1), y0 = (MAP_H >> 1) - (size >> 1);
  if (!w.oreSeen || w.oreSeen.k !== k) {
    const seen = {};
    for (let y = y0; y < y0 + size; y++) for (let x = x0; x < x0 + size; x++) { const o = w.ore[y * MAP_W + x]; if (o) seen[o] = 1; }
    w.oreSeen = { k, seen };
  }
  return !!w.oreSeen.seen[item];
}
export function overdriveLeft(w) { const r = w.s.rush; return r && r.od ? Math.max(0, r.od - w.s.time) : 0; }

const nice = n => { const p = n < 50 ? 5 : n < 200 ? 10 : n < 1000 ? 50 : 100; return Math.max(5, Math.round(n / p) * p); };
const round2 = v => { const p = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) - 1)); return Math.round(v / p) * p; };
/** What two busy machines (or four drills) turn out in this many seconds. */
function output(w, item, secs) {
  const r = RECIPES[item], fx = w.fxBase;
  return r ? 2 * secs * r.out * fx.mach / r.time : 4 * secs * 0.5 * fx.ext;
}
/** `per`: what reaches the Hub now, per second. An order the factory already covers is no choice, so it is only a last resort. */
export function makeOffers(w, per = {}, rnd = Math.random) {
  const s = w.s, c = contractAt(s.ci);
  const can = Object.keys(ITEMS).filter(i => !c.needs[i] && canMake(w, i)).sort((a, b) => ITEMS[b].value - ITEMS[a].value);
  const fresh = can.filter(i => (per[i] || 0) * 240 < output(w, i, 240) * 0.3);
  const all = fresh.length > 1 ? fresh : can;
  // one dear, one middling, one simple
  const third = Math.max(1, Math.ceil(all.length / 3));
  const groups = [all.slice(0, third), all.slice(third, third * 2), all.slice(third * 2)];
  const secs = [480, 360, 270], share = [0.26, 0.27, 0.23], floor = [0.2, 0.12, 0.07], out = [];
  groups.forEach((g, k) => {
    if (!g.length) return;
    const i = g[Math.floor(rnd() * g.length)];
    const n = nice(output(w, i, secs[k]) * share[k]);
    out.push({ i, n, secs: secs[k], cash: round2(Math.max(n * ITEMS[i].value * w.fxBase.market * 3, c.reward * floor[k])) });
  });
  // the simplest job also pays in speed
  if (out.length > 1) out[out.length - 1].od = 1;
  return out;
}
export function takeRush(w, k) {
  const r = w.s.rush;
  if (!r || r.job || !r.offers || !r.offers[k]) return false;
  r.job = { ...r.offers[k], have: 0, end: w.s.time + r.offers[k].secs };
  r.offers = null;
  return true;
}
export function skipRush(w) {
  const r = w.s.rush;
  if (!r || !r.offers) return false;
  r.offers = null; r.next = w.s.time + RUSH_GAP;
  return true;
}
/** One item reached the Hub. Returns the order when this finishes it. */
export function rushSold(w, item) {
  const s = w.s, j = s.rush && s.rush.job;
  if (!j || j.i !== item || ++j.have < j.n) return null;
  s.cash += j.cash; s.earned += j.cash;
  s.rush.done = (s.rush.done || 0) + 1;
  s.rush.job = null; s.rush.next = s.time + RUSH_GAP;
  if (j.od) s.rush.od = s.time + OVERDRIVE_TIME;
  return j;
}
/** Once a game second. Returns 'offers', 'late' or 'odEnd' when something changed. */
export function rushTick(w, rates) {
  const s = w.s;
  if (s.ci < RUSH_FROM) return null;
  const r = s.rush || (s.rush = { next: s.time + 5, done: 0, od: 0, job: null, offers: null });
  if (r.od && r.od <= s.time) { r.od = 0; return 'odEnd'; }
  if (r.job) {
    if (s.time < r.job.end) return null;
    r.job = null; r.next = s.time + RUSH_GAP;
    return 'late';
  }
  if (!r.offers && s.time >= r.next) {
    const o = makeOffers(w, rates ? rates() : {});
    if (o.length) { r.offers = o; return 'offers'; }
    r.next = s.time + 30;
  }
  return null;
}
/** A save from any version: keep only what still makes sense. */
export function cleanRush(r) {
  if (!r || typeof r !== 'object') return null;
  const ok = o => !!o && !!ITEMS[o.i] && o.n > 0 && o.cash >= 0;
  const offers = Array.isArray(r.offers) && r.offers.length && r.offers.every(ok) ? r.offers : null;
  return { next: +r.next || 0, done: r.done | 0, od: +r.od || 0, job: ok(r.job) && r.job.end > 0 ? r.job : null, offers };
}
