/* The public replay format. pack(game) gives bytes, unpack(bytes) gives the game back. Works in a browser and in Node. FORMAT.md explains it.
   game = { head: {...}, lines: [[milliseconds, kind, data], ...] }, the lines are those of the game's own file. */
const HUNDREDTHS = new Set(['rx', 'ry', 'lx', 'ly', 'a', 'ra']), KEYS = new Set(['up', 'down', 'left', 'right']);
const ORDER = ['up', 'down', 'left', 'right', 'lx', 'ly', 'a', 'rx', 'ry', 'ra'], SPEED = { rx: 'lx', ry: 'ly', ra: 'a' };
const TOP = 2 ** 32;

/* a binary range coder: 11 bit chances that learn, 32 bit range */
class Writer {
  constructor() { this.low = 0; this.range = TOP - 1; this.cache = 0; this.size = 1; this.out = []; }
  shift() {
    if (this.low < 0xff000000 || this.low >= TOP) { const carry = this.low >= TOP ? 1 : 0; let c = this.cache; do { this.out.push((c + carry) & 255); c = 255; } while (--this.size); this.cache = Math.floor(this.low / 2 ** 24) & 255; }
    this.size++; this.low = (this.low % 2 ** 24) * 256;
  }
  bit(p, i, b) {
    const bound = (this.range >>> 11) * p[i];
    if (b) { this.low += bound; this.range = this.range - bound; p[i] -= p[i] >> 4; } else { this.range = bound; p[i] += (2048 - p[i]) >> 4; }
    while (this.range < 2 ** 24) { this.range = this.range * 256; this.shift(); }
    return b;
  }
  end() { for (let i = 0; i < 5; i++) this.shift(); return Uint8Array.from(this.out); }
}
class Reader {
  constructor(b) { this.b = b; this.p = 1; this.range = TOP - 1; this.code = 0; for (let i = 0; i < 4; i++) this.code = this.code * 256 + (b[this.p++] ?? 0); }
  bit(p, i) {
    const bound = (this.range >>> 11) * p[i]; let b;
    if (this.code < bound) { this.range = bound; p[i] += (2048 - p[i]) >> 4; b = 0; } else { this.code -= bound; this.range -= bound; p[i] -= p[i] >> 4; b = 1; }
    while (this.range < 2 ** 24) { this.range *= 256; this.code = this.code * 256 + (this.b[this.p++] ?? 0); }
    return b;
  }
}

/* Whole numbers from 0: first how many bits (6 decisions), then the bits; the two highest learn for each size. The same code writes and reads. */
class Model {
  constructor(coder) { this.c = coder; this.m = new Map(); }
  number(name, context, v) {
    const id = name + '/' + context; let p = this.m.get(id); if (!p) this.m.set(id, (p = new Uint16Array(64 + 41 * 8).fill(1024)));
    const c = this.c, size = v === undefined ? 0 : v === 0 ? 0 : Math.floor(Math.log2(v)) + 1; let n = 1;
    for (let i = 5; i >= 0; i--) n = n * 2 + c.bit(p, n, (size >> i) & 1);
    n -= 64; if (n < 2) return n;
    let r = 1, node = 1;
    for (let i = n - 2; i >= 0; i--) { const b = v === undefined ? 0 : Math.floor(v / 2 ** i) % 2, at = node < 8 ? 64 + n * 8 + node : 0; const g = at ? c.bit(p, at, b) : c.bit((FLAT[0] = 1024, FLAT), 0, b); r = r * 2 + g; node = node * 2 + g; }
    return r;
  }
  symbol(name, context, bits, v) {
    const id = name + '/' + context; let p = this.m.get(id); if (!p) this.m.set(id, (p = new Uint16Array(1 << bits).fill(1024)));
    let n = 1; for (let i = bits - 1; i >= 0; i--) n = n * 2 + this.c.bit(p, n, (v >> i) & 1);
    return n - (1 << bits);
  }
}
const FLAT = new Uint16Array(1);

