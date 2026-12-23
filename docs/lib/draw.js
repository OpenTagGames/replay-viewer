/* Draws one moment of a game on a canvas, from the pictures of a texture pack. */
import { layer, cell, FULL_QUARTERS, quarterAt } from './layer.js';
import { before, scoreAt, clockAt, keysAt } from './read.js';
import { ballAt } from './roll.js';
export const FILES = ['tiles', 'speedpad', 'speedpadred', 'speedpadblue', 'portal', 'portalred', 'portalblue', 'splats', 'gravitywell'];
export const RED = '#ff6a6a', BLUE = '#69a5ff';
const loaded = new Map();
export function sheets(id) {
  if (!loaded.has(id)) {
    const all = Promise.all(FILES.map(async (f) => { const i = new Image(); i.src = `packs/${id}/${f}.png`; await i.decode(); return [f, i]; })).then(Object.fromEntries);
    loaded.set(id, all); all.catch(() => loaded.delete(id));
  }
  return loaded.get(id);
}
/* the numbers of the file: floors and walls that never change */
const UNDER = { 0: ' ', 1: '#', 1.1: '1', 1.2: '7', 1.3: '9', 1.4: '3', 7: '*', 11: '(', 12: ')', 17: '[', 18: ']', 23: 'y' };
const PADS = { 5: 'speedpad', 14: 'speedpadred', 15: 'speedpadblue', 13: 'portal', 24: 'portalred', 25: 'portalblue' }, FLAGS = { 3: 1, 4: 2, 16: 0, 19: 1, 20: 2, 21: 0 }, GATES = { '': 12, 1: 13, 2: 14, 3: 15 };
const moving = (v) => { const n = Math.floor(v); return n in PADS || n in FLAGS || [6, 8, 9, 10, 22].includes(n); };

