import {
  GAME_ID, BIOMES, ITEMS, RECIPES, MACHINES, TOOL_ORDER, TECH, ACHIEVEMENTS, CONTRACTS, MAP_SIZES, MAP_W, MAP_H, contractAt,
} from './data.js';
import * as S from './sim.js';
import { takeRush, skipRush, overdriveLeft, OVERDRIVE, OVERDRIVE_TIME } from './rush.js';
import { render, drawMachine, itemSprite } from './render.js';
import { sfx, unlock, muted, setMuted } from './audio.js';
import { fmt, fmtTime } from './fmt.js';
import { finishLine, newExtractor, smelterSpot } from './guide.js';

const SAVE_KEY = GAME_ID + '.save';
const $ = (id) => document.getElementById(id);
const cv = $('cv'), g = cv.getContext('2d');

// ---------- load ----------
let w, offlineReport = null;
function load() {
  let st = null;
  try { const raw = localStorage.getItem(SAVE_KEY); if (raw) st = S.migrate(JSON.parse(raw)); } catch (e) { console.warn('save unreadable', e); }
  const fresh = !st;
  if (!st) st = S.newState();
  w = S.makeWorld(st);
  if (!fresh) {
    const away = (Date.now() - (st.savedAt || Date.now())) / 1000;
    offlineReport = S.applyOffline(w, away);
    if (offlineReport && offlineReport.n > 0) S.markAch(w, 'offline');
  }
  return fresh;
}
const fresh = load();
let begun = false;
function save() {
  if (!begun) return;
  try { S.snapshotRates(w); localStorage.setItem(SAVE_KEY, S.serialize(w)); } catch (e) { console.warn('save failed', e); }
}

// ---------- view ----------
const view = { plan: null, del: null, box: null, bpGhost: null, sel: null, floaters: [], hiTiles: null, lastSale: 0 };
const cam = { x: MAP_W / 2, y: MAP_H / 2, z: 40 };
let W = 0, H = 0, DPR = 1;
const TOP = () => $('top').offsetHeight, BOT = () => $('bottom').offsetHeight;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
}
window.addEventListener('resize', resize);
resize();
function fitMap(whole) {
  const size = MAP_SIZES[w.s.mapI];
  const availH = H - TOP() - BOT();
  // Phone: fill the screen with the land. Desktop: show the land plus a ring of locked ground, at a calmer zoom
  // (or, when the land has just grown, all of it).
  const span = W >= 700 ? (whole ? size + 3 : Math.min(size, 20) + 8) : Math.min(size, 15) + 1;
  cam.z = clampZ(Math.min(W / span, availH / span, W >= 700 ? 40 : 96));
  cam.x = MAP_W / 2; cam.y = MAP_H / 2 + (BOT() - TOP()) / 2 / cam.z;
}
// Glide the camera to a fitted view of the land (after it grows).
let camAnim = null;
function glideToLand() {
  const from = { x: cam.x, y: cam.y, z: cam.z };
  fitMap(true); const to = { x: cam.x, y: cam.y, z: cam.z };
  Object.assign(cam, from);
  camAnim = { from, to, t: 0 };
}
function camTick(dt) {
  if (!camAnim) return;
  if (ptrs.size) { camAnim = null; return; }        // the player grabbed the map: stop gliding
  camAnim.t = Math.min(1, camAnim.t + dt / 0.9);
  const k = camAnim.t < 0.5 ? 2 * camAnim.t * camAnim.t : 1 - Math.pow(-2 * camAnim.t + 2, 2) / 2;
  const { from, to } = camAnim;
  cam.x = from.x + (to.x - from.x) * k; cam.y = from.y + (to.y - from.y) * k;
  cam.z = Math.exp(Math.log(from.z) + (Math.log(to.z) - Math.log(from.z)) * k);
  if (camAnim.t >= 1) camAnim = null;
}
function clampZ(z) { return Math.max(12, Math.min(96, z)); }
function clampCam() {
  const b = S.unlockedBounds(w.s.mapI);
  cam.x = Math.max(b.x0 - 2, Math.min(b.x1 + 3, cam.x));
  cam.y = Math.max(b.y0 - 2, Math.min(b.y1 + 3, cam.y));
}
const toWorld = (px, py) => ({ x: (px - W / 2) / cam.z + cam.x, y: (py - H / 2) / cam.z + cam.y });
const toTile = (px, py) => { const p = toWorld(px, py); return { x: Math.floor(p.x), y: Math.floor(p.y) }; };

// ---------- tools ----------
let tool = 'hand', rot = 0;
// Blueprint held by the Copy tool (kept in the save so it survives reloads).
let bp = validBp(w.s.bp) ? w.s.bp : null, bpAt = null;
function validBp(b) { return b && Array.isArray(b.parts) && b.parts.length && b.parts.every(p => MACHINES[p.t] && Number.isInteger(p.x) && Number.isInteger(p.y)); }
function setBp(b) { bp = b; w.s.bp = b || undefined; bpAt = null; view.bpGhost = null; refreshTools(); }
const toolsEl = $('tools');
function buildTools() {
  toolsEl.innerHTML = '';
  const add = (id, label, draw) => {
    const b = document.createElement('button');
    b.className = 'tool'; b.dataset.tool = id;
    const c = document.createElement('canvas'); c.width = c.height = 68;
    const cg = c.getContext('2d'); cg.scale(2, 2); draw(cg);
    b.append(c);
    const sm = document.createElement('small'); sm.textContent = label; b.append(sm);
    if (MACHINES[id]) { const cs = document.createElement('span'); cs.className = 'cost'; b.append(cs); }
    b.addEventListener('click', () => pickTool(id));
    toolsEl.append(b);
  };
  add('hand', 'Hand', (cg) => { cg.font = '22px system-ui'; cg.textAlign = 'center'; cg.textBaseline = 'middle'; cg.fillText('✋', 17, 18); });
  for (const t of TOOL_ORDER) add(t, MACHINES[t].name, (cg) => drawMachine(cg, t, 1, 1, 32, 0, { phase: 0.3 }));
  add('copy', 'Copy', (cg) => { cg.strokeStyle = '#ffe08a'; cg.lineWidth = 2.5; cg.setLineDash([4, 3]); cg.strokeRect(6, 6, 16, 16); cg.setLineDash([]); cg.fillStyle = '#ffe08a'; cg.fillRect(14, 14, 15, 15); cg.fillStyle = '#1f1418'; cg.fillRect(17, 17, 9, 9); });
  add('delete', 'Remove', (cg) => { cg.strokeStyle = '#ff5468'; cg.lineWidth = 4; cg.lineCap = 'round'; cg.beginPath(); cg.moveTo(9, 9); cg.lineTo(25, 25); cg.moveTo(25, 9); cg.lineTo(9, 25); cg.stroke(); });
}
buildTools();
function refreshTools() {
  for (const b of toolsEl.children) {
    const id = b.dataset.tool;
    b.classList.toggle('sel', id === tool);
    if (id === 'copy') { const sm = b.querySelector('small'); const txt = bp ? 'Paste' : 'Copy'; if (sm.textContent !== txt) sm.textContent = txt; }
    if (MACHINES[id]) {
      const lock = !S.toolUnlocked(w, id);
      b.classList.toggle('locked', lock);
      const c = S.costOf(w, id);
      const cs = b.querySelector('.cost');
      const txt = lock ? 'Tech' : '$' + fmt(c);
      if (cs.textContent !== txt) cs.textContent = txt;
      cs.style.color = !lock && w.s.cash < c ? '#c98a8a' : '';
    }
  }
}
function pickTool(id) {
  unlock();
  if (id === 'copy') {
    sfx.click(); view.sel = null; closeSheet(true);
    if (tool === 'copy' && bp) { setBp(null); hint('Copy: drag over machines to copy them.'); return; }
    if (tool === 'copy') { tool = 'hand'; refreshTools(); return; }
    tool = 'copy'; bpAt = null; refreshTools();
    hint(bp ? bpHint() : 'Copy: drag a box over machines to copy them.');
    return;
  }
  if (MACHINES[id] && !S.toolUnlocked(w, id)) { toast(`${MACHINES[id].name} is locked — buy it in Tech.`, 'bad'); sfx.bad(); openTech(); return; }
  tool = (tool === id && id !== 'hand') ? 'hand' : id;
  sfx.click();
  view.sel = null; closeSheet(true);
  refreshTools();
  if (MACHINES[tool]) hint(`${MACHINES[tool].name}: ${MACHINES[tool].desc}`);
}
function setRot(d) {
  rot = d & 3;
  $('rotArrow').style.transform = `rotate(${rot * 90}deg)`;
}
$('btnRotate').addEventListener('click', () => {
  unlock();
  if (tool === 'copy' && bp) {
    // keep the ghost centred where it was
    const c = bpAt && { x: bpAt.x + (bp.w >> 1), y: bpAt.y + (bp.h >> 1) };
    setBp(S.rotateBlueprint(bp));
    if (c) bpAt = { x: c.x - (bp.w >> 1), y: c.y - (bp.h >> 1) };
  } else if (view.sel) {
    S.rotate(w, view.sel.x, view.sel.y);
    const m = S.at(w, view.sel.x, view.sel.y);
    if (m) setRot(m.d);
    if (sheetKind === 'inspect') openInspect(view.sel.x, view.sel.y);
  } else setRot(rot + 1);
  sfx.rotate();
});
setRot(0);

