// Canvas renderer. World units are tiles; camera = {x, y, z} with z = pixels per tile.
import { ITEMS, MACHINES, RECIPES, MAP_W, MAP_H } from './data.js';
import { DX, DY, unlockedBounds, oreAt, rockAt, HUB_R } from './sim.js';
import { fmt as fmtShort } from './fmt.js';

const ORE_GROUND = {
  ore_iron: ['#3c434d', '#9aa3ad'], ore_copper: ['#4a3426', '#e0864a'], stone: ['#45413a', '#b8ad98'],
  coal: ['#26272c', '#5a5d66'], quartz: ['#433a4b', '#e9d7f5'],
};

const spriteCache = new Map();
export function itemSprite(id, px) {
  px = Math.max(6, Math.round(px));
  const key = id + '@' + px;
  let c = spriteCache.get(key);
  if (c) return c;
  if (spriteCache.size > 2000) spriteCache.clear();
  c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d');
  drawItem(g, id, px / 2, px / 2, px * 0.42);
  spriteCache.set(key, c);
  return c;
}

// Item with a soft shadow under it, for belts.
export function beltItemSprite(id, px) {
  px = Math.max(6, Math.round(px));
  const key = 's' + id + '@' + px;
  let c = spriteCache.get(key);
  if (c) return c;
  if (spriteCache.size > 2000) spriteCache.clear();
  c = document.createElement('canvas');
  c.width = c.height = Math.ceil(px * 1.25);
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(c.width / 2 + px * 0.07, c.height / 2 + px * 0.33, px * 0.38, px * 0.17, 0, 0, 7); g.fill();
  drawItem(g, id, c.width / 2, c.height / 2, px * 0.42);
  spriteCache.set(key, c);
  return c;
}

export function drawItem(g, id, x, y, r) {
  const it = ITEMS[id];
  g.save();
  g.translate(x, y);
  g.fillStyle = it.color;
  g.strokeStyle = 'rgba(0,0,0,0.65)';
  g.lineWidth = Math.max(1, r * 0.18);
  g.beginPath();
  switch (it.shape) {
    case 0: g.arc(0, 0, r * 0.85, 0, 7); break;
    case 1: roundRect(g, -r * 0.8, -r * 0.8, r * 1.6, r * 1.6, r * 0.25); break;
    case 2: for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; const rr = k % 2 ? r * 0.65 : r * 0.95; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } g.closePath(); break;
    case 3: g.arc(0, 0, r * 0.85, 0, 7); break;
    case 4: roundRect(g, -r * 0.85, -r * 0.65, r * 1.7, r * 1.3, r * 0.15); break;
    case 5: g.moveTo(0, -r); g.lineTo(r * 0.8, 0); g.lineTo(0, r); g.lineTo(-r * 0.8, 0); g.closePath(); break;
    case 6: for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + Math.PI / 6; g.lineTo(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9); } g.closePath(); break;
    case 7: for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2 - Math.PI / 2; const rr = k % 2 ? r * 0.45 : r; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } g.closePath(); break;
  }
  g.fill(); g.stroke();
  // details
  g.lineWidth = Math.max(1, r * 0.14);
  if (it.shape === 2) { g.fillStyle = 'rgba(0,0,0,0.5)'; g.beginPath(); g.arc(0, 0, r * 0.28, 0, 7); g.fill(); }
  if (it.shape === 3) { g.strokeStyle = 'rgba(80,30,0,0.7)'; for (const k of [0.3, 0.55]) { g.beginPath(); g.arc(0, 0, r * k, 0, 7); g.stroke(); } }
  if (it.shape === 4) { g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(-r * 0.35, -r * 0.3, r * 0.7, r * 0.6); }
  if (it.shape === 0) { g.fillStyle = 'rgba(255,255,255,0.25)'; g.beginPath(); g.arc(-r * 0.25, -r * 0.25, r * 0.25, 0, 7); g.fill(); }
  g.restore();
}