const pushOf = (last, key) => { const on = (k) => ((last[k] ?? 0) > 0 ? 1 : 0); return key === 'lx' ? on('right') - on('left') : on('down') - on('up'); };
/* the guess of the next value, in whole hundredths; Math.trunc of whole numbers, so every language gets the same */
function guess(s, key, dt, now, t) {
  const L = s.last, old = L[key] ?? 0, fade = (v) => v - Math.trunc((v * dt) / 2000) + Math.trunc((v * dt * dt) / 8000000);
  if (key === 'a') return fade(old);
  if (key === 'lx' || key === 'ly') {
    const push = s.held[key]; let v = fade(old);
    const done = s.done[key] + push * (t - s.since[key]), way = Math.sign(done); if (way && old * way < 250) { v += Math.trunc((150 * done) / 1000); if (v * way > 250) v = 250 * way; }
    return v;
  }
  const k = SPEED[key]; return old + Math.trunc((((s.before[k] ?? 0) + (now[k] ?? L[k] ?? 0)) * dt) / 2000);
}
const hundredths = (v) => { if (typeof v !== 'number' || Math.abs(v) >= 1e9) return null; const h = Math.round(v * 100); return h / 100 === v && !Object.is(v, -0) ? h : null; };
const whole = (v) => (Number.isInteger(v) && Math.abs(v) < 2 ** 40 && !Object.is(v, -0) ? v : null);
const zig = (d) => (d >= 0 ? d * 2 : -d * 2 - 1), zag = (u) => (u % 2 ? -(u + 1) / 2 : u / 2), near = (dt) => (dt <= 20 ? 0 : dt <= 60 ? 1 : dt <= 150 ? 2 : dt <= 260 ? 3 : 4), width = (d) => { d = Math.abs(d); return d === 0 ? 0 : d < 3 ? 1 : d < 12 ? 2 : d < 60 ? 3 : 4; };
/* keys and speeds first, because the guess of a place needs them */
const inOrder = (names) => [...names.filter((k) => !ORDER.includes(k)), ...ORDER.filter((k) => names.includes(k))];