// ---------- input ----------
const ptrs = new Map();
let gesture = null; // {mode, ...}
let hover = null;

cv.addEventListener('pointerdown', (e) => {
  unlock();
  cv.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 2) {
    // pinch: cancel any one-finger action
    const [a, b] = [...ptrs.values()];
    gesture = { mode: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), z0: cam.z, mid: toWorld((a.x + b.x) / 2, (a.y + b.y) / 2) };
    view.plan = null; view.del = null;
    return;
  }
  if (ptrs.size > 2) return;
  const t = toTile(e.clientX, e.clientY);
  const base = { sx: e.clientX, sy: e.clientY, cx: cam.x, cy: cam.y, t0: performance.now(), tile: t, moved: false, pt: e.pointerType };
  if (e.pointerType === 'mouse' && (e.button === 1 || e.button === 2)) { gesture = { ...base, mode: 'pan' }; return; }
  if (tool === 'belt') { gesture = { ...base, mode: 'belt', path: [t] }; updatePlan(); }
  else if (tool === 'delete') { gesture = { ...base, mode: 'del', tiles: [t] }; view.del = [t]; }
  else if (tool === 'copy' && !bp) { gesture = { ...base, mode: 'box', a: t, b: t }; view.box = { a: t, b: t }; }
  else gesture = { ...base, mode: 'tap' };
});
cv.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse' && !ptrs.size) { hover = toTile(e.clientX, e.clientY); return; }
  if (!ptrs.has(e.pointerId)) return;
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (!gesture) return;
  if (gesture.mode === 'pinch') {
    const [a, b] = [...ptrs.values()];
    if (!b) return;
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    cam.z = clampZ(gesture.z0 * d / Math.max(20, gesture.d0));
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    cam.x = gesture.mid.x - (mx - W / 2) / cam.z; cam.y = gesture.mid.y - (my - H / 2) / cam.z;
    clampCam();
    return;
  }
  const dist = Math.hypot(e.clientX - gesture.sx, e.clientY - gesture.sy);
  if (dist > 9) gesture.moved = true;
  if (gesture.mode === 'tap' && gesture.moved) gesture.mode = 'pan';
  if (gesture.mode === 'pan') {
    cam.x = gesture.cx - (e.clientX - gesture.sx) / cam.z;
    cam.y = gesture.cy - (e.clientY - gesture.sy) / cam.z;
    clampCam();
  } else if (gesture.mode === 'belt') {
    extendPath(gesture.path, toTile(e.clientX, e.clientY));
    updatePlan();
  } else if (gesture.mode === 'box') {
    gesture.b = toTile(e.clientX, e.clientY); view.box = { a: gesture.a, b: gesture.b };
  } else if (gesture.mode === 'del') {
    const t = toTile(e.clientX, e.clientY);
    if (!gesture.tiles.some(p => p.x === t.x && p.y === t.y)) { gesture.tiles.push(t); view.del = gesture.tiles; }
  }
});
function endPointer(e) {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId);
  if (!gesture) return;
  if (gesture.mode === 'pinch') { if (ptrs.size === 0) gesture = null; return; }
  if (e.type === 'pointercancel') { gesture = null; view.plan = null; view.del = null; view.box = null; return; }
  const gs = gesture; gesture = null;
  if (gs.mode === 'tap') onTap(gs.tile, gs.pt);
  else if (gs.mode === 'box') {
    view.box = null;
    const b = S.captureBlueprint(w, gs.a.x, gs.a.y, gs.b.x, gs.b.y);
    if (!b) { toast('Nothing to copy there — drag a box over machines.', 'bad'); sfx.bad(); }
    else { setBp(b); sfx.place(); $('toasts').replaceChildren(); toast(bpHint()); }
  }
  else if (gs.mode === 'belt') commitBelt(gs.path);
  else if (gs.mode === 'del') { let n = 0; for (const t of gs.tiles) if (S.remove(w, t.x, t.y)) n++; if (n) { sfx.remove(); if (view.sel && !S.at(w, view.sel.x, view.sel.y)) { view.sel = null; closeSheet(true); } } view.del = null; }
  view.plan = null;
}
cv.addEventListener('pointerup', endPointer);
cv.addEventListener('pointercancel', endPointer);
cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hover = null; });
cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  const before = toWorld(e.clientX, e.clientY);
  cam.z = clampZ(cam.z * Math.pow(1.0015, -e.deltaY));
  cam.x = before.x - (e.clientX - W / 2) / cam.z; cam.y = before.y - (e.clientY - H / 2) / cam.z;
  clampCam();
}, { passive: false });

