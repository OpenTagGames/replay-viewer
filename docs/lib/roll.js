/* Where a ball is between two lines of the file. The file holds a place and a speed about four times a second, and every key at the moment it was
   pressed. So the ball is rolled on from the older place with the game's own numbers, and back from the newer one. Where the two
   ways meet, it hit something. Lengths are in tiles, times in milliseconds. */
import { before, stateAt } from './read.js';
const STEP = 1000 / 60, SLOW = 0.5 / 60, FAR = 700;

function push(p, t) {
  const k = p.keyV[before(p.keyT, t)] ?? 0, [force, top] = p.moveV[before(p.moveT, t)] ?? [3.75, 6.25];
  return [(k & 8 ? 1 : 0) - (k & 4 ? 1 : 0), (k & 2 ? 1 : 0) - (k & 1 ? 1 : 0), force / 60, top];
}
/* n steps from place i, onward (way 1) or back (way -1), as [x, y, x, y, ...] */
function way(p, i, n, dir) {
  const out = new Float32Array(2 * n + 2); let x = p.x[i], y = p.y[i], vx = p.vx[i], vy = p.vy[i];
  out[0] = x; out[1] = y;
  for (let k = 1; k <= n; k++) {
    const [ax, ay, f, top] = push(p, p.t[i] + dir * (k - (dir > 0 ? 1 : 0)) * STEP);
    const on = (a, v) => (a && (Math.sign(a) !== Math.sign(v) || Math.abs(v) < top) ? a * f : 0);
    if (dir > 0) { vx = (vx + on(ax, vx)) * (1 - SLOW); vy = (vy + on(ay, vy)) * (1 - SLOW); x += vx / 60; y += vy / 60; }
    else { x -= vx / 60; y -= vy / 60; vx = vx / (1 - SLOW) - on(ax, vx); vy = vy / (1 - SLOW) - on(ay, vy); }
    out[2 * k] = x; out[2 * k + 1] = y;
  }
  return out;
}
const soft = (u) => u * u * (3 - 2 * u);
function piece(p, i) {
  const j = i + 1, time = p.t[j] - p.t[i], n = Math.max(1, Math.round(time / STEP)), F = way(p, i, n, 1), ex = p.x[j] - F[2 * n], ey = p.y[j] - F[2 * n + 1];
  if (Math.hypot(ex, ey) < 0.3) { for (let k = 0; k <= n; k++) { const s = soft(k / n); F[2 * k] += ex * s; F[2 * k + 1] += ey * s; } return F; }
  const G = way(p, j, n, -1); let best = 1e9, at = 0;
  for (let k = 0; k <= n; k++) { const d = Math.hypot(F[2 * k] - G[2 * (n - k)], F[2 * k + 1] - G[2 * (n - k) + 1]); if (d < best) { best = d; at = k; } }
  const gx = G[2 * (n - at)] - F[2 * at], gy = G[2 * (n - at) + 1] - F[2 * at + 1], jump = best > 3;   // that far without a word: it was put there
  const out = new Float32Array(2 * n + 2);
  for (let k = 0; k <= n; k++) {
    const first = k < at, s = jump ? 0 : first ? (0.5 * k) / Math.max(1, at) : 0.5 * ((n - k) / Math.max(1, n - at));
    out[2 * k] = first ? F[2 * k] + gx * s : G[2 * (n - k)] - gx * s; out[2 * k + 1] = first ? F[2 * k + 1] + gy * s : G[2 * (n - k) + 1] - gy * s;
  }
  return out;
}
/* {x, y, a} of a ball at t, or null when it is not on the map */
export function ballAt(p, t) {
  if (t < p.since || t >= p.left) return null;
  const s = stateAt(p, t); if (!s || s.dead) return null;
  const i = before(p.t, t); if (i < 0) return null;
  const j = i + 1, time = j < p.t.length ? p.t[j] - p.t[i] : 0, here = { x: p.x[i], y: p.y[i], a: p.a[i], team: s.team, flag: s.flag, power: s.power, vx: p.vx[i], vy: p.vy[i] };
  if (!time) return here;
  if (p.fresh[j] || time > FAR) {
    if (time > FAR && !p.fresh[j]) { const u = (t - p.t[i]) / time; here.x += (p.x[j] - p.x[i]) * u; here.y += (p.y[j] - p.y[i]) * u; return here; }
    const n = Math.min(20, Math.round(time / STEP)); if (p.at !== i || p.kind !== 'on') { p.way = way(p, i, n, 1); p.at = i; p.kind = 'on'; }
    const k = Math.min(n, (t - p.t[i]) / STEP), a = Math.floor(k), b = Math.min(n, a + 1); here.x = p.way[2 * a] + (p.way[2 * b] - p.way[2 * a]) * (k - a); here.y = p.way[2 * a + 1] + (p.way[2 * b + 1] - p.way[2 * a + 1]) * (k - a); return here;
  }
  if (p.at !== i || p.kind !== 'to') { p.way = piece(p, i); p.at = i; p.kind = 'to'; }
  const n = p.way.length / 2 - 1, u = (t - p.t[i]) / time, k = u * n, a = Math.min(n, Math.floor(k)), b = Math.min(n, a + 1), W = p.way;
  here.x = W[2 * a] + (W[2 * b] - W[2 * a]) * (k - a); here.y = W[2 * a + 1] + (W[2 * b + 1] - W[2 * a + 1]) * (k - a); here.a += (p.a[j] - p.a[i]) * u;
  return here;
}
/* how often balls were on each spot: cells of half a tile, players: a list, every tenth of a second */
export function heat(g, players) {
  const w = g.map.w * 2, h = g.map.h * 2, out = new Float32Array(w * h); let far = 0;
  for (const p of players) for (let t = g.start; t < g.end; t += 100) {
    const b = ballAt(p, t); if (!b) continue;
    const x = b.x * 2 - 0.5, y = b.y * 2 - 0.5, X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y; far++;
    for (const [i, j, s] of [[X, Y, (1 - u) * (1 - v)], [X + 1, Y, u * (1 - v)], [X, Y + 1, (1 - u) * v], [X + 1, Y + 1, u * v]]) if (i >= 0 && j >= 0 && i < w && j < h) out[j * w + i] += s;
  }
  return { w, h, cells: out, count: far };
}
/* tiles rolled and the highest speed */
export function rolled(g, p) {
  let way = 0, top = 0, old = null;
  for (let t = g.start; t < g.end; t += 100) { const b = ballAt(p, t); if (b && old) { const d = Math.hypot(b.x - old.x, b.y - old.y); if (d < 4) way += d; } old = b; }
  for (let i = before(p.t, g.start) + 1; i < p.t.length && p.t[i] <= g.end; i++) top = Math.max(top, Math.hypot(p.vx[i], p.vy[i]));
  return { way, top };
}
