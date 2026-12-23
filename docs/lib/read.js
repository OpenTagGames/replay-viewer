/* Reads a replay file. A file is text, packed with gzip or not: one line for each thing that happened, [milliseconds, kind, data].
   FORMAT.md says what is in the lines. The answer is one plain object that roll.js and draw.js use. */
export const STATS = ['captures', 'grabs', 'hold', 'returns', 'prevent', 'tags', 'pops', 'drops', 'support', 'powerups'];
const KEYS = ['up', 'down', 'left', 'right'], POWERS = { jukeJuice: 1, grip: 1, speed: 2, bomb: 4, tagpro: 8 };
const isPacked = (b) => b[0] === 31 && b[1] === 139;

export async function unpack(blob) {
  const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  return new Response(isPacked(head) ? blob.stream().pipeThrough(new DecompressionStream('gzip')) : blob.stream()).text();
}

/* Only the first line, for the list of many files */
export async function readHead(blob) {
  const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  const stream = (isPacked(head) ? blob.stream().pipeThrough(new DecompressionStream('gzip')) : blob.stream()).pipeThrough(new TextDecoderStream());
  const reader = stream.getReader(); let text = '';
  while (!text.includes('\n') && text.length < 4e6) { const { value, done } = await reader.read(); if (done) break; text += value; }
  reader.cancel().catch(() => {});
  const line = JSON.parse(text.split('\n')[0]);
  if (!Array.isArray(line) || line[1] !== 'recorder-metadata' || !line[2]) throw new Error('This is not a replay file.');
  return about(line[2]);
}
export function about(m) {
  return {
    id: String(m.uuid ?? ''), started: Number(m.started) || 0, length: Number(m.duration) || 0, map: String(m.mapName ?? 'Unknown map'), kind: String(m.mapType ?? '').toLowerCase(),
    score: [Number(m.teams?.red?.score) || 0, Number(m.teams?.blue?.score) || 0], names: [String(m.teams?.red?.name || 'Red'), String(m.teams?.blue?.name || 'Blue')], winner: Number(m.winner) || 0,
    players: (m.players ?? []).map((p) => ({ id: p.id, team: p.team, name: String(p.displayName ?? p.name ?? 'Somebody') })), own: m.follow?.[0]?.id ?? m.follow?.[0] ?? null,
  };
}

export function read(text) {
  const lines = []; let bad = 0;
  for (let from = 0, to; from < text.length; from = to + 1) {
    to = text.indexOf('\n', from); if (to < 0) to = text.length;
    if (to - from < 5) continue;
    let line; try { line = JSON.parse(text.slice(from, to)); } catch { bad++; continue; }
    if (Array.isArray(line) && typeof line[0] === 'number') lines.push(line); else bad++;
  }
  if (!lines.length) throw new Error('This is not a replay file.');
  return readLines(lines, bad);
}
export function readLines(lines, bad = 0) {
  const g = { head: null, map: null, players: new Map(), tiles: new Map(), events: [], chat: [], score: [[0, 0, 0]], clock: [], splats: [], booms: [], spawns: [], things: new Map(), rating: new Map(), start: 0, end: 0, last: 0 };
  for (const [t, kind, data] of lines) take(g, t, kind, data);
  if (!g.map) throw new Error('There is no map in this file, so it cannot be shown.');
  g.head ??= about({}); g.bad = bad;
  g.start = (g.clock.find((c) => c.state === 1) ?? g.clock[0] ?? { t: 0 }).t;
  g.end ||= Math.max(g.last, 1000);
  g.length = Math.max(g.end + 1500, 1000);
  for (const p of g.players.values()) finish(p);
  g.events.sort((a, b) => a.t - b.t);
  return g;
}

function take(g, t, kind, d) {
  switch (kind) {
    case 'recorder-metadata': g.head = about(d); for (const p of d.players ?? []) if (p.before && p.after) g.rating.set(p.displayName, [p.before.skill, p.after.skill]); break;
    case 'map': g.map = { name: d.info?.name ?? g.head?.map ?? '', author: d.info?.author ?? '', tiles: d.tiles, w: d.tiles.length, h: d.tiles[0].length }; break;
    case 'mapupdate': for (const u of Array.isArray(d) ? d : [d]) { const k = `${u.x},${u.y}`; let l = g.tiles.get(k); if (!l) g.tiles.set(k, l = { x: u.x, y: u.y, t: [], v: [] }); l.t.push(t); l.v.push(String(u.v)); } break;
    case 'time': g.clock.push({ t, time: d.time, state: d.state }); break;
    case 'score': { const l = g.score.at(-1); if (l[1] !== d.r || l[2] !== d.b) g.score.push([t, d.r, d.b]); break; }
    case 'end': g.end = t; g.winner = d?.winner; break;
    case 'chat': if (d?.message) g.chat.push({ t, from: typeof d.from === 'number' ? d.from : null, to: d.to, text: String(d.message) }); break;
    case 'splat': g.splats.push({ t, x: d.x / 40 + 0.5, y: d.y / 40 + 0.5, team: d.t }); break;
    case 'bomb': g.booms.push({ t, x: d.x / 40 + 0.5, y: d.y / 40 + 0.5, big: d.type === 2 }); break;
    case 'spawn': g.spawns.push({ t, x: d.x / 40 + 0.5, y: d.y / 40 + 0.5, team: d.t, wait: d.w || 0 }); break;
    case 'playerLeft': case 'removeQuitter': { const p = g.players.get(d); if (p) { p.left = t; p.states.push({ ...p.states.at(-1), t, dead: true }); } break; }
    case 'object': { let o = g.things.get(d.id); if (!o) g.things.set(d.id, o = { t: [], x: [], y: [], now: {} }); Object.assign(o.now, d); o.t.push(t); o.x.push(o.now.rx * 2.5 + 0.5); o.y.push(o.now.ry * 2.5 + 0.5); break; }
    case 'postGameStats': for (const p of d?.players ?? []) g.rating.set(p.name, [p.preGameSkill, p.postGameSkill]); break;
    case 'p': for (const u of Array.isArray(d) ? d : d?.u ?? []) player(g, t, u); g.last = t; break;
  }
}