function extendPath(path, t) {
  let last = path[path.length - 1];
  let guard = 0;
  while ((last.x !== t.x || last.y !== t.y) && guard++ < 200) {
    const dx = t.x - last.x, dy = t.y - last.y;
    const nx = Math.abs(dx) >= Math.abs(dy) ? last.x + Math.sign(dx) : last.x;
    const ny = Math.abs(dx) >= Math.abs(dy) ? last.y : last.y + Math.sign(dy);
    const prev = path[path.length - 2];
    if (prev && prev.x === nx && prev.y === ny) path.pop();
    else path.push({ x: nx, y: ny });
    last = path[path.length - 1];
  }
}
function dirTo(a, b) { return b.x > a.x ? 0 : b.y > a.y ? 1 : b.x < a.x ? 2 : 3; }
function pathDirs(path) {
  return path.map((p, i) => {
    if (i < path.length - 1) return dirTo(p, path[i + 1]);
    if (path.length > 1) return dirTo(path[i - 1], p);
    return rot;
  });
}
function updatePlan() {
  const path = gesture.path, dirs = pathDirs(path);
  let cash = w.s.cash;
  view.plan = path.map((p, i) => {
    const m = S.at(w, p.x, p.y);
    if (m && m.t !== 'belt') return null;
    if (!m) {
      if (!S.inBounds(w, p.x, p.y) || cash < S.costOf(w, 'belt')) return { x: p.x, y: p.y, bad: true };
      cash -= S.costOf(w, 'belt');
    }
    return { x: p.x, y: p.y, t: 'belt', d: dirs[i] };
  }).filter(Boolean);
}
// Does anything besides the drag's previous tile push items into tile p?
function fedFromElsewhere(p, prev) {
  for (let k = 0; k < 4; k++) {
    const x = p.x + S.DX[k], y = p.y + S.DY[k];
    if (x === prev.x && y === prev.y) continue;
    const n = S.at(w, x, y);
    if (n && n.t !== 'hub' && n.d === ((k + 2) & 3)) return true;
  }
  return false;
}
function commitBelt(path) {
  view.plan = null;
  if (path.length === 1) {
    const p = path[0], m = S.at(w, p.x, p.y);
    if (m && m.t === 'belt') { S.rotate(w, p.x, p.y); setRot(m.d); sfx.rotate(); return; }
    if (m) { onTap(p); return; }
  }
  const dirs = pathDirs(path);
  let placed = 0, why = '';
  path.forEach((p, i) => {
    const m = S.at(w, p.x, p.y);
    if (m && m.t === 'belt') {
      // Ending a drag on an existing belt joins it: keep its direction (unless it points back up the drag).
      // A loose belt end that nothing else feeds just turns to follow the drag.
      if (i === path.length - 1 && path.length > 1 && m.d !== ((dirs[i] + 2) & 3) && fedFromElsewhere(p, path[i - 1])) return;
      if (m.d !== dirs[i]) S.rotate(w, p.x, p.y, dirs[i]);
      return;
    }
    if (m) return;
    const r = S.place(w, 'belt', p.x, p.y, dirs[i]);
    if (r) why = why || r; else placed++;
  });
  if (path.length > 1) setRot(dirs[dirs.length - 1]);
  if (placed) sfx.belt();
  if (why && why !== 'Occupied') { toast(why, 'bad'); sfx.bad(); }
}
function bpHint() {
  const n = bp.parts.length;
  return `Blueprint: ${n} machine${n > 1 ? 's' : ''}. ${matchMedia('(pointer: fine)').matches ? 'Click to build it' : 'Tap to preview, tap the same spot to build'}. ⟳ turns it. Tap Paste again for a new copy.`;
}
function bpAnchor(t) { return { x: t.x - (bp.w >> 1), y: t.y - (bp.h >> 1) }; }
function doPaste(a) {
  const r = S.pasteBlueprint(w, bp, a.x, a.y);
  if (r.placed) {
    sfx.place(); S.markAch(w, 'blueprint');
    view.floaters.push({ x: a.x + bp.w / 2, y: a.y, text: '-$' + fmt(r.cost), age: 0, life: 1.1, color: '#ff9aa6' });
  }
  const sk = Object.entries(r.skipped).filter(([k]) => k !== 'Occupied');
  if (!r.placed) { toast(sk.length ? sk[0][0] : 'Nothing placed — that spot is full.', 'bad'); sfx.bad(); }
  else if (sk.length) toast(`Built ${r.placed}; skipped ${sk.map(([k, n]) => `${n} (${k.toLowerCase()})`).join(', ')}.`, 'bad');
}
function onTap(t, pt) {
  const m = S.at(w, t.x, t.y);
  if (tool === 'copy') {
    if (!bp) return;
    const a = bpAnchor(t);
    if (pt === 'mouse' || (bpAt && bpAt.x === a.x && bpAt.y === a.y)) { doPaste(a); bpAt = pt === 'mouse' ? null : a; }
    else bpAt = a;
    return;
  }
  if (tool === 'hand' || tool === 'delete') {
    if (tool === 'delete') return;
    if (!m) { view.sel = null; closeSheet(true); return; }
    if (m.t === 'hub') { openContracts(); return; }
    view.sel = { x: m.x, y: m.y }; setRot(m.d);
    openInspect(m.x, m.y);
    return;
  }
  // machine tools
  // any machine but an extractor dropped on a belt takes the belt's place, facing the way it ran
  if (m && m.t === 'belt' && tool !== 'extractor') {
    const d = m.d;
    const why = S.replaceBelt(w, tool, t.x, t.y);
    if (why) { toast(why, 'bad'); sfx.bad(); return; }
    sfx.place(); setRot(d);
    if (tutDone()) toast(`${MACHINES[tool].name} put in the belt's place, facing the same way`, 'gold');
    if (tool === 'sorter') { view.sel = { x: t.x, y: t.y }; openInspect(t.x, t.y); }
    return;
  }
  if (m) {
    if (m.t === tool) { S.rotate(w, t.x, t.y, rot); sfx.rotate(); return; }
    if (m.t !== 'hub') { view.sel = { x: m.x, y: m.y }; openInspect(m.x, m.y); }
    return;
  }
  const r = S.place(w, tool, t.x, t.y, rot);
  if (r) { toast(r, 'bad'); sfx.bad(); }
  else {
    sfx.place();
    view.floaters.push({ x: t.x + 0.5, y: t.y, text: '-$' + fmt(S.costOf(w, tool)), age: 0, life: 0.9, color: '#ff9aa6' });
    if (tool === 'extractor' && !w.s.tips.ext && S.costOf(w, 'extractor') >= MACHINES.extractor.cost * 2) {
      w.s.tips.ext = 1;
      toast(`Extractors cost more the more you own (next $${fmt(S.costOf(w, 'extractor'))}). Drill upgrades in Tech get more from each one.`, 'gold');
    }
    if (tool === 'bridge') {
      const me = S.at(w, t.x, t.y);
      const pair = me.partner || w.list.find(o => o.t === 'bridge' && o.partner === me);
      if (pair) { const n = Math.abs(pair.x - me.x) + Math.abs(pair.y - me.y) - 1; toast(`Bridges linked: items jump ${n} tile${n > 1 ? 's' : ''}`, 'gold'); }
      else toast('Now a second bridge facing the same way, 2–5 tiles ahead');
    }
  }
}

// keyboard
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (k === 'b') pickTool('copy');
  else if (k === 'r' && tool === 'copy' && bp) $('btnRotate').click();
  else if (k === 'r') { if (view.sel) $('btnRotate').click(); else { setRot(rot + (e.shiftKey ? 3 : 1)); sfx.rotate(); } }
  else if (k === 'escape') { if (sheetKind) closeSheet(); else pickTool('hand'); }
  else if (k === 'x' || k === 'delete') pickTool('delete');
  else if (k === 'h' || k === '0') pickTool('hand');
  else if (k === 'p' || k === ' ') { e.preventDefault(); togglePause(); }
  else if (k === 'm') toggleMute();
  else if (k === 't') openTech();
  else if (k === 'c') openContracts();
  else if (k === 'q' && hover) { const m = S.at(w, hover.x, hover.y); if (m && MACHINES[m.t]) { pickTool(m.t); setRot(m.d); } }
  else { const t = TOOL_ORDER.find(id => MACHINES[id].key === k); if (t) pickTool(t); }
});

// ---------- top bar ----------
$('btnTech').addEventListener('click', () => { unlock(); openTech(); });
$('contractChip').addEventListener('click', () => { unlock(); openContracts(); });
$('btnMenu').addEventListener('click', () => { unlock(); openMenu(); });
$('btnPause').addEventListener('click', () => { unlock(); togglePause(); });
$('btnMute').addEventListener('click', () => { unlock(); toggleMute(); });
function togglePause() { w.s.paused = !w.s.paused; refreshTop(); save(); }
function toggleMute() { setMuted(!muted); refreshTop(); }
function refreshTop() {
  $('btnPause').textContent = w.s.paused ? '▶' : '❚❚';
  $('btnPause').classList.toggle('on', w.s.paused);
  $('pausedBanner').hidden = !w.s.paused;
  $('btnMute').textContent = muted ? '✕♪' : '♪';
  $('btnMute').classList.toggle('on', muted);
}
let lastTopUpdate = 0;
function updateTop() {
  $('cash').textContent = '$' + fmt(w.s.cash);
  const r = S.rates(w, 30);
  $('rate').textContent = `+$${fmt(r.cash, 1)}/s · ${fmt(r.n * 60)}/min`;
  const c = contractAt(w.s.ci);
  let have = 0, need = 0;
  for (const [i, n] of Object.entries(c.needs)) { have += Math.min(n, w.s.cp[i] || 0); need += n; }
  // each item: its picture, count and name; built once per contract, then only the counts change
  const el = $('cTitle'), list = Object.entries(c.needs), key = w.s.ci + ':' + list.join();
  if (el.dataset.key !== key) {
    el.dataset.key = key; el.classList.toggle('two', list.length > 1);
    el.innerHTML = `<i class="num">#${w.s.ci + 1}</i>` + list.map(([i]) => `<span class="want">${icon(i, 16)}<b></b> <em>${ITEMS[i].name}</em></span>`).join('');
    hydrateIcons(el);
  }
  el.querySelectorAll('.want b').forEach((b, k) => { const [i, n] = list[k], t = `${fmt(w.s.cp[i] || 0)}/${fmt(n)}`; if (b.textContent !== t) b.textContent = t; });
  $('cBar').style.width = (100 * have / need).toFixed(1) + '%';
  updateRush();
  $('btnTech').classList.toggle('can', TECH.some(t => S.techState(w, t) === 'buy'));
  refreshTools();
}

// ---------- toasts / hints ----------
function toast(text, kind = '') {
  const d = document.createElement('div'); d.className = 'toast ' + kind; d.textContent = text;
  for (const o of [...$('toasts').children]) if (o.textContent === text) o.remove();   // the same words never pile up
  $('toasts').append(d);
  while ($('toasts').children.length > 3) $('toasts').firstChild.remove();
  setTimeout(() => d.remove(), kind === 'gold' ? 3800 : 2200);
}
let lastHint = '';
function hint(text) { if (w.s.tut < TUT.length && !tutDone()) return; if (text !== lastHint) { lastHint = text; toast(text); setTimeout(() => { lastHint = ''; }, 2500); } }