/* one walk for both ways: with lines it writes, without lines it reads */
function walk(model, head, lines) {
  const out = [], kindNo = new Map(), setNo = new Map(), wordNo = new Map(), states = new Map(), odd = head.odd, sorted = head.sets.map(inOrder); let t = 0, lastKind = 0, oddAt = 0, late = 0;
  const due = (id) => (t - (states.get(id)?.seen ?? 0) > 235 ? 1 : 0);
  const writing = !!lines, total = writing ? lines.length : head.lines;
  for (let i = 0; i < total; i++) {
    const line = lines?.[i]; const step = model.number('time', lastKind * 8 + Math.min(7, late), writing ? line[0] - t : undefined); t += step; late = step < 9 ? late : step < 20 ? 1 : step < 40 ? 2 : 3;
    let k; if (writing) { k = kindNo.get(line[1]); if (k === undefined) { kindNo.set(line[1], (k = head.kinds.length)); head.kinds.push(line[1]); } } k = model.symbol('kind', lastKind, 5, k); lastKind = k; const kind = head.kinds[k];
    const loose = kind === 'object';   // a loose ball: one thing a line, places as for players
    if (kind !== 'p' && !loose) {
      let w; if (writing) { const text = JSON.stringify(line[2]), all = (head.words[kind] ??= []); let m = wordNo.get(kind); if (!m) wordNo.set(kind, (m = new Map())); w = m.get(text); if (w === undefined) { m.set(text, (w = all.length)); all.push(line[2]); } }
      w = model.number('word ' + kind, 0, w); if (!writing) out.push([t, kind, structuredClone(head.words[kind][w])]); continue;
    }
    const many = loose ? 1 : model.number('count', (step < 9 ? 0 : 1) + due(1) * 2 + due(5) * 4, writing ? line[2].length : undefined), data = []; let who = 0;
    for (let j = 0; j < many; j++) {
      const o = writing ? (loose ? line[2] : line[2][j]) : null, id = loose ? model.number('loose', 0, writing ? o.id + 9 : undefined) - 9 : model.number('player', Math.min(who, 31) * 4 + due(who + 1) * 2 + (step < 9 ? 1 : 0), writing ? o.id : undefined); if (!loose) who = id;
      const me = loose ? `loose ${id}` : id; let s = states.get(me); if (!s) states.set(me, (s = { last: {}, done: { lx: 0, ly: 0 }, since: { lx: 0, ly: 0 }, at: {}, was: {}, before: {}, count: 0, set: 0, seen: 0 }));
      let n; if (writing) { const names = Object.keys(o).filter((q) => q !== 'id'), text = names.join(); n = setNo.get(text); if (n === undefined) { setNo.set(text, (n = head.sets.length)); head.sets.push(names); sorted.push(inOrder(names)); } }
      n = model.number(loose ? 'loose set' : 'set', Math.min(17, Math.floor((t - s.seen + 4) / 16)) * 2 + (many > 3 ? 1 : 0), n); s.set = n;
      const names = sorted[n], now = {}, held = [pushOf(s.last, 'lx'), pushOf(s.last, 'ly')], r = { id }; for (const q of head.sets[n]) r[q] = null; s.held = { lx: held[0], ly: held[1] }; s.before = { ...s.last }; const count = s.count;
      for (const q of names) {
        const fine = HUNDREDTHS.has(q), key = KEYS.has(q), v = o?.[q], dt = Math.min(t - (s.at[q] ?? t), 1000), old = s.last[q] ?? 0;
        const context = fine ? near(dt) * 5 + (s.was[q] ?? 0) : 0, expected = fine ? guess(s, q, dt, now, t) : old; let u;
        if (writing) {
          const w = fine ? hundredths(v) : whole(v);
          if (w === null) { u = v === null ? 0 : v === false ? 1 : v === true ? 2 : 3; if (u === 3) odd.push(v); }
          else if (key) { const size = Math.abs(w); u = 4 + (w === 0 ? 0 : 1 + zig(size - count - 1) * 2 + ((w > 0) === old > 0 ? 1 : 0)); }
          else u = 4 + zig(w - expected);
        }
        u = model.number(q, context, u); let w;
        if (u < 4) { r[q] = u === 0 ? null : u === 3 ? odd[oddAt++] : u === 2; if (ORDER.includes(q)) { s.last[q] = typeof r[q] === 'number' ? Math.round(r[q] * 100) : 0; s.at[q] = t; } continue; }
        u -= 4;
        if (key) { if (u === 0) w = 0; else { const same = (u - 1) % 2, size = zag((u - 1 - same) / 2) + count + 1; w = (old > 0) === (same === 1) ? size : -size; } s.count = Math.max(s.count, Math.abs(w)); } else w = zag(u) + expected;
        r[q] = fine ? w / 100 : w; if (fine) s.was[q] = width(w - expected); s.last[q] = now[q] = w; s.at[q] = t; if (q === 'rx' || q === 'ry') s.seen = t;
      }
      ['lx', 'ly'].forEach((k, i) => { if (k in now) s.done[k] = 0; else s.done[k] += held[i] * (t - s.since[k]); s.since[k] = t; });
      data.push(r);
    }
    if (!writing) out.push([t, kind, loose ? data[0] : data]);
  }
  return out;
}
const zip = async (b, way) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(way)).arrayBuffer());
export async function pack(game) {
  const head = { ...game.head, kinds: [], sets: [], words: {}, odd: [], lines: game.lines.length }, w = new Writer(); walk(new Model(w), head, game.lines);
  const body = w.end(), h = await zip(new TextEncoder().encode(JSON.stringify(head)), new CompressionStream('gzip')), out = new Uint8Array(8 + h.length + body.length);
  out.set([82, 82, 80, 49]); new DataView(out.buffer).setUint32(4, h.length, true); out.set(h, 8); out.set(body, 8 + h.length); return out;
}
/* only the head: map, players, ratings, score */
export async function readHead(b) {
  if (b[0] !== 82 || b[1] !== 82 || b[2] !== 80 || b[3] !== 49) throw new Error('This is not a packed replay.');
  const n = new DataView(b.buffer, b.byteOffset).getUint32(4, true); return [JSON.parse(new TextDecoder().decode(await zip(b.subarray(8, 8 + n), new DecompressionStream('gzip')))), 8 + n];
}
export async function unpack(b) {
  const [head, at] = await readHead(b), lines = walk(new Model(new Reader(b.subarray(at))), head, null); const { kinds, sets, words, odd, lines: n, ...rest } = head; return { head: rest, lines };
}
/* the game's own file format: one [milliseconds, kind, data] a line */
export function ownFile({ head, lines }) {
  const { map, meta } = head, first = [[0, 'recorder-metadata', meta], [0, 'map', { ...map, splats: [] }]];
  return [...first, ...lines].map((l) => JSON.stringify(l)).join('\n') + '\n';
}
