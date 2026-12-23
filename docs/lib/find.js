/* Finds games in the public set: small files by name and by map, so that a search loads one of them and not the whole list. */
import { unpack } from './replay.js';
export function bucket(key, count) { let h = 0x811c9dc5; for (const c of new TextEncoder().encode(key)) h = Math.imul(h ^ c, 0x01000193) >>> 0; return h % count; }
export async function unzip(bytes) { return bytes[0] === 31 && bytes[1] === 139 ? new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) : bytes; }
export class Finder {
  static async open(base) { const r = await fetch(new URL('index.json', base)); if (!r.ok) return null; return new Finder(base, await r.json()); }
  constructor(base, index) { Object.assign(this, { base, index, kept: new Map() }); }
  async part(name) {
    if (!this.kept.has(name)) { const p = fetch(new URL(name, this.base)).then(async (r) => { if (!r.ok) throw new Error(name); return JSON.parse(new TextDecoder().decode(await unzip(new Uint8Array(await r.arrayBuffer())))); }); this.kept.set(name, p); p.catch(() => this.kept.delete(name)); }
    return this.kept.get(name);
  }
  row([game, map, day, red, blue, pack, at, size, team = 0, rating = null]) { return { game, map: this.index.maps[map][0], day, score: [red, blue], pack, at, size, team, rating }; }
  /* {name, rows} or null */
  async player(name) { const key = name.trim().toLowerCase(), p = (await this.part(`p/${bucket(key, this.index.buckets)}.json.gz`)); return Object.hasOwn(p, key) ? { name: p[key].name, rows: p[key].rows.map((r) => this.row(r)) } : null; }
  async onMap(name) { const i = this.index.maps.findIndex((m) => m[0] === name); return i < 0 ? [] : (await this.part(`m/${i}.json.gz`)).map((r) => this.row(r)); }
  async byNumber(game) { const r = (await this.part(`n/${Math.floor(game / 1000)}.json.gz`)).find((x) => x[0] === game); if (!r) throw new Error('This game is not in the set.'); return this.row(r); }
  /* many games lie in one large file, one after the other: only the piece with this game is loaded */
  async file(g) {
    const r = await fetch(new URL(this.index.files.replace('{pack}', this.index.packs[g.pack]), this.base), { headers: { Range: `bytes=${g.at}-${g.at + g.size - 1}` } }); if (!r.ok) throw new Error('This game could not be loaded.');
    const b = new Uint8Array(await r.arrayBuffer()); return r.status === 206 ? b : b.slice(g.at, g.at + g.size);
  }
}
/* a packed file as the lines of a replay file */
export async function linesOf(bytes) {
  const { head, lines } = await unpack(bytes); return [[0, 'recorder-metadata', { ...head.meta, uuid: `game-${head.game}` }], [0, 'map', head.map], ...lines];
}
/* many files as one zip, without packing them again: [{name, bytes}] */
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
export function zip(files) {
  const parts = [], list = []; let at = 0;
  for (const { name, bytes } of files) {
    let c = ~0; for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8); c = ~c >>> 0;
    const n = new TextEncoder().encode(name), h = new DataView(new ArrayBuffer(30)), e = new DataView(new ArrayBuffer(46));
    h.setUint32(0, 0x04034b50, true); e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true);
    for (const [v, o] of [[h, 4], [e, 6]]) { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 8, 0x21, true); v.setUint32(o + 10, c, true); v.setUint32(o + 14, bytes.length, true); v.setUint32(o + 18, bytes.length, true); v.setUint16(o + 22, n.length, true); }
    e.setUint32(42, at, true); parts.push(h, n, bytes); list.push(e, n); at += 30 + n.length + bytes.length;
  }
  const size = list.reduce((s, x) => s + x.byteLength, 0), end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...list, end], { type: 'application/zip' });
}