// ---------- sheets ----------
let sheetKind = null, sheetOpenedAt = 0;
function openSheet(kind, html) {
  if (!sheetKind) sheetOpenedAt = performance.now();
  sheetKind = kind;
  $('sheetBody').innerHTML = html;
  // the inspect card sits above the toolbar, so Rotate and the tools stay in reach
  const peek = kind === 'inspect';
  $('sheetWrap').classList.toggle('peek', peek);
  if (peek) $('sheetWrap').style.bottom = $('bottom').offsetHeight + 'px'; else $('sheetWrap').style.bottom = '';
  $('sheetWrap').hidden = false;
  hydrateIcons($('sheetBody'));
}
function closeSheet(keepSel) {
  $('sheetWrap').hidden = true; sheetKind = null;
  if (!keepSel) view.sel = null;
}
$('sheetClose').addEventListener('click', () => closeSheet());
// The tap that opens a sheet is followed by a click on the backdrop; ignore that one.
$('sheetWrap').addEventListener('click', (e) => { if (e.target === $('sheetWrap') && performance.now() - sheetOpenedAt > 400) closeSheet(); });
function icon(id, size = 24) { return `<canvas data-item="${id}" width="${size * 2}" height="${size * 2}"></canvas>`; }
function hydrateIcons(root) {
  for (const c of root.querySelectorAll('canvas[data-item]')) {
    const cg = c.getContext('2d');
    cg.drawImage(itemSprite(c.dataset.item, c.width), 0, 0);
  }
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function openContracts() {
  const s = w.s, c = contractAt(s.ci);
  let h = `<h2>Contract #${s.ci + 1}: ${esc(c.text)}</h2><p>Deliver to the Hub. Everything you deliver also sells for cash.</p>`;
  for (const [i, n] of Object.entries(c.needs)) {
    const have = Math.min(n, s.cp[i] || 0);
    h += `<div class="need">${icon(i)}<span>${ITEMS[i].name}</span><span class="bar"><i style="width:${100 * have / n}%"></i></span><span class="n">${fmt(have)} / ${fmt(n)}</span></div>`;
  }
  // how each item is made, so no contract leaves the player guessing which machine to use
  const how = Object.keys(c.needs).map(i => { const r = RECIPES[i]; if (!r || !r.in) return '';
    return `<b>${ITEMS[i].name}</b>: ${Object.entries(r.in).map(([k, n]) => `${n} ${ITEMS[k].name.toLowerCase()}`).join(' + ')} in ${/^[AEIOU]/.test(MACHINES[r.machine].name) ? "an" : "a"} <b>${MACHINES[r.machine].name}</b>`; }).filter(Boolean);
  if (how.length) h += `<p style="font-size:13px;color:var(--dim)">${how.join('<br>')}</p>`;
  const unl = [];
  unl.push('$' + fmt(c.reward));
  if (c.tier) unl.push(`Tier ${c.tier} tech`);
  if (c.map) unl.push(`land grows to ${MAP_SIZES[c.map]}×${MAP_SIZES[c.map]}`);
  if (c.grant) unl.push(c.grant.map(t => TECH.find(x => x.id === t).name).join(', ') + ' tech free');
  h += `<p><b>Reward:</b> ${unl.join(' · ')}</p>`;
  if (c.tip) h += `<p style="border-left:3px solid var(--gold);padding-left:8px">${c.tip}</p>`;
  const next = contractAt(s.ci + 1);
  h += `<h3>Next up</h3><p>#${s.ci + 2} ${esc(next.text)}: ${Object.entries(next.needs).map(([i, n]) => `${fmt(n)} ${ITEMS[i].name}`).join(', ')}</p>`;
  const r = S.rates(w, 30);
  h += `<h3>Factory</h3><div class="stat"><span>Income</span><b>$${fmt(r.cash, 1)}/s</b></div><div class="stat"><span>Delivered per minute</span><b>${fmt(r.n * 60)}</b></div>`;
  const top = Object.entries(r.items).sort((a, b) => b[1] * ITEMS[b[0]].value - a[1] * ITEMS[a[0]].value).slice(0, 6);
  for (const [i, v] of top) h += `<div class="stat"><span>${ITEMS[i].name}</span><span>${fmt(v * 60)}/min · $${fmt(v * S.itemPrice(w, i), 1)}/s</span></div>`;
  h += `<div class="stat"><span>Contracts done</span><b>${s.ci} / ${CONTRACTS.length}${s.ci >= CONTRACTS.length ? ' + endless' : ''}</b></div>`;
  h += `<div class="stat"><span>Tech tier</span><b>${s.tier}</b></div><div class="stat"><span>Land</span><b>${MAP_SIZES[s.mapI]}×${MAP_SIZES[s.mapI]}</b></div>`;
  openSheet('contracts', h);
}

// ---------- rush orders ----------
const mmss = (t) => { t = Math.ceil(t); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
let rushKey = '';
function updateRush() {
  const r = w.s.rush, chip = $('rushChip'), od = overdriveLeft(w), j = r && r.job;
  const show = !!r && tutDone() && (!!j || !!r.offers || od > 0);
  chip.hidden = !show; document.body.classList.toggle('rushing', show);
  if (!show) { rushKey = ''; return; }
  const key = j ? 'job' + j.i + j.n : r.offers ? 'offer' + r.offers.map(o => o.i + o.n).join() : 'od';
  if (key !== rushKey) {
    rushKey = key;
    chip.innerHTML = j ? `${icon(j.i)}<span class="n"></span><span class="bar"><i></i></span><span class="tm"></span>`
      : r.offers ? `${r.offers.map(o => icon(o.i)).join('')}<span class="go">Pick a rush order</span>`
      : '<span>⚡ Overdrive</span><span class="bar"><i></i></span><span class="tm"></span>';
    hydrateIcons(chip);
    chip.classList.toggle('new', !j && !!r.offers);
  }
  const bar = chip.querySelector('.bar i'), tm = chip.querySelector('.tm');
  if (j) {
    const left = Math.max(0, j.end - w.s.time);
    chip.querySelector('.n').textContent = `${fmt(j.have)}/${fmt(j.n)} ${ITEMS[j.i].name}`;
    bar.style.width = (100 * j.have / j.n).toFixed(1) + '%';
    tm.textContent = mmss(left); tm.classList.toggle('low', left < 30);
  } else if (!r.offers) { bar.style.width = (100 * od / OVERDRIVE_TIME).toFixed(1) + '%'; tm.textContent = mmss(od); }
}
function madeFrom(i) {
  const r = RECIPES[i];
  if (!r) return 'Straight from the drills';
  return `${Object.entries(r.in).map(([k, n]) => `${n} ${icon(k, 20)}`).join(' + ')} in ${/^[AEIOU]/.test(MACHINES[r.machine].name) ? 'an' : 'a'} ${MACHINES[r.machine].name}`;
}
function openRush() {
  const r = w.s.rush; if (!r) return;
  if (r.job) {
    const j = r.job;
    openSheet('rush', `<h2>Rush order</h2><div class="need">${icon(j.i)}<span>${ITEMS[j.i].name}</span><span class="bar"><i style="width:${100 * j.have / j.n}%"></i></span><span class="n">${fmt(j.have)} / ${fmt(j.n)}</span></div>
    <div class="rush"><div class="ins">${madeFrom(j.i)}</div></div><p>Deliver them to the Hub within <b>${mmss(Math.max(0, j.end - w.s.time))}</b> for <b style="color:var(--gold)">$${fmt(j.cash)}</b>${j.od ? ' and an overdrive' : ''}. If time runs out you lose nothing: everything you delivered was sold as usual.</p>`);
  } else if (r.offers) {
    const per = S.rates(w, 30).items;
    openSheet('rush', `<h2>Rush orders</h2><p>Pick one. The clock starts when you do.</p><div class="rush">${r.offers.map((o, k) => `<button class="card" data-k="${k}">${icon(o.i, 40)}<span class="big">${fmt(o.n)} ${ITEMS[o.i].name}</span><span class="ins">${madeFrom(o.i)}</span><span class="d">In ${mmss(o.secs)}: ${fmt(Math.ceil(o.n / o.secs * 60))} a minute. You deliver ${fmt((per[o.i] || 0) * 60)} now.</span><span class="prize">$${fmt(o.cash)}</span>${o.od ? `<span class="od">⚡ and everything runs ${Math.round((OVERDRIVE - 1) * 100)}% faster for ${OVERDRIVE_TIME / 60} minutes</span>` : ''}</button>`).join('')}</div><div class="btnrow"><button class="btn" id="rushSkip">None of these</button></div>`);
    for (const b of $('sheetBody').querySelectorAll('[data-k]')) b.addEventListener('click', () => { if (takeRush(w, +b.dataset.k)) { sfx.buy(); closeSheet(); updateRush(); save(); } });
    $('rushSkip').addEventListener('click', () => { skipRush(w); closeSheet(); updateRush(); save(); toast('New orders come in a minute or so.'); });
  }
}
$('rushChip').addEventListener('click', openRush);

function openTech() {
  const s = w.s;
  let h = `<h2>Tech</h2><p>Spend earnings on machines and upgrades. Contracts open each new tier. You have <b style="color:var(--gold)">$${fmt(s.cash)}</b>.</p>`;
  const maxTier = Math.max(...TECH.map(t => t.tier));
  for (let tier = 1; tier <= maxTier; tier++) {
    const list = TECH.filter(t => t.tier === tier);
    h += `<h3>Tier ${tier}${s.tier < tier ? ' · locked' : ''}</h3><div class="cards">`;
    for (const t of list) {
      const st = S.techState(w, t);
      const cls = { owned: 'owned', buy: 'buy', poor: 'poor', tier: 'lock', req: 'lock' }[st];
      const reqTxt = t.req.filter(r => !s.tech[r]).map(r => TECH.find(x => x.id === r).name).join(', ');
      const stTxt = st === 'owned' ? '✓ Owned' : st === 'tier' ? `Finish contract #${CONTRACTS.findIndex(c => c.tier === tier) + 1}` : st === 'req' ? `Needs ${esc(reqTxt)}` : `$${fmt(t.cost)}`;
      h += `<button class="card ${cls}" data-tech="${t.id}" ${st === 'buy' ? '' : 'aria-disabled="true"'}><b>${esc(t.name)}</b><span class="d">${esc(t.desc)}</span><span class="st">${stTxt}</span></button>`;
    }
    h += `</div>`;
  }
  openSheet('tech', h);
  for (const b of $('sheetBody').querySelectorAll('[data-tech]')) b.addEventListener('click', () => {
    const id = b.dataset.tech;
    if (S.buyTech(w, id)) { sfx.buy(); openTech(); updateTop(); save(); }
    else {
      const st = S.techState(w, TECH.find(t => t.id === id));
      if (st === 'poor') toast('Not enough cash yet.', 'bad');
      sfx.bad();
    }
  });
}

function machineStatus(m) {
  if (m.t === 'extractor') {
    const o = S.oreAt(w, m.x, m.y);
    const rate = 0.5 * w.fx.ext;
    const blocked = m.out.length >= 2;
    return `Mining <b>${ITEMS[o].name}</b>: ${fmt(rate * 60)}/min${blocked ? ' — <span style="color:#ff7a88">output blocked, connect a belt to its arrow</span>' : ''}`;
  }
  if (m.t === 'belt') {
    const head = m.items[0];
    if (head && head.p >= 1) {
      const a = S.at(w, m.x + S.DX[m.d], m.y + S.DY[m.d]);
      const what = a ? (a.t === 'belt' ? 'the belt ahead is full' : `the ${MACHINES[a.t].name.toLowerCase()} ahead won't take it`) : 'nothing is ahead';
      return `<span style="color:#ff7a88">Stopped: ${ITEMS[head.i].name} can't move on (${what}).</span> Nothing on this line reaches the Hub until that clears.`;
    }
    return `Carries ${fmt(w.beltSpeed * 4 * 60)} items/min. Holding ${m.items.length}.`;
  }
  if (m.t === 'splitter') return 'Takes from behind; deals left, ahead, right in turn (skips blocked sides).';
  if (m.t === 'bridge') return m.partner ? `Entrance: hops items ${m.dist - 1} tiles to the bridge ahead.` : 'Exit (or unpaired): place another bridge facing the same way 2–5 tiles ahead to pair them.';
  if (m.t === 'sorter') return m.f ? `${ITEMS[m.f].name} goes left; everything else goes ahead.` : 'Pick the item to send left.';
  if (!m.r) return m.t === 'smelter' ? 'Waiting for ore. It smelts whatever ore it is fed.' : '<span style="color:#ff7a88">Pick a recipe below.</span>';
  const r = RECIPES[m.r];
  const parts = Object.entries(r.in).map(([i, n]) => `${ITEMS[i].name} ${m.inb[i] || 0}/${n}`).join(', ');
  const per = 60 / (r.time / w.fx.mach) * r.out;
  let st = m.busy ? 'Working' : m.out.length ? `<span style="color:#ff7a88">Output blocked — ${blockedWhy(m)}</span>` : 'Waiting for parts';
  const pass = m.pass && m.pass.length ? ` Passing on: ${[...new Set(m.pass)].map(i => ITEMS[i].name).join(', ')}.` : '';
  return `${st}. Makes <b>${fmt(per, 1)} ${ITEMS[m.r].name}/min</b> at full feed. Has: ${parts}.${pass}`;
}

// Why a machine's output can't leave: name what fills the tile ahead.
function blockedWhy(m) {
  const a = S.at(w, m.x + S.DX[m.d], m.y + S.DY[m.d]);
  if (!a) return 'nothing ahead takes it; belt its arrow side to the Hub';
  const items = a.items ? a.items.map(o => o.i) : a.buf ? a.buf.map(o => o.i || o) : [];
  if (!items.length) return 'the tile ahead can\'t take it';
  const cnt = {}; for (const i of items) cnt[i] = (cnt[i] || 0) + 1;
  const top = Object.keys(cnt).sort((p, q) => cnt[q] - cnt[p])[0];
  return `the belt ahead is full of ${ITEMS[top].name}. Give this machine its own belt to the Hub, or bridge over that line`;
}
// A machine holding some parts but missing another: the likeliest reason a contract stalls.
function starvedMachine() {
  const need = contractAt(w.s.ci).needs; let best = null;
  for (const m of w.list) {
    if (!m.r || !m.inb || m.busy || m.t === 'smelter') continue;
    const r = RECIPES[m.r]; if (!r || !r.in) continue;
    const have = Object.keys(r.in).filter(i => (m.inb[i] || 0) >= r.in[i]);
    const miss = Object.keys(r.in).filter(i => (m.inb[i] || 0) < r.in[i]);
    if (!have.length || !miss.length) continue;
    if (!need[m.r]) continue;  // only name a machine making what this contract wants
    if (!best) best = { m, have, miss };
  }
  return best;
}
function openInspect(x, y) {
  const m = S.at(w, x, y);
  if (!m || m.t === 'hub') return;
  const M = MACHINES[m.t];
  let h = `<h2>${M.name}</h2><p class="mst">${machineStatus(m)}</p>`;
  if (m.t === 'extractor') h += `<p style="font-size:12.5px;color:var(--dim)">Each extractor costs a bit more than the last (next one $${fmt(S.costOf(w, 'extractor'))}). Taking one down refunds the current price. Drill upgrades in Tech get more ore from the ones you have.</p>`;
  if (m.inb && m.t !== 'smelter') {
    h += `<h3>Recipe</h3><div class="recipes">`;
    for (const [k, r] of Object.entries(RECIPES)) {
      if (r.machine !== m.t) continue;
      const open = S.recipeOpen(w, k);
      h += `<button class="rcp ${m.r === k ? 'sel' : ''} ${open ? '' : 'lock'}" data-r="${k}"><span class="top">${icon(k, 20)}${ITEMS[k].name}${r.out > 1 ? ' ×' + r.out : ''}</span><span class="ins">${open ? Object.entries(r.in).map(([i, n]) => `${n}× ${icon(i, 20)}`).join(' ') + ` · ${r.time}s · $${fmt(S.itemPrice(w, k), 1)}` : 'Tier ' + r.tier}</span></button>`;
    }
    h += `</div>`;
  }
  if (m.t === 'smelter') {
    h += `<h3>Smelts</h3><div class="recipes">`;
    for (const [k, r] of Object.entries(RECIPES)) if (r.machine === 'smelter') {
      const open = S.recipeOpen(w, k);
      h += `<div class="rcp ${m.r === k ? 'sel' : ''} ${open ? '' : 'lock'}"><span class="top">${icon(k, 20)}${ITEMS[k].name}</span><span class="ins">${open ? Object.entries(r.in).map(([i, n]) => `${n}× ${icon(i, 20)}`).join(' ') + ` · ${r.time}s` : 'Tier ' + r.tier}</span></div>`;
    }
    h += `</div>`;
  }
  if (m.t === 'sorter') {
    h += `<h3>Send left</h3><div class="recipes">`;
    for (const k of Object.keys(ITEMS)) {
      if (!(w.s.stats.byItem[k] || w.s.stats.made[k] || k.startsWith('ore') || k === 'stone' || k === 'coal')) continue;
      h += `<button class="rcp ${m.f === k ? 'sel' : ''}" data-f="${k}"><span class="top">${icon(k, 20)}${ITEMS[k].name}</span></button>`;
    }
    h += `</div>`;
  }
  h += `<div class="btnrow"><button class="btn" id="insRot">⟳ Rotate</button><button class="btn" id="insMove">Pick up tool</button><button class="btn red" id="insDel">Remove (+$${fmt(S.costOf(w, m.t) / 1)})</button></div>`;
  openSheet('inspect', h);
  const body = $('sheetBody');
  for (const b of body.querySelectorAll('[data-r]')) b.addEventListener('click', () => {
    if (!S.recipeOpen(w, b.dataset.r)) { toast(`Unlocks at tier ${RECIPES[b.dataset.r].tier}.`, 'bad'); sfx.bad(); return; }
    S.setRecipe(w, m, b.dataset.r); sfx.click(); openInspect(x, y);
  });
  for (const b of body.querySelectorAll('[data-f]')) b.addEventListener('click', () => { m.f = b.dataset.f; sfx.click(); openInspect(x, y); });
  $('insRot').addEventListener('click', () => { S.rotate(w, x, y); setRot(m.d); sfx.rotate(); openInspect(x, y); });
  $('insDel').addEventListener('click', () => { S.remove(w, x, y); sfx.remove(); closeSheet(); });
  $('insMove').addEventListener('click', () => { pickTool(m.t); setRot(m.d); });
}

function openMenu() {
  const s = w.s;
  const got = ACHIEVEMENTS.filter(a => s.ach[a.id]).length;
  let h = `<h2>Menu</h2><div class="btnrow"><button class="btn" id="mTut">Replay tutorial</button><button class="btn" id="mHelp">How to play</button><button class="btn" id="mFit">Recentre map</button><button class="btn" id="mReset">Reset save…</button></div>`;
  h += `<h3>Achievements ${got} / ${ACHIEVEMENTS.length}</h3>`;
  for (const a of ACHIEVEMENTS) h += `<div class="ach ${s.ach[a.id] ? 'got' : ''}"><span class="ic">${s.ach[a.id] ? '★' : '·'}</span><span><b>${esc(a.name)}</b><br><small>${esc(a.desc)}</small></span></div>`;
  h += `<h3>Stats</h3><div class="stat"><span>Total earned</span><b>$${fmt(s.earned)}</b></div><div class="stat"><span>Items delivered</span><b>${fmt(s.stats.delivered)}</b></div><div class="stat"><span>Factory time</span><b>${fmtTime(s.time)}</b></div><div class="stat"><span>Buildings</span><b>${w.list.length}</b></div><div class="stat"><span>Offline</span><b>up to ${w.fx.offH} h at ${Math.round(w.fx.offE * 100)}%</b></div>`;
  openSheet('menu', h);
  $('mTut').addEventListener('click', () => { s.tut = 0; closeSheet(); tutTick(true); });
  $('mFit').addEventListener('click', () => { fitMap(); closeSheet(); });
  $('mHelp').addEventListener('click', openHelp);
  $('mReset').addEventListener('click', () => {
    if (confirm('Erase your factory and start over? This cannot be undone.')) { localStorage.removeItem(SAVE_KEY); skipSave = true; location.reload(); }
  });
}
let skipSave = false;
function openHelp() {
  openSheet('help', `<h2>How to play</h2>
  <p><b>Goal:</b> deliver items to the red Hub. Everything sells; contracts pay big and unlock tech tiers and more land.</p>
  <p><b>Place:</b> pick a tool, tap a tile. The white arrow shows where a machine outputs. Use <b>⟳ Rotate</b> before placing, or tap a machine with ✋ and rotate it.</p>
  <p><b>Belts:</b> with the Belt tool, drag a line. Belts follow your finger and turn corners. Belts joining from the side merge.</p>
  <p><b>Machines</b> take input from any side except their arrow side, and push output out of the arrow. Parts a machine can't use (or already has plenty of) pass straight through to its arrow side, so one belt can carry mixed parts and you can line machines up along it.</p>
  <p><b>Extractors</b> get a little pricier with each one you own; taking one down refunds the current price. Drill upgrades in Tech raise what each one mines.</p>
  <p><b>Copy &amp; paste:</b> pick <b>Copy</b>, drag a box over a working setup, then tap where the copy should go (tap the same spot again to build). ⟳ turns it. Recipes and sorter choices come along; missing ore or cash skips those tiles.</p>
  <p><b>Move the map:</b> drag with ✋ (or with a machine tool), pinch to zoom. Mouse: wheel zooms, right-drag pans.</p>
  <p><b>Keys:</b> 1–9 tools, R rotate, X remove, H hand, Q pick the building under the cursor, B copy/paste, T tech, C contracts, P pause, M mute.</p>
  <p><b>Offline:</b> your factory keeps earning at a reduced rate while you're away (based on the last minute of deliveries).</p>`);
}

// ---------- tutorial ----------
const C = MAP_W >> 1;
function nearOre(type, max = 6) {
  const out = [];
  const b = S.unlockedBounds(w.s.mapI);
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++)
    if (S.oreAt(w, x, y) === type && !S.at(w, x, y) && Math.abs(x - C) + Math.abs(y - C) <= 9) out.push([x, y]);
  return out.slice(0, 40);
}
const cnt = (t) => w.counts[t] || 0;
// Few words: while the first line is built, see-through pieces on the map show the move (guide.js).
// The help fades: copper, bricks and gears are left to the player. Same eleven steps as older saves.
const pic = (...ids) => ids.map(i => i === '>' ? '<i class="arrow">➜</i>' : icon(i, 20)).join('');
const IRON = 'ore_iron';
const ironLine = () => finishLine(w, IRON) || (cnt('extractor') < 3 ? newExtractor(w, IRON) : null);
const TUT = [
  { text: () => 'Dig up iron. Tap <b>Extractor</b>.', guide: () => newExtractor(w, IRON), hi: 'extractor', done: () => tool === 'extractor' || cnt('extractor') > 0 },
  { text: () => 'Tap the <b>glowing spot</b>.', guide: () => newExtractor(w, IRON), hi: 'extractor', done: () => cnt('extractor') > 0 },
  { text: (g) => g && g.kind === 'turn' ? 'The arrow is where ore comes out. Tap to <b>turn</b> it.' : !g ? 'Here it comes…' : tool === 'belt' ? '<b>Drag</b> along the glowing path.' : 'Now pick <b>Belt</b>.',
    guide: () => finishLine(w, IRON), done: () => w.s.stats.delivered > 0 },
  { text: (g) => g && g.kind === 'belt' ? 'Join it to the line.' : `${pic(IRON)} $1 each! Dig up more: <b>${Math.min(3, cnt('extractor'))}/3</b>`, guide: ironLine, done: () => w.s.ci >= 1 || (cnt('extractor') >= 3 && !finishLine(w, IRON)) },
  { text: () => `Fill the <b>order</b> at the top. ${pic(IRON)}`, hi: 'contractChip', done: () => w.s.ci >= 1 },
  { text: () => 'Paid! Open <b>Tech</b> and buy the <b>Smelter</b>.', hi: 'btnTech', done: () => !!w.s.tech.smelter },
  { text: () => `${pic(IRON, '>', 'plate_iron')} Drop a <b>Smelter</b> on the belt.`, guide: () => smelterSpot(w, IRON), hi: 'smelter', done: () => (w.s.stats.byItem.plate_iron || 0) > 0 },
  { text: (g) => `${pic('plate_iron')} Plates pay triple!${g ? ' Ore is piling up: add a <b>Smelter</b>.' : ' Fill the order.'}`, guide: () => smelterSpot(w, IRON), hi: 'smelter', done: () => w.s.ci >= 2 },
  { text: () => `Your turn! Make <b>copper plates</b> and <b>bricks</b>.<br>${pic('ore_copper', '>', 'plate_copper')} &nbsp; ${pic('stone', '>', 'brick')}`, tiles: () => nearOre('ore_copper').concat(nearOre('stone')), done: () => w.s.ci >= 3 },
  { text: () => `${pic('plate_iron', 'plate_iron', '>', 'gear')} Buy the <b>Assembler</b>, place it, tap it with ✋ and pick <b>Gear</b>.`, hi: 'btnTech', done: () => (w.s.stats.made.gear || 0) > 0 },
  { text: () => `${pic('station')} Orders bring land and new machines. Reach the <b>space station</b>!`, ok: true, done: () => false },
];
function tutDone() { return w.s.tut >= TUT.length; }
let tutShown = -1, tutText = '', guideKey = '';
let tutShownAt = 0;
function tutTick(force) {
  const s = w.s;
  for (const el of document.querySelectorAll('.hi')) el.classList.remove('hi');
  view.hiTiles = null; view.guide = null;
  $('coach').classList.toggle('lesson', !tutDone());
  if (tutDone()) { tipTick(); return; }
  while (s.tut < TUT.length && TUT[s.tut].done()) s.tut++;
  $('coach').classList.toggle('lesson', !tutDone());
  if (tutDone()) { tipTick(); return; }
  const st = TUT[s.tut];
  $('coachSkip').hidden = false;
  // the closing card steps aside by itself after a while, so it never sits on the map for good
  if (st.ok && s.tut === TUT.length - 1 && tutShown === s.tut && s.time - tutShownAt > 25) { s.tut = TUT.length; save(); return tutTick(); }
  const guide = st.guide ? st.guide() : null, cost = guide && guide.part && guide.kind !== 'turn' ? S.costOf(w, guide.part.t) : 0;
  const text = st.text(guide) + (cost > s.cash ? `<br><small>Saving up: $${fmt(s.cash)} of $${fmt(cost)}</small>` : '');
  if (tutShown !== s.tut || force || text !== tutText) {
    if (tutShown !== s.tut) tutShownAt = s.time;
    tutShown = s.tut; tutText = text;
    $('coachText').innerHTML = text; hydrateIcons($('coachText'));
    $('coachBar').style.width = 100 * s.tut / (TUT.length - 1) + '%';
    $('coachOk').hidden = !st.ok;
  }
  // the arrow is set for the shown spot once, so turning it by hand still works
  const p = guide && guide.part, gk = p ? [p.t, p.x, p.y, p.d].join() : '';
  if (p && p.t === tool && gk !== guideKey) { guideKey = gk; setRot(p.d); }
  view.guide = guide && s.tut > 0 && (!gesture || gesture.mode === 'belt') ? guide : null;
  $('coach').hidden = sheetKind !== null && sheetKind !== 'inspect';
  const hi = guide ? (guide.kind === 'belt' ? 'belt' : guide.part.t) : st.guide ? null : st.hi;
  if (hi && hi !== tool) {
    const el = $(hi) || toolsEl.querySelector(`[data-tool="${hi}"]`);
    if (el) el.classList.add('hi');
  }
  if (st.tiles) view.hiTiles = st.tiles();
}
// After the tutorial, the coach shows each contract's tip once.
let tipShown = -1;
// A contract that hasn't moved for 2 game-minutes gets one gentle nudge (players box themselves in).
let stall = { ci: -1, p: -1, t: 0 };
const STALL_S = 120;
function stallTick() {
  const s = w.s;
  const p = Object.values(s.cp).reduce((a, n) => a + n, 0);
  if (stall.ci !== s.ci || stall.p !== p) stall = { ci: s.ci, p, t: s.time };
  return s.ci >= 3 && !s.tips['n' + s.ci] && s.time - stall.t > STALL_S;
}
function nudgeText() {
  const sm = starvedMachine();
  const lead = sm ? `Your <b>${ITEMS[sm.m.r].name}</b> ${MACHINES[sm.m.t].name.toLowerCase()} (outlined) has ${sm.have.map(i => ITEMS[i].name).join(' and ')} but is waiting for <b>${sm.miss.map(i => ITEMS[i].name).join(' and ')}</b>. ` : '';
  nudgeTile = sm ? [sm.m.x, sm.m.y] : null;
  return lead + nudgeBody(!!sm);
}
function nudgeBody(named) {
  const how = 'place two facing the same way, the second 2–5 tiles ahead, and items jump everything in between';
  const full = named ? 'Give the missing part its own belt into a free side, or put a <b>Sorter</b> in front to split it out.'
    : 'Tap a machine to see what it\'s waiting for. Full of one part but missing another? Give the missing part its own belt, or a <b>Sorter</b> to split it out.';
  const br = w.s.tech.bridge ? `Boxed in? <b>Bridges</b> hop belts and rock: ${how}.` : `Boxed in by belts or rock? Buy the <b>Bridge</b> in Tech: ${how}.`;
  return `${full} ${br} Removing refunds the full price.`;
}
let nudgeShown = -1, coachKind = 'tip', nudgeTile = null;
// A contract on pace for more than 10 more minutes gets one hint about scaling up.
let cStart = { ci: -1, t: 0 }, slowShown = -1;
function slowEta() {
  const s = w.s;
  if (cStart.ci !== s.ci) cStart = { ci: s.ci, t: typeof s.cAt === 'number' && s.cAt <= s.time ? s.cAt : s.time };
  if (s.ci < 4 || s.tips['s' + s.ci]) return 0;
  if (slowShown === s.ci) return Math.max(1, contractEta()); // once shown, it stays until dismissed (estimate keeps updating)
  if (s.time - cStart.t < 180) return 0;
  const eta = contractEta();
  return eta > 600 ? eta : 0;
}
function contractEta() {
  const s = w.s, c = contractAt(s.ci), r = S.rates(w, 30);
  let eta = 0;
  for (const [i, n] of Object.entries(c.needs)) { const left = n - (s.cp[i] || 0); if (left <= 0) continue; const rate = r.items[i] || 0; if (!rate) return 0; eta = Math.max(eta, left / rate); }
  return eta;
}
function slowText(eta) {
  const m = Math.round(eta / 60);
  const pace = eta > 1 ? `At this pace contract #${w.s.ci + 1} needs about ${m < 1 ? 'a minute' : m === 1 ? '1 more minute' : m + ' more minutes'}.` : `Nothing for contract #${w.s.ci + 1} is reaching the Hub right now.`;
  return `<small style="color:var(--gold)">Slow going</small> ${pace} Each machine only makes so much: feed a second one, or <b>Copy</b> a working line to double it. Tech upgrades speed everything up.`;
}
let slowMsg = '';
function tipTick() {
  const s = w.s, c = contractAt(s.ci);
  if (stallTick() && (!c.tip || s.tips[s.ci])) {
    coachKind = 'nudge';
    if (nudgeShown !== s.ci) {
      nudgeShown = s.ci; tipShown = -1;
      $('coachText').innerHTML = `<small style="color:var(--gold)">Stuck?</small> ${nudgeText()}`;
      $('coachOk').hidden = false;
    }
    $('coachSkip').hidden = true;
    $('coach').hidden = sheetKind !== null;
    if (nudgeTile && !$('coach').hidden) view.hiTiles = [nudgeTile];
    return;
  }
  const eta = (!c.tip || s.tips[s.ci]) ? slowEta() : 0;
  if (eta) {
    if (coachKind !== 'slow') slowMsg = '';
    coachKind = 'slow';
    if (slowShown !== s.ci) { slowShown = s.ci; tipShown = -1; slowMsg = ''; $('coachOk').hidden = false; }
    const msg = slowText(eta);
    if (msg !== slowMsg) { slowMsg = msg; $('coachText').innerHTML = msg; }
    $('coachSkip').hidden = true;
    $('coach').hidden = sheetKind !== null;
    return;
  }
  if (!c.tip || s.tips[s.ci]) { $('coach').hidden = true; return; }
  coachKind = 'tip';
  if (tipShown !== s.ci) {
    tipShown = s.ci;
    $('coachText').innerHTML = `<small style="color:var(--gold)">Contract #${s.ci + 1} tip</small> ${c.tip}`;
    $('coachOk').hidden = false;
  }
  $('coachSkip').hidden = true;
  $('coach').hidden = sheetKind !== null;
}
$('coachOk').addEventListener('click', () => {
  if (tutDone()) { w.s.tips[coachKind === 'nudge' ? 'n' + w.s.ci : coachKind === 'slow' ? 's' + w.s.ci : w.s.ci] = 1; $('coachSkip').hidden = false; tutTick(); save(); return; }
  w.s.tut = TUT.length; tutTick(); save();
});
$('coachSkip').addEventListener('click', () => { w.s.tut = TUT.length; tutTick(); save(); toast('Tutorial skipped. Menu ☰ can replay it.'); });

// ---------- events ----------
function handleEvents() {
  const ev = w.events; if (!ev.length) return;
  w.events = [];
  let sold = false;
  for (const e of ev) {
    if (e.e === 'contract') {
      sfx.contract();
      const bits = ['+$' + fmt(e.c.reward)];
      if (e.c.tier) bits.push(`Tier ${e.c.tier} tech open`);
      if (e.c.map) { bits.push('more land'); glideToLand(); }
      if (e.c.grant) bits.push(e.c.grant.map(t => TECH.find(x => x.id === t).name).join(', ') + ' tech unlocked free');
      toast(`Contract #${e.idx + 1} done! ${bits.join(' · ')}`, 'gold');
      view.floaters.push({ x: C + 0.5, y: C - 1, text: '+$' + fmt(e.c.reward), age: 0, life: 1.8, color: '#ffe08a' });
    } else if (e.e === 'ach') {
      const a = ACHIEVEMENTS.find(x => x.id === e.id);
      if (a) { toast(`★ ${a.name} — ${a.desc}`, 'gold'); sfx.ach(); }
    } else if (e.e === 'rush') {
      if (e.k === 'done') {
        sfx.contract();
        toast(`Rush order done! +$${fmt(e.job.cash)}${e.job.od ? ' · ⚡ overdrive' : ''}`, 'gold');
        view.floaters.push({ x: C + 0.5, y: C - 1, text: '+$' + fmt(e.job.cash), age: 0, life: 1.8, color: '#ffe08a' });
      } else if (e.k === 'late') toast('The rush order ran out of time. What you delivered was still sold.');
    } else if (e.e === 'tech') {
      toast(`Researched ${TECH.find(t => t.id === e.id).name}`, 'gold');
    }
  }
  if (sold) sfx.sale();
}

// ---------- offline report ----------
function showOffline(r) {
  if (!r) return;
  const lines = Object.entries(r.items).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([i, n]) => `<div class="need">${icon(i)}<span>${ITEMS[i].name}</span><span class="n" style="margin-left:auto">${fmt(n)}</span></div>`).join('');
  openSheet('offline', `<h2>Welcome back</h2><p>You were away <b>${fmtTime(r.seconds)}</b>${r.capped ? ` (offline is capped at ${w.fx.offH} h — Tech raises it)` : ''}.</p>
  ${r.n ? `<p>Your factory delivered <b>${fmt(r.n)}</b> items at ${Math.round(w.fx.offE * 100)}% speed and earned <b style="color:var(--gold)">$${fmt(r.cash)}</b>.${r.contracts ? ` <b>${r.contracts}</b> contract${r.contracts > 1 ? 's' : ''} completed!` : ''}</p>${lines}` : '<p>Nothing was reaching the Hub when you left, so nothing was earned.</p>'}
  <div class="btnrow"><button class="btn red" id="offOk">Collect</button></div>`);
  $('offOk').addEventListener('click', () => { sfx.buy(); closeSheet(); });
}