export class Scene {
  constructor(game, s) {
    this.g = game; const { w, h, tiles } = game.map; this.w = w; this.h = h;
    this.rows = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => UNDER[Number(tiles[x][y])] ?? '.').join(''));
    this.parts = [];
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
      const l = game.tiles.get(`${x},${y}`), first = String(tiles[x][y]);
      if (l || moving(tiles[x][y])) this.parts.push({ x, y, first, l });
    }
    this.wear(s);
  }
  wear(s) {
    this.s = s; this.grounds = []; this.still = layer({ rows: this.rows }, s);
    const c = this.wall = document.createElement('canvas'); c.width = c.height = 40; const q = c.getContext('2d');
    FULL_QUARTERS.forEach((v, k) => { const [a, b] = quarterAt(v); q.drawImage(s.tiles, a * 20, b * 20, 20, 20, k === 1 || k === 2 ? 20 : 0, k > 1 ? 20 : 0, 20, 20); });
  }
  value(p, t) { if (!p.l) return p.first; const i = before(p.l.t, t); return i < 0 ? p.first : p.l.v[i]; }

  /* outside the map the pack's own wall goes on, and the light falls off softly */
  around(g, W, H, k, ox, oy, vw = W, vh = H) {
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#0b0d12'; g.fillRect(0, 0, W, H);
    g.setTransform(k, 0, 0, k, ox, oy); g.globalAlpha = 0.62; g.fillStyle = g.createPattern(this.wall, 'repeat'); g.fillRect(-ox / k, -oy / k, W / k, H / k); g.globalAlpha = 1;
    const w = this.w * 20, h = this.h * 20, far = Math.max(1.9, 1.15 * Math.hypot(vw / k / 2 / w, vh / k / 2 / h));
    g.setTransform(k * w, 0, 0, k * h, ox + w * k, oy + h * k);
    const l = g.createRadialGradient(0, 0, 0.9, 0, 0, far); l.addColorStop(0, 'rgba(8,10,13,0)'); l.addColorStop(1, 'rgba(8,10,13,0.86)'); g.fillStyle = l;
    g.fillRect((-ox - w * k) / (k * w), (-oy - h * k) / (k * h), W / (k * w), H / (k * h));
  }

  /* the ground and what lies round it at one size, made once, so that a frame only copies it. Too large for that: null */
  ground(S, W, H) {
    const key = `${S} ${W} ${H}`; let q = this.grounds.find((x) => x.key === key);
    if (!q) {
      const mx = Math.ceil(Math.max(W / 2, W - (this.w * S) / 2, 0)), my = Math.ceil(Math.max(H / 2, H - (this.h * S) / 2, 0)), w = Math.ceil(this.w * S) + 2 * mx, h = Math.ceil(this.h * S) + 2 * my;
      q = { key, mx, my, c: null };
      if (w * h < 3e7 && this.asked === key) { q.c = document.createElement('canvas'); q.c.width = w; q.c.height = h; const g = q.c.getContext('2d', { alpha: false }); this.under(g, w, h, S / 40, mx, my, W, H); }
      else if (w * h < 3e7) { this.asked = key; return null; }   // while the zoom moves, nothing is made ready
      this.grounds.unshift(q); this.grounds.length = Math.min(2, this.grounds.length);
    }
    return q.c && q;
  }
  under(g, W, H, k, ox, oy, vw = W, vh = H) {
    this.around(g, W, H, k, ox, oy, vw, vh);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.setTransform(k, 0, 0, k, ox, oy); g.drawImage(this.still, 0, 0);
  }

  /* view: S pixels a tile, the middle at (cx, cy) tiles; keys, names, chat: shown or not; own: the ball that is followed; warm: a heat picture; ui: size of the writing */
  paint(g, W, H, t, view) {
    const { S, cx, cy, ui = 1 } = view, k = S / 40, ox = Math.round(W / 2 - cx * S), oy = Math.round(H / 2 - cy * S), s = this.s, G = this.g, f = Math.floor(t / 125) % 4;
    const q = this.ground(S, W, H), sx = q ? q.mx - ox : 0, sy = q ? q.my - oy : 0;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    if (q && sx >= 0 && sy >= 0 && sx + W <= q.c.width && sy + H <= q.c.height) g.drawImage(q.c, sx, sy, W, H, 0, 0, W, H); else this.under(g, W, H, k, ox, oy);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'medium'; g.setTransform(k, 0, 0, k, ox, oy);
    for (const m of G.splats) { const age = t - m.t; if (age < 0 || age > 24000) continue; g.globalAlpha = Math.min(1, (24000 - age) / 8000); g.drawImage(s.splats, (Math.floor(m.t) % 7) * 120, (m.team === 2 ? 1 : 0) * 120, 120, 120, m.x * 40 - 60, m.y * 40 - 60, 120, 120); }
    g.globalAlpha = 1;
    for (const p of this.parts) this.part(g, p, this.value(p, t), f, t);
    if (view.warm) { g.globalAlpha = 0.85; g.drawImage(view.warm, 0, 0, this.w * 40, this.h * 40); g.globalAlpha = 1; }
    for (const m of G.spawns) { const age = t - m.t, long = Math.max(500, m.wait); if (age < 0 || age > long) continue; g.globalAlpha = 0.25 + 0.35 * (age / long); g.drawImage(s.tiles, (m.team === 2 ? 15 : 14) * 40, 0, 40, 40, m.x * 40 - 20, m.y * 40 - 20, 40, 40); }
    g.globalAlpha = 1;
    for (const o of G.things.values()) { const i = before(o.t, t); if (i < 0 || o.now.draw === false) continue; const j = Math.min(i + 1, o.t.length - 1), u = j > i ? Math.min(1, (t - o.t[i]) / (o.t[j] - o.t[i])) : 0, x = o.x[i] + (o.x[j] - o.x[i]) * u, y = o.y[i] + (o.y[j] - o.y[i]) * u; g.fillStyle = '#b5603c'; g.strokeStyle = '#57291a'; g.lineWidth = 3; g.beginPath(); g.arc(x * 40, y * 40, 38, 0, 7); g.fill(); g.stroke(); }
    const seen = [];
    for (const p of G.players.values()) { const b = ballAt(p, t); if (b) { seen.push([p, b]); this.ball(g, b, t); } else this.gone(g, p, t); }
    for (const m of G.booms) { const age = (t - m.t) / 350; if (age < 0 || age > 1) continue; g.globalAlpha = 0.75 * (1 - age); g.lineWidth = 10 * (1 - age) + 2; g.strokeStyle = '#fff'; g.beginPath(); g.arc(m.x * 40, m.y * 40, 20 + age * (m.big ? 240 : 150), 0, 7); g.stroke(); g.globalAlpha = 0.25 * (1 - age); g.fillStyle = '#ffd27a'; g.fill(); }
    g.globalAlpha = 1;
    /* writing keeps its size, whatever the zoom */
    g.setTransform(1, 0, 0, 1, 0, 0); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
    for (const [p, b] of seen) {
      const x = ox + b.x * S, y = oy + b.y * S;
      if (view.names && (S > 13 * ui || p.id === view.own)) { const own = p.id === view.own; g.font = `600 ${(own ? 15 : 14) * ui}px system-ui, sans-serif`; write(g, p.name, x, y + S * 0.5 + 15 * ui, own ? '#ffd277' : '#fff', 3.5 * ui); }
      if (view.keys && p.hasKeys && (S > 16 * ui || p.id === view.own)) keys(g, keysAt(p, t), x + S * 0.6 + 4 * ui, y - S * 0.5 - 10 * ui, 9 * ui);
    }
    if (view.board) this.board(g, W, t, ui);
    if (view.chat) this.chat(g, H - (view.low ?? 0), t, ui);
  }
  part(g, p, v, f, t) {
    const n = Math.floor(Number(v)), rest = v.split('.')[1] ?? '', { x, y } = p, s = this.s, coming = rest.length === 3 ? Number(rest.slice(1)) / 12 : 0;
    if (n in PADS) {
      const i = s[PADS[n]], off = Math.floor(i.width / 40) - 1;
      g.drawImage(i, (rest ? off : f) * 40, 0, 40, 40, x * 40, y * 40, 40, 40);
      if (coming) { g.globalAlpha = coming * 0.7; g.drawImage(i, 0, 0, 40, 40, x * 40, y * 40, 40, 40); g.globalAlpha = 1; }
    } else if (n in FLAGS) cell(g, s, 13 + FLAGS[n], rest ? 2 : 1, x, y);
    else if (n === 6) {
      const kind = Number(rest[0]) || 0; cell(g, s, 12, 8, x, y);
      if (kind) { g.globalAlpha = rest.length === 1 ? 1 : rest.length === 2 ? 0.3 : 0.3 + 0.6 * coming; cell(g, s, 12, 3 + Math.min(4, kind), x, y); g.globalAlpha = 1; }
    } else if (n === 9) cell(g, s, GATES[rest] ?? 12, 3, x, y);
    else if (n === 10) { cell(g, s, 12, rest ? 2 : 1, x, y); if (coming) { g.globalAlpha = coming * 0.7; cell(g, s, 12, 1, x, y); g.globalAlpha = 1; } }
    else if (n === 8) cell(g, s, 13, 6, x, y);
    else if (n === 22) g.drawImage(s.gravitywell, x * 40, y * 40, 40, 40);
  }
  ball(g, b, t) {
    const x = b.x * 40, y = b.y * 40, ring = (r, c, w, dash) => { g.beginPath(); g.setLineDash(dash ?? []); g.lineDashOffset = t / 40; g.arc(x, y, r, 0, 7); g.lineWidth = w; g.strokeStyle = c; g.stroke(); g.setLineDash([]); };
    if (b.power & 8) { g.fillStyle = `rgba(110,255,120,${0.2 + 0.08 * Math.sin(t / 90)})`; g.beginPath(); g.arc(x, y, 28, 0, 7); g.fill(); ring(27, '#7dff7a', 2.5, [8, 5]); }
    g.save(); g.translate(x, y); g.rotate(b.a); g.drawImage(this.s.tiles, (b.team === 2 ? 15 : 14) * 40, 0, 40, 40, -20, -20, 40, 40); g.restore();
    if (b.power & 1) ring(20.5, '#58e06a', 3);
    if (b.power & 2) ring(23, '#fff27a', 2, [3, 4]);
    if (b.power & 4) { g.fillStyle = `rgba(255,176,46,${0.55 + 0.35 * Math.sin(t / 110)})`; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); }
    if (b.flag) g.drawImage(this.s.tiles, (13 + (b.flag === 3 ? 0 : b.flag)) * 40, 40, 40, 40, x - 7, y - 52, 40, 40);
  }
  /* a ball that popped just now grows and fades */
  gone(g, p, t) {
    let last = null; for (const s of p.states) { if (s.t > t) break; if (s.dead && !last?.dead) last = s; else if (!s.dead) last = s; }
    if (!last?.dead || t - last.t > 260 || last.t >= p.left || !p.t.length) return;
    const b = ballAt(p, last.t - 1); if (!b) return;
    const u = (t - last.t) / 260; g.globalAlpha = 1 - u; const r = 20 * (1 + u * 0.9); g.drawImage(this.s.tiles, (b.team === 2 ? 15 : 14) * 40, 0, 40, 40, b.x * 40 - r, b.y * 40 - r, 2 * r, 2 * r); g.globalAlpha = 1;
  }
  board(g, W, t, ui) {
    const [, r, b] = scoreAt(this.g, t), c = clockAt(this.g, t), x = W / 2, w = 118 * ui, h = 46 * ui, y = 8 * ui;
    g.fillStyle = '#0e1114e0'; g.beginPath(); g.roundRect(x - w, y, 2 * w, h, 12 * ui); g.fill();
    g.textAlign = 'center'; g.font = `800 ${30 * ui}px system-ui, sans-serif`; g.fillStyle = RED; g.fillText(r, x - 82 * ui, y + 34 * ui); g.fillStyle = BLUE; g.fillText(b, x + 82 * ui, y + 34 * ui);
    g.font = `700 ${22 * ui}px system-ui, sans-serif`; g.fillStyle = '#eef2f4'; g.fillText(c.text, x, y + (c.kind === 'play' ? 31 : 24) * ui);
    if (c.kind !== 'play') { g.font = `${12 * ui}px system-ui, sans-serif`; g.fillStyle = '#c4ced5'; g.fillText(c.kind === 'overtime' ? 'Overtime' : 'Starts soon', x, y + 39 * ui); }
  }
  chat(g, low, t, ui) {
    const lines = this.g.chat.filter((c) => c.t <= t && t - c.t < 9000).slice(-5); let y = low - 14 * ui;
    g.textAlign = 'left'; g.font = `${15 * ui}px system-ui, sans-serif`;
    for (const c of lines.reverse()) {
      const p = c.from === null ? null : this.g.players.get(c.from), who = p ? `${p.name}${c.to === 'team' ? ' (team)' : ''}: ` : '';
      g.globalAlpha = Math.min(1, (9000 - (t - c.t)) / 1500); const a = g.measureText(who).width;
      write(g, who, 14 * ui, y, p?.team === 2 ? BLUE : RED, 3.5 * ui); write(g, c.text.slice(0, 90), 14 * ui + a, y, p ? '#fff' : '#d5dde2', 3.5 * ui); y -= 21 * ui;
    }
    g.globalAlpha = 1;
  }
}
function write(g, text, x, y, color, edge) { g.strokeStyle = '#0a0c0fe6'; g.lineWidth = edge; g.strokeText(text, x, y); g.fillStyle = color; g.fillText(text, x, y); }
function keys(g, v, x, y, r) {
  const at = [[1, 0, 1], [1, 1, 2], [0, 1, 4], [2, 1, 8]];
  for (const [i, j, bit] of at) { g.fillStyle = v & bit ? '#ffd277' : '#0a0c0fb0'; g.strokeStyle = v & bit ? '#0a0c0f' : '#ffffff70'; g.lineWidth = 1; g.beginPath(); g.roundRect(x + i * (r + 1.5), y + j * (r + 1.5), r, r, 2); g.fill(); g.stroke(); }
}
/* a heat picture from the counts of roll.js: clear, violet, orange, pale yellow */
export function warm(h) {
  const c = document.createElement('canvas'); c.width = h.w; c.height = h.h; const g = c.getContext('2d'), im = g.createImageData(h.w, h.h);
  const top = [...h.cells].filter((v) => v > 0).sort((a, b) => a - b), most = top[Math.floor(top.length * 0.985)] || 1, stops = [[60, 20, 110, 0], [122, 36, 150, 150], [236, 84, 72, 205], [255, 176, 54, 230], [255, 250, 190, 245]];
  h.cells.forEach((v, i) => { const u = Math.min(1, Math.sqrt(v / most)) * 4, a = Math.min(3, Math.floor(u)); for (let q = 0; q < 4; q++) im.data[4 * i + q] = stops[a][q] + (stops[a + 1][q] - stops[a][q]) * (u - a); });
  g.putImageData(im, 0, 0); return c;
}
