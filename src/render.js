// Canvas renderer. World units are tiles; camera = {x, y, z} with z = pixels per tile.
import { ITEMS, MACHINES, RECIPES, MAP_W, MAP_H } from './data.js';
import { DX, DY, unlockedBounds, oreAt, HUB_R } from './sim.js';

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
  c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d');
  drawItem(g, id, px / 2, px / 2, px * 0.42);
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
    g.fillStyle = '#2a2e36'; g.fillRect(-z / 2, -z * 0.4, z, z * 0.8);
    g.strokeStyle = '#596170'; g.lineWidth = Math.max(1, z * 0.06);
    const off = ((opts.phase || 0) % 1) * z / 2;
    for (let k = -1; k < 2; k++) {
      const cx = -z / 2 + off + k * z / 2 + z * 0.15;
      g.beginPath(); g.moveTo(cx - z * 0.1, -z * 0.22); g.lineTo(cx + z * 0.08, 0); g.lineTo(cx - z * 0.1, z * 0.22); g.stroke();
    }
    g.fillStyle = '#14161b'; g.fillRect(-z / 2, -z * 0.45, z, z * 0.07); g.fillRect(-z / 2, z * 0.38, z, z * 0.07);
    g.restore(); return;
  }
  const s = z - pad * 2;
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.beginPath(); roundRect(g, -s / 2 + z * 0.04, -s / 2 + z * 0.06, s, s, z * 0.16); g.fill();
  g.fillStyle = M.color;
  g.beginPath(); roundRect(g, -s / 2, -s / 2, s, s, z * 0.16); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.12)';
  g.beginPath(); roundRect(g, -s / 2, -s / 2, s, s * 0.45, z * 0.16); g.fill();
  // output arrow
  g.save(); g.rotate(d * Math.PI / 2);
  g.fillStyle = 'rgba(255,255,255,0.9)';
  if (t === 'splitter') {
    for (const a of [0, Math.PI / 2, -Math.PI / 2]) { g.save(); g.rotate(a); tri(g, s / 2 - z * 0.02, z * 0.13); g.restore(); }
  } else if (t === 'sorter') {
    tri(g, s / 2 - z * 0.02, z * 0.13);
    g.save(); g.rotate(-Math.PI / 2); g.fillStyle = '#ffe08a'; tri(g, s / 2 - z * 0.02, z * 0.13); g.restore();
  } else tri(g, s / 2 - z * 0.02, z * 0.15);
  g.restore();
  // glyph
  g.fillStyle = 'rgba(20,10,10,0.75)';
  g.strokeStyle = 'rgba(20,10,10,0.75)';
  g.lineWidth = Math.max(1, z * 0.07);
  const q = z * 0.2;
  switch (t) {
    case 'extractor': g.beginPath(); g.moveTo(-q, -q); g.lineTo(q, -q); g.lineTo(0, q * 1.3); g.closePath(); g.fill(); break;
    case 'smelter': g.beginPath(); g.moveTo(0, -q * 1.2); g.quadraticCurveTo(q * 1.2, 0, 0, q * 1.1); g.quadraticCurveTo(-q * 1.2, 0, 0, -q * 1.2); g.fill(); break;
    case 'assembler': g.beginPath(); g.arc(0, 0, q, 0, 7); g.stroke(); g.beginPath(); g.arc(0, 0, q * 0.35, 0, 7); g.fill(); break;
    case 'splitter': case 'sorter': g.beginPath(); g.arc(0, 0, q * 0.5, 0, 7); g.fill(); break;
    case 'forge': g.fillRect(-q, -q * 0.3, q * 2, q * 0.9); g.fillRect(-q * 0.4, -q, q * 0.8, q * 0.7); break;
    case 'bridge': g.beginPath(); g.arc(0, q * 0.6, q, Math.PI, 0); g.stroke(); break;
    case 'fabricator': for (let k = 0; k < 4; k++) { g.save(); g.rotate(k * Math.PI / 2); g.fillRect(-q * 0.2, -q * 1.1, q * 0.4, q * 0.8); g.restore(); } break;
  }
  g.restore();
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

  // ground
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const inside = tx >= ub.x0 && tx <= ub.x1 && ty >= ub.y0 && ty <= ub.y1;
    const X = sx(tx), Y = sy(ty), Z = sx(tx + 1) - X, ZY = sy(ty + 1) - Y;
    const o = oreAt(w, tx, ty);
    if (o) {
      const [bg, fg] = ORE_GROUND[o];
      g.fillStyle = bg; g.fillRect(X, Y, Z, ZY);
      g.fillStyle = fg;
      const h = (tx * 73856093 ^ ty * 19349663) >>> 0;
      for (let k = 0; k < 3; k++) {
        const ox = ((h >> (k * 5)) & 15) / 15, oy = ((h >> (k * 5 + 12)) & 15) / 15;
        g.beginPath(); g.arc(X + (0.2 + ox * 0.6) * Z, Y + (0.2 + oy * 0.6) * Z, Z * 0.09, 0, 7); g.fill();
      }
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
  const ip = z * 0.42;
  const now = w.s.time;
  for (const m of w.list) {
    if (m.x < x0 - 1 || m.x > x1 + 1 || m.y < y0 - 1 || m.y > y1 + 1) continue;
    const X = sx(m.x), Y = sy(m.y);
    if (m.t === 'belt') {
      if (m.curve >= 0) drawCurve(g, X, Y, z, m.curve, m.d, phase);
      else drawMachine(g, 'belt', X, Y, z, m.d, { phase });
    } else {
      drawMachine(g, m.t, X, Y, z, m.d);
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
      const spr = itemSprite(o.i, ip);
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
  // a belt turning: items come in moving `from` direction and leave moving `to`.
  g.save();
  g.translate(X + z / 2, Y + z / 2);
  g.fillStyle = '#2a2e36';
  // entry half
  g.save(); g.rotate(from * Math.PI / 2); g.fillRect(-z / 2, -z * 0.4, z / 2 + z * 0.4, z * 0.8); g.restore();
  g.save(); g.rotate(to * Math.PI / 2); g.fillRect(-z * 0.4, -z * 0.4, z * 0.9, z * 0.8);
  g.strokeStyle = '#596170'; g.lineWidth = Math.max(1, z * 0.06);
  const off = ((phase % 1)) * z / 4;
  const cx = z * 0.05 + off;
  g.beginPath(); g.moveTo(cx - z * 0.1, -z * 0.2); g.lineTo(cx + z * 0.08, 0); g.lineTo(cx - z * 0.1, z * 0.2); g.stroke();
  g.restore();
  g.restore();
}