// ---------- loop ----------
let last = performance.now(), acc = 0, saleCount = 0;
const DT = 1 / 60;
let lastDelivered = w.s.stats.delivered;
function frame(now) {
  let dt = (now - last) / 1000; last = now;
  if (dt > 0.25) {
    // tab was hidden: long gaps count as offline, short ones are simulated
    if (dt > 60 && !w.s.paused) { const r = S.applyOffline(w, dt); if (r && r.n) { showOffline(r); S.markAch(w, 'offline'); } }
    else if (!w.s.paused) { const n = Math.min(Math.floor(dt / (1 / 20)), 1200); for (let i = 0; i < n; i++) S.step(w, 1 / 20); }
    dt = 0;
  }
  if (!w.s.paused) {
    acc += dt;
    let n = 0;
    while (acc >= DT && n < 8) { S.step(w, DT); acc -= DT; n++; }
    if (n >= 8) acc = 0;
  }
  if (w.s.stats.delivered !== lastDelivered) { lastDelivered = w.s.stats.delivered; view.lastSale = now; sfx.sale(); }
  handleEvents();
  for (const f of view.floaters) f.age += dt || 0.016;
  view.floaters = view.floaters.filter(f => f.age < f.life);
  // hover ghost (mouse)
  if (!gesture && hover && MACHINES[tool]) {
    const ok = !S.canPlace(w, tool, hover.x, hover.y);
    view.plan = [ok ? { x: hover.x, y: hover.y, t: tool, d: rot } : { x: hover.x, y: hover.y, bad: !S.at(w, hover.x, hover.y) }].filter(p => p.t || p.bad);
  } else if (!gesture) view.plan = null;
  if (tool === 'copy' && bp) {
    const a = gesture && gesture.pt === 'mouse' ? null : (hover && !bpAt ? bpAnchor(hover) : bpAt);
    view.bpGhost = a ? { ...S.planBlueprint(w, bp, a.x, a.y), a, w: bp.w, h: bp.h, armed: !!bpAt } : null;
  } else view.bpGhost = null;
  camTick(Math.min(dt || 1 / 60, 0.05));
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  render(g, W, H, w, cam, view);
  if (now - lastTopUpdate > 250) {
    lastTopUpdate = now; updateTop(); tutTick();
    if (sheetKind === 'inspect' && view.sel) { const el = document.querySelector('.mst'); const m = S.at(w, view.sel.x, view.sel.y); if (el && m) el.innerHTML = machineStatus(m); }
  }
  requestAnimationFrame(frame);
}