export function roundRect(g, x, y, w, h, r) {
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

// Machine body glyph (used on map and in tool buttons).
export function drawMachine(g, t, x, y, z, d, opts = {}) {
  const M = MACHINES[t];
  const pad = z * 0.08;
  g.save();
  g.translate(x + z / 2, y + z / 2);
  if (t === 'belt') {
    g.rotate(d * Math.PI / 2);
    // bed
    g.fillStyle = '#23262e'; g.fillRect(-z / 2, -z * 0.4, z, z * 0.8);
    g.fillStyle = '#2c3039'; g.fillRect(-z / 2, -z * 0.3, z, z * 0.6);
    // moving slats
    const off = ((opts.phase || 0) % 1) * z / 2;
    g.fillStyle = '#353a45';
    for (let k = -1; k < 2; k++) { const cx = -z / 2 + off + k * z / 2; g.fillRect(cx, -z * 0.3, Math.max(1, z * 0.05), z * 0.6); }
    // chevrons
    g.strokeStyle = '#6d7686'; g.lineWidth = Math.max(1, z * 0.06); g.lineCap = 'round'; g.lineJoin = 'round';
    for (let k = -1; k < 2; k++) {
      const cx = -z / 2 + off + k * z / 2 + z * 0.2;
      if (cx < -z * 0.42 || cx > z * 0.5) continue;
      g.beginPath(); g.moveTo(cx - z * 0.09, -z * 0.16); g.lineTo(cx + z * 0.05, 0); g.lineTo(cx - z * 0.09, z * 0.16); g.stroke();
    }
    // rails with a lit top edge
    g.fillStyle = '#121419'; g.fillRect(-z / 2, -z * 0.47, z, z * 0.1); g.fillRect(-z / 2, z * 0.37, z, z * 0.1);
    g.fillStyle = 'rgba(190,200,220,0.22)'; g.fillRect(-z / 2, -z * 0.47, z, Math.max(1, z * 0.025)); g.fillRect(-z / 2, z * 0.37, z, Math.max(1, z * 0.025));
    g.restore(); return;
  }
  const s = z - pad * 2;
  const on = !!opts.on, tm = opts.time || 0;
  if (!opts.noBody) {
  // output port: a dark slot on the arrow side
  g.save(); g.rotate(d * Math.PI / 2);
  g.fillStyle = '#121419'; g.fillRect(s / 2 - z * 0.04, -z * 0.2, z * 0.1, z * 0.4);
  g.restore();
  // drop shadow, body, bevel
  g.fillStyle = 'rgba(0,0,0,0.4)';
  g.beginPath(); roundRect(g, -s / 2 + z * 0.04, -s / 2 + z * 0.07, s, s, z * 0.16); g.fill();
  const gr = g.createLinearGradient(0, -s / 2, 0, s / 2);
  gr.addColorStop(0, shade(M.color, 0.18)); gr.addColorStop(1, shade(M.color, -0.28));
  g.fillStyle = gr;
  g.beginPath(); roundRect(g, -s / 2, -s / 2, s, s, z * 0.16); g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = Math.max(1, z * 0.04); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = Math.max(1, z * 0.025);
  g.beginPath(); roundRect(g, -s / 2 + z * 0.05, -s / 2 + z * 0.05, s - z * 0.1, s - z * 0.1, z * 0.12); g.stroke();
  // inner panel
  g.fillStyle = 'rgba(0,0,0,0.16)';
  g.beginPath(); roundRect(g, -s * 0.3, -s * 0.3, s * 0.6, s * 0.6, z * 0.1); g.fill();
  }
  if (on && (t === 'smelter' || t === 'forge')) {
    const fl = 0.55 + 0.3 * Math.sin(tm * 9 + x * 0.7) + 0.15 * Math.sin(tm * 23);
    const rg = g.createRadialGradient(0, 0, 0, 0, 0, s * 0.42);
    rg.addColorStop(0, `rgba(255,210,110,${0.75 * fl})`); rg.addColorStop(1, 'rgba(255,120,40,0)');
    g.fillStyle = rg; g.beginPath(); g.arc(0, 0, s * 0.42, 0, 7); g.fill();
  }
  // output arrow
  if (!opts.noBody) {
  g.save(); g.rotate(d * Math.PI / 2);
  g.fillStyle = 'rgba(255,255,255,0.9)';
  if (t === 'splitter') {
    for (const a of [0, Math.PI / 2, -Math.PI / 2]) { g.save(); g.rotate(a); tri(g, s / 2 - z * 0.02, z * 0.13); g.restore(); }
  } else if (t === 'sorter') {
    tri(g, s / 2 - z * 0.02, z * 0.13);
    g.save(); g.rotate(-Math.PI / 2); g.fillStyle = '#ffe08a'; tri(g, s / 2 - z * 0.02, z * 0.13); g.restore();
  } else tri(g, s / 2 - z * 0.02, z * 0.15);
  g.restore();
  }
  // glyph
  if (!opts.noGlyph) {
  g.fillStyle = 'rgba(20,10,10,0.75)';
  g.strokeStyle = 'rgba(20,10,10,0.75)';
  g.lineWidth = Math.max(1, z * 0.07);
  const q = z * 0.2;
  switch (t) {
    case 'extractor': {
      g.save(); g.rotate(on ? tm * 5 : 0);
      for (let k = 0; k < 3; k++) { g.rotate(Math.PI * 2 / 3); g.beginPath(); g.moveTo(0, 0); g.lineTo(q * 1.1, -q * 0.35); g.lineTo(q * 1.1, q * 0.35); g.closePath(); g.fill(); }
      g.restore(); g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.arc(0, 0, q * 0.25, 0, 7); g.fill();
      break;
    }
    case 'smelter': g.beginPath(); g.moveTo(0, -q * 1.2); g.quadraticCurveTo(q * 1.2, 0, 0, q * 1.1); g.quadraticCurveTo(-q * 1.2, 0, 0, -q * 1.2); g.fill(); break;
    case 'assembler': {
      g.save(); g.rotate(on ? tm * 2.5 : 0);
      g.beginPath();
      for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; const rr = k % 2 ? q * 0.85 : q * 1.15; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      g.closePath(); g.fill();
      g.fillStyle = shade(M.color, -0.1); g.beginPath(); g.arc(0, 0, q * 0.4, 0, 7); g.fill();
      g.restore(); break;
    }
    case 'splitter': case 'sorter': g.beginPath(); g.arc(0, 0, q * 0.5, 0, 7); g.fill(); break;
    case 'forge': g.fillRect(-q, -q * 0.3, q * 2, q * 0.9); g.fillRect(-q * 0.4, -q, q * 0.8, q * 0.7); break;
    case 'bridge': g.beginPath(); g.arc(0, q * 0.6, q, Math.PI, 0); g.stroke(); break;
    case 'fabricator': { const sw = on ? Math.sin(tm * 3) * 0.5 : 0; for (let k = 0; k < 4; k++) { g.save(); g.rotate(k * Math.PI / 2 + sw); g.fillRect(-q * 0.2, -q * 1.1, q * 0.4, q * 0.8); g.restore(); } break; }
  }
  }
  if (opts.lamp) {
    g.fillStyle = on ? '#5dff9a' : 'rgba(255,255,255,0.18)';
    g.beginPath(); g.arc(-s / 2 + z * 0.16, s / 2 - z * 0.16, z * 0.055, 0, 7); g.fill();
    if (on) { g.fillStyle = 'rgba(93,255,154,0.25)'; g.beginPath(); g.arc(-s / 2 + z * 0.16, s / 2 - z * 0.16, z * 0.11, 0, 7); g.fill(); }
  }
  g.restore();
}

// ---------- sprite caches (big maps draw hundreds of machines a frame) ----------
// Sprites are drawn at a quantised device-pixel size and scaled to the exact tile size.
const tileCache = new Map();
function tileSprite(key, zDev, draw) {
  const q = Math.max(8, Math.round(zDev / 4) * 4);
  const k = key + '@' + q;
  let c = tileCache.get(k);
  if (!c) {
    if (tileCache.size > 3000) tileCache.clear();
    c = document.createElement('canvas'); c.width = c.height = q;
    draw(c.getContext('2d'), q);
    tileCache.set(k, c);
  }
  return c;
}
const ANIM_GLYPH = { extractor: 1, assembler: 1, fabricator: 1 };
const BELT_FRAMES = 12;

// Lighten (amt > 0) or darken a #rrggbb colour.
const shadeCache = new Map();
function shade(hex, amt) {
  const key = hex + amt; let c = shadeCache.get(key); if (c) return c;
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt));
  c = `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
  shadeCache.set(key, c); return c;
}

function tri(g, x, r) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x - r, -r); g.lineTo(x - r, r); g.closePath(); g.fill(); }

export function render(g, W, H, w, cam, view) {
  const z = cam.z;
  const s = w.s;
  g.fillStyle = '#0c0d11';
  g.fillRect(0, 0, W, H);
  const x0 = Math.max(0, Math.floor(cam.x - W / 2 / z)), y0 = Math.max(0, Math.floor(cam.y - H / 2 / z));
  const x1 = Math.min(MAP_W - 1, Math.ceil(cam.x + W / 2 / z)), y1 = Math.min(MAP_H - 1, Math.ceil(cam.y + H / 2 / z));
  const sx = (tx) => Math.round((tx - cam.x) * z + W / 2);
  const sy = (ty) => Math.round((ty - cam.y) * z + H / 2);
  const ub = unlockedBounds(s.mapI);
  const gdpr = g.getTransform().a || 1;

  // ground
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const inside = tx >= ub.x0 && tx <= ub.x1 && ty >= ub.y0 && ty <= ub.y1;
    const X = sx(tx), Y = sy(ty), Z = sx(tx + 1) - X, ZY = sy(ty + 1) - Y;
    const o = oreAt(w, tx, ty);
    if (w.rock && rockAt(w, tx, ty)) {
      const v = ((tx * 73856093 ^ ty * 19349663) >>> 0) % 7;
      g.drawImage(tileSprite(`rk${v}`, z * gdpr, (cg, q) => {
        cg.fillStyle = '#2a211c'; cg.fillRect(0, 0, q, q);
        const hh = Math.imul(v + 3, 2654435761) >>> 0;
        const pts = [];
        for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + ((hh >> k) & 3) * 0.12; const rr = 0.34 + ((hh >> (k * 3)) & 7) / 70; pts.push([0.5 + Math.cos(a) * rr, 0.52 + Math.sin(a) * rr]); }
        cg.fillStyle = '#5a4a3e'; cg.beginPath(); pts.forEach(([a, b], i) => i ? cg.lineTo(a * q, b * q) : cg.moveTo(a * q, b * q)); cg.closePath(); cg.fill();
        cg.fillStyle = '#7a6656'; cg.beginPath(); cg.moveTo(pts[3][0] * q, pts[3][1] * q); cg.lineTo(pts[4][0] * q, pts[4][1] * q); cg.lineTo(pts[5][0] * q, pts[5][1] * q); cg.lineTo(0.5 * q, 0.5 * q); cg.closePath(); cg.fill();
        cg.strokeStyle = '#3a2f28'; cg.lineWidth = Math.max(1, q * 0.04); cg.beginPath(); cg.moveTo(0.42 * q, 0.38 * q); cg.lineTo(0.55 * q, 0.6 * q); cg.stroke();
      }), X, Y, Z, ZY);
    } else if (o) {
      const h = (tx * 73856093 ^ ty * 19349663) >>> 0;
      const v = h % 13;
      g.drawImage(tileSprite(`o${o}${v}`, z * gdpr, (cg, q) => {
        const [bg, fg] = ORE_GROUND[o];
        cg.fillStyle = bg; cg.fillRect(0, 0, q, q);
        cg.fillStyle = fg;
        const hh = Math.imul(v + 1, 2654435761) >>> 0;
        for (let k = 0; k < 3; k++) {
          const ox = ((hh >> (k * 5)) & 15) / 15, oy = ((hh >> (k * 5 + 12)) & 15) / 15;
          cg.beginPath(); cg.arc((0.2 + ox * 0.6) * q, (0.2 + oy * 0.6) * q, q * 0.09, 0, 7); cg.fill();
        }
      }), X, Y, Z, ZY);
    } else {
      g.fillStyle = ((tx + ty) & 1) ? '#181a21' : '#1b1d25';
      g.fillRect(X, Y, Z, ZY);
    }
    if (!inside) { g.fillStyle = 'rgba(5,5,8,0.72)'; g.fillRect(X, Y, Z, ZY); }
  }
  // land border
  g.strokeStyle = 'rgba(220,60,70,0.55)'; g.lineWidth = 2;
  g.strokeRect(sx(ub.x0), sy(ub.y0), (ub.x1 - ub.x0 + 1) * z, (ub.y1 - ub.y0 + 1) * z);

  // highlights (tutorial targets)
  if (view.hiTiles) {
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 250);
    g.strokeStyle = `rgba(255,214,90,${0.4 + pulse * 0.6})`; g.lineWidth = 2 + pulse * 2;
    for (const [tx, ty] of view.hiTiles) g.strokeRect(sx(tx) + 2, sy(ty) + 2, z - 4, z - 4);
  }

  // the lesson's see-through piece, or the belt path to trace with a finger running along it
  if (view.guide) {
    const gd = view.guide, t = performance.now(), pulse = 0.5 + 0.5 * Math.sin(t / 250);
    const parts = gd.belts || [gd.part];
    g.globalAlpha = 0.45 + 0.3 * pulse;
    for (const p of parts) drawMachine(g, p.t, sx(p.x), sy(p.y), z, p.d, { phase: (t / 600) % 1 });
    g.globalAlpha = 1;
    g.strokeStyle = `rgba(255,214,90,${0.5 + pulse * 0.5})`; g.lineWidth = 2 + pulse * 2;
    if (gd.belts) {
      const pts = [gd.from, ...gd.belts.map(b => [b.x, b.y]), gd.to].map(([x, y]) => [sx(x) + z / 2, sy(y) + z / 2]);
      g.lineJoin = 'round'; g.lineCap = 'round'; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke();
      const n = pts.length - 1, u = Math.min(n, (t / 260) % (n + 3)), i = Math.min(n - 1, Math.floor(u)), f = u - i;
      g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.arc(pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f, Math.max(7, z * 0.24), 0, 7); g.fill(); g.stroke();
    } else g.strokeRect(sx(gd.part.x) + 1, sy(gd.part.y) + 1, z - 2, z - 2);
  }

  // hub
  const hx = sx(w.hub.x), hy = sy(w.hub.y), hs = (HUB_R * 2 + 1) * z;
  if (hx + hs > 0 && hy + hs > 0 && hx < W && hy < H) {
    const grad = g.createLinearGradient(hx, hy, hx, hy + hs);
    grad.addColorStop(0, '#7a1d2a'); grad.addColorStop(1, '#3c0c14');
    g.fillStyle = grad; g.beginPath(); roundRect(g, hx + z * 0.1, hy + z * 0.1, hs - z * 0.2, hs - z * 0.2, z * 0.4); g.fill();
    g.strokeStyle = '#ff5468'; g.lineWidth = Math.max(2, z * 0.08); g.stroke();
    g.fillStyle = '#ffd5da'; g.font = `700 ${Math.round(z * 0.55)}px system-ui, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('HUB', hx + hs / 2, hy + hs / 2 - z * 0.25);
    g.font = `600 ${Math.round(z * 0.3)}px system-ui, sans-serif`; g.fillStyle = 'rgba(255,213,218,0.7)';
    g.fillText('sells all', hx + hs / 2, hy + hs / 2 + z * 0.4);
    // pulse on sale
    const since = performance.now() - (view.lastSale || 0);
    if (since < 300) { g.strokeStyle = `rgba(255,220,120,${1 - since / 300})`; g.lineWidth = 3; g.beginPath(); roundRect(g, hx, hy, hs, hs, z * 0.45); g.stroke(); }
  }

  // buildings
  const phase = (w.s.time * w.beltSpeed * 2);
  const dpr = g.getTransform().a || 1;
  const ip = z * 0.42;
  const now = w.s.time;
  for (const m of w.list) {
    if (m.x < x0 - 1 || m.x > x1 + 1 || m.y < y0 - 1 || m.y > y1 + 1) continue;
    const X = sx(m.x), Y = sy(m.y);
    if (m.t === 'belt') {
      const fr = Math.floor(((phase % 1) + 1) % 1 * BELT_FRAMES);
      const spr = m.curve >= 0
        ? tileSprite(`c${m.curve}${m.d}_${fr}`, z * dpr, (cg, q) => drawCurve(cg, 0, 0, q, m.curve, m.d, fr / BELT_FRAMES))
        : tileSprite(`b${m.d}_${fr}`, z * dpr, (cg, q) => drawMachine(cg, 'belt', 0, 0, q, m.d, { phase: fr / BELT_FRAMES }));
      g.drawImage(spr, X, Y, z, z);
    } else {
      const on = m.t === 'extractor' ? m.out.length < 2 && (m.warnT === undefined || now - m.warnT > 0.6) : !!m.busy;
      // Cached body; live parts only where they can be seen.
      const anim = on && ANIM_GLYPH[m.t] && z >= 16;
      g.drawImage(tileSprite(`m${m.t}${m.d}${anim ? 'n' : ''}`, z * dpr, (cg, q) => drawMachine(cg, m.t, 0, 0, q, m.d, { noGlyph: anim })), X, Y, z, z);
      if (anim) drawMachine(g, m.t, X, Y, z, m.d, { noBody: true, on, time: now });
      if (on && (m.t === 'smelter' || m.t === 'forge')) {
        g.globalAlpha = Math.max(0, Math.min(1, 0.55 + 0.3 * Math.sin(now * 9 + m.x * 0.7) + 0.15 * Math.sin(now * 23)));
        g.drawImage(tileSprite('glow', z * dpr, (cg, q) => {
          const rg = cg.createRadialGradient(q / 2, q / 2, 0, q / 2, q / 2, q * 0.35);
          rg.addColorStop(0, 'rgba(255,210,110,0.75)'); rg.addColorStop(1, 'rgba(255,120,40,0)');
          cg.fillStyle = rg; cg.fillRect(0, 0, q, q);
        }), X, Y, z, z);
        g.globalAlpha = 1;
      }
      if (z >= 16 && m.t !== 'splitter' && m.t !== 'sorter' && m.t !== 'bridge') {
        g.drawImage(tileSprite(on ? 'lamp1' : 'lamp0', z * dpr, (cg, q) => {
          const lx = q * 0.24, ly = q * 0.76;
          if (on) { cg.fillStyle = 'rgba(93,255,154,0.25)'; cg.beginPath(); cg.arc(lx, ly, q * 0.11, 0, 7); cg.fill(); }
          cg.fillStyle = on ? '#5dff9a' : 'rgba(255,255,255,0.18)'; cg.beginPath(); cg.arc(lx, ly, q * 0.055, 0, 7); cg.fill();
        }), X, Y, z, z);
      }
      // status
      if (m.inb) {
        if (m.r) {
          const spr = itemSprite(m.r, z * 0.34);
          g.drawImage(spr, X + z * 0.06, Y + z * 0.06);
        }
        if (m.busy) {
          g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(X + z * 0.15, Y + z * 0.8, z * 0.7, z * 0.08);
          g.fillStyle = '#ffe08a'; g.fillRect(X + z * 0.15, Y + z * 0.8, z * 0.7 * Math.min(1, m.prog), z * 0.08);
        }
        if ((!m.r && m.t !== 'smelter') || (m.warnT !== undefined && now - m.warnT < 0.6)) {
          g.fillStyle = '#ff3b4e'; g.beginPath(); g.arc(X + z * 0.82, Y + z * 0.18, z * 0.14, 0, 7); g.fill();
          g.fillStyle = '#fff'; g.font = `800 ${Math.round(z * 0.22)}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText('!', X + z * 0.82, Y + z * 0.19);
        }
      } else if (m.t === 'sorter' && m.f) {
        g.drawImage(itemSprite(m.f, z * 0.34), X + z * 0.06, Y + z * 0.06);
      } else if (m.t === 'bridge' && !m.partner) {
        // exit marker
        g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 1; g.strokeRect(X + z * 0.2, Y + z * 0.2, z * 0.6, z * 0.6);
      }
    }
  }
  // items on belts
  for (const m of w.list) {
    if (m.t !== 'belt' || !m.items.length) continue;
    if (m.x < x0 - 1 || m.x > x1 + 1 || m.y < y0 - 1 || m.y > y1 + 1) continue;
    const X = sx(m.x), Y = sy(m.y);
    for (const o of m.items) {
      let px, py;
      if (m.curve >= 0 && o.p < 0.5) {
        // from the side edge to the centre
        const sd = m.curve; const t = o.p * 2;
        px = 0.5 - DX[sd] * 0.5 * (1 - t); py = 0.5 - DY[sd] * 0.5 * (1 - t);
      } else {
        px = 0.5 + DX[m.d] * (o.p - 0.5); py = 0.5 + DY[m.d] * (o.p - 0.5);
      }
      const spr = z >= 16 ? beltItemSprite(o.i, ip) : itemSprite(o.i, ip);
      g.drawImage(spr, X + px * z - spr.width / 2, Y + py * z - spr.height / 2);
    }
  }
  // bridge flights: draw a faint arc
  for (const m of w.list) {
    if (m.t !== 'bridge' || !m.partner) continue;
    const X = sx(m.x) + z / 2, Y = sy(m.y) + z / 2, X2 = sx(m.partner.x) + z / 2, Y2 = sy(m.partner.y) + z / 2;
    g.strokeStyle = 'rgba(160,180,200,0.25)'; g.lineWidth = Math.max(1, z * 0.08); g.setLineDash([z * 0.15, z * 0.15]);
    g.beginPath(); g.moveTo(X, Y); g.lineTo(X2, Y2); g.stroke(); g.setLineDash([]);
    const total = m.dist / w.beltSpeed;
    for (const f of m.fly) {
      const t = 1 - Math.max(0, f.t) / total;
      const spr = itemSprite(f.i, ip);
      g.drawImage(spr, X + (X2 - X) * t - spr.width / 2, Y + (Y2 - Y) * t - spr.height / 2 - Math.sin(t * Math.PI) * z * 0.35);
    }
  }

  // ghost / planned path
  if (view.plan && view.plan.length) {
    g.globalAlpha = 0.6;
    for (const p of view.plan) {
      const X = sx(p.x), Y = sy(p.y);
      if (p.bad) { g.fillStyle = 'rgba(255,60,80,0.35)'; g.fillRect(X, Y, z, z); continue; }
      drawMachine(g, p.t, X, Y, z, p.d, { phase: 0 });
    }
    g.globalAlpha = 1;
  }
  if (view.del && view.del.length) {
    g.fillStyle = 'rgba(255,50,70,0.35)';
    for (const p of view.del) g.fillRect(sx(p.x), sy(p.y), z, z);
  }
  if (view.box) {
    const ax = Math.min(view.box.a.x, view.box.b.x), ay = Math.min(view.box.a.y, view.box.b.y);
    const bw = Math.abs(view.box.a.x - view.box.b.x) + 1, bh = Math.abs(view.box.a.y - view.box.b.y) + 1;
    g.fillStyle = 'rgba(255,224,138,0.12)'; g.fillRect(sx(ax), sy(ay), bw * z, bh * z);
    g.strokeStyle = '#ffe08a'; g.lineWidth = 2; g.setLineDash([6, 4]); g.strokeRect(sx(ax) + 1, sy(ay) + 1, bw * z - 2, bh * z - 2); g.setLineDash([]);
  }
  if (view.bpGhost) {
    const bg = view.bpGhost;
    for (const p of bg.parts) {
      const X = sx(p.x), Y = sy(p.y);
      g.globalAlpha = p.why ? 0.35 : 0.6;
      drawMachine(g, p.t, X, Y, z, p.d, { phase: 0 });
      g.globalAlpha = 1;
      if (p.why) { g.fillStyle = p.why === 'Occupied' ? 'rgba(255,170,60,0.28)' : 'rgba(255,60,80,0.38)'; g.fillRect(X, Y, z, z); }
    }
    const pulse = bg.armed ? 0.6 + 0.4 * Math.sin(performance.now() / 180) : 1;
    g.strokeStyle = bg.armed ? `rgba(93,255,154,${pulse})` : 'rgba(255,224,138,0.9)'; g.lineWidth = 2; g.setLineDash([6, 4]);
    g.strokeRect(sx(bg.a.x) + 1, sy(bg.a.y) + 1, bg.w * z - 2, bg.h * z - 2); g.setLineDash([]);
    const label = `${bg.ok}/${bg.parts.length} · $${fmtShort(bg.cost)}${bg.armed ? ' · tap again to build' : ''}`;
    g.font = `700 ${Math.round(Math.max(12, Math.min(16, z * 0.36)))}px system-ui`; g.textAlign = 'left'; g.textBaseline = 'bottom';
    const tw = g.measureText(label).width, lx = sx(bg.a.x), ly = sy(bg.a.y) - 4;
    g.fillStyle = 'rgba(12,13,17,0.85)'; g.fillRect(lx - 2, ly - 20, tw + 10, 20);
    g.fillStyle = bg.ok ? '#ffe08a' : '#ff8a96'; g.fillText(label, lx + 3, ly - 3);
  }
  if (view.sel) {
    g.strokeStyle = '#fff'; g.lineWidth = 2;
    g.strokeRect(sx(view.sel.x) + 1, sy(view.sel.y) + 1, z - 2, z - 2);
  }
  // floaters ($ popups)
  for (const f of view.floaters) {
    const a = 1 - f.age / f.life;
    g.globalAlpha = Math.max(0, a);
    g.fillStyle = f.color || '#ffe08a';
    g.font = `700 ${Math.round(Math.max(11, z * 0.32))}px system-ui`;
    g.textAlign = 'center';
    g.fillText(f.text, sx(f.x), sy(f.y) - f.age * 30);
  }
  g.globalAlpha = 1;
}

function drawCurve(g, X, Y, z, from, to, phase) {
  // A belt turning: items enter moving `from` and leave moving `to`. Drawn as a quarter ring
  // around the tile corner between the entry and exit edges.
  const DXs = [1, 0, -1, 0], DYs = [0, 1, 0, -1];
  const cx = X + z / 2, cy = Y + z / 2;
  const px = cx + (-DXs[from] + DXs[to]) * z / 2, py = cy + (-DYs[from] + DYs[to]) * z / 2;
  const aIn = Math.atan2(cy - DYs[from] * z / 2 - py, cx - DXs[from] * z / 2 - px);
  let aOut = Math.atan2(cy + DYs[to] * z / 2 - py, cx + DXs[to] * z / 2 - px);
  let da = aOut - aIn; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
  g.save();
  g.beginPath(); g.rect(X, Y, z, z); g.clip();
  const ring = (r0, r1, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(px, py, r1, 0, Math.PI * 2); g.arc(px, py, r0, 0, Math.PI * 2, true); g.fill(); };
  ring(z * 0.1, z * 0.9, '#23262e');
  ring(z * 0.2, z * 0.8, '#2c3039');
  // slats moving round the bend
  g.strokeStyle = '#353a45'; g.lineWidth = Math.max(1, z * 0.05);
  const off = (phase % 1) * 2;
  for (let k = -1; k < 3; k++) {
    const t = (k + off) / 2; if (t < 0 || t > 1) continue;
    const a = aIn + da * t;
    g.beginPath(); g.moveTo(px + Math.cos(a) * z * 0.2, py + Math.sin(a) * z * 0.2); g.lineTo(px + Math.cos(a) * z * 0.8, py + Math.sin(a) * z * 0.8); g.stroke();
  }
  ring(z * 0.03, z * 0.13, '#121419');
  ring(z * 0.87, z * 0.97, '#121419');
  g.restore();
}