const EVENTS = { 's-captures': 'capture', 's-grabs': 'grab', 's-pops': 'pop', 's-returns': 'return', 's-tags': 'tag', 's-powerups': 'power' };
function player(g, t, u) {
  let p = g.players.get(u.id);
  if (!p) g.players.set(u.id, p = { id: u.id, name: '', team: 1, now: { up: 0, down: 0, left: 0, right: 0, dead: true }, since: t, left: Infinity, t: [], x: [], y: [], vx: [], vy: [], a: [], fresh: [], keyT: [], keyV: [], moveT: [], moveV: [], states: [], hasKeys: false });
  p.left = Infinity;   // back again
  const s = p.now, was = { ...s }; Object.assign(s, u);
  if (u.name !== undefined) p.name = String(u.name);
  if (u.team !== undefined) p.team = u.team;
  for (const k in EVENTS) if (u[k] > (was[k] ?? 0) && was.team !== undefined) g.events.push({ t, kind: EVENTS[k], id: u.id, team: p.team });
  if (KEYS.some((k) => k in u)) { const v = KEYS.reduce((n, k, i) => n | (s[k] > 0 ? 1 << i : 0), 0); if (v !== (p.keyV.at(-1) ?? 0)) { p.keyT.push(t); p.keyV.push(v); if (v) p.hasKeys = true; } }
  if ('ac' in u || 'ms' in u) { p.moveT.push(t); p.moveV.push([(s.ac ?? 0.025) * 60 * 2.5, (s.ms ?? 2.5) * 2.5]); }
  const back = was.dead && s.dead === false;
  if (['dead', 'flag', 'team', ...Object.keys(POWERS)].some((k) => k in u)) {
    let power = 0; for (const k in POWERS) if (s[k]) power |= POWERS[k];
    p.states.push({ t, dead: !!s.dead, flag: s.flag || 0, team: p.team, power });
  }
  if (('rx' in u || 'ry' in u || 'lx' in u || 'ly' in u || 'ra' in u) && s.rx !== undefined && s.ry !== undefined) {
    p.t.push(t); p.x.push(s.rx * 2.5 + 0.5); p.y.push(s.ry * 2.5 + 0.5); p.vx.push((s.lx || 0) * 2.5); p.vy.push((s.ly || 0) * 2.5); p.a.push(s.ra || 0);
    p.fresh.push(back || u.directSet === true || p.t.length === 1);
  }
}
/* the sums at the end of the game */
function finish(p) {
  p.sum = Object.fromEntries(STATS.map((k) => [k, p.now[`s-${k}`] || 0])); p.sum.score = p.now.score || 0;
  delete p.now;
}
/* the last place in a sorted list that is not after t, -1: none */
export function before(list, t) {
  let a = 0, b = list.length; while (a < b) { const m = (a + b) >> 1; if (list[m] <= t) a = m + 1; else b = m; }
  return a - 1;
}
export function stateAt(p, t) { let a = 0, b = p.states.length; while (a < b) { const m = (a + b) >> 1; if (p.states[m].t <= t) a = m + 1; else b = m; } return p.states[a - 1]; }
export const keysAt = (p, t) => p.keyV[before(p.keyT, t)] ?? 0;
export function scoreAt(g, t) { let s = g.score[0]; for (const x of g.score) if (x[0] <= t) s = x; return s; }
/* the clock on the wall: it counts down, and up in overtime */
export function clockAt(g, t) {
  let c = g.clock[0]; for (const x of g.clock) if (x.t <= t && x.state !== 7) c = x;
  if (!c) return { text: clock(t), kind: 'play' };
  const gone = Math.min(t, g.end) - c.t;
  return c.state === 5 ? { text: clock(Math.max(0, c.time + gone)), kind: 'overtime' } : { text: clock(Math.max(0, c.time - gone)), kind: c.state === 3 ? 'before' : 'play' };
}
export const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