// ---------- start ----------
// Hiding the tab saves once; saving again while hidden would move savedAt and lose the time away.
const autosave = () => { if (!skipSave && !document.hidden) save(); };
setInterval(autosave, 5000);
window.addEventListener('pagehide', autosave);
document.addEventListener('visibilitychange', () => { if (document.hidden && !skipSave) save(); });

function begin() {
  $('start').hidden = true; begun = true;
  fitMap(); refreshTop(); updateTop(); tutTick(true);
  if (offlineReport) showOffline(offlineReport);
  requestAnimationFrame((t) => { last = t; frame(t); });
}
$('btnPlay').addEventListener('click', () => { unlock(); begin(); });
if (!fresh) { $('btnPlay').textContent = 'Continue'; }
else {
  // New factory: pick a starting land.
  $('btnPlay').hidden = true;
  const box = $('biomes'); box.hidden = false; $('startLine').textContent = 'Dig, melt, build and sell. Pick a map to start:';
  box.innerHTML = Object.entries(BIOMES).map(([id, b]) => `<button class="biome" data-biome="${id}"><canvas width="96" height="96"></canvas><b>${b.name}</b><small>${b.desc}</small></button>`).join('');
  for (const el of box.querySelectorAll('.biome')) {
    const id = el.dataset.biome;
    drawBiomePreview(el.querySelector('canvas'), S.makeWorld(S.newState(w.s.seed, id)));
    el.addEventListener('click', () => {
      unlock();
      if (w.s.biome !== id) w = S.makeWorld(S.newState(w.s.seed, id));
      begin();
    });
  }
}
function drawBiomePreview(c, pw) {
  const x = c.getContext('2d'), b = S.unlockedBounds(MAP_SIZES.length - 1), n = b.x1 - b.x0 + 1, q = c.width / n;
  const col = { ore_iron: '#8d9bb0', ore_copper: '#d9834a', stone: '#a39a88', coal: '#3a3d46', quartz: '#e9e4f5' };
  x.fillStyle = '#1b1d25'; x.fillRect(0, 0, c.width, c.height);
  for (let ty = b.y0; ty <= b.y1; ty++) for (let tx = b.x0; tx <= b.x1; tx++) {
    const o = S.oreAt(pw, tx, ty), r = S.rockAt(pw, tx, ty), h = S.at(pw, tx, ty);
    const f = h ? '#e23a4f' : r ? '#6a5646' : o ? col[o] : null;
    if (f) { x.fillStyle = f; x.fillRect((tx - b.x0) * q, (ty - b.y0) * q, Math.ceil(q), Math.ceil(q)); }
  }
}
// test hook
window.__cf = { get w() { return w; }, get tool() { return tool; }, get ptrs() { return [...ptrs.keys()]; }, get gesture() { return gesture; }, S, cam, save, view };
