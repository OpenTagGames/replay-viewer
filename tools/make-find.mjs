/* Makes the small index files for "Find a game" from the lists that tools/make.mjs of ranked-replays writes beside each large file.
   node tools/make-find.mjs <folder with the lists, *.json> <folder for the index> "<address of the large files, with {pack}>"
   A list: [[game, day, map, kind, seconds, red, blue, from byte, bytes, [[name, number, team, rating before, after, ...], ...], voided], ...] */
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'; import { gzipSync } from 'node:zlib';
import { bucket } from '../docs/lib/find.js';
const [, , from, to, files] = process.argv, COUNT = 256, maps = new Map(), packs = [], numbers = new Map(), people = Array.from({ length: COUNT }, () => new Map()); let first = '9', last = '', games = 0;
for (const f of readdirSync(from).filter((x) => x.endsWith('.json')).sort()) {
  packs.push(f.slice(0, -5));
  for (const [game, day, map, , , red, blue, at, size, players] of JSON.parse(readFileSync(`${from}/${f}`, 'utf8'))) {
    let m = maps.get(map); if (!m) maps.set(map, m = { i: maps.size, rows: [] }); if (day < first) first = day; if (day > last) last = day; games++;
    const row = [game, m.i, day, red, blue, packs.length - 1, at, size], n = Math.floor(game / 1000); m.rows.push(row); if (!numbers.has(n)) numbers.set(n, []); numbers.get(n).push(row);
    for (const [name, , team, , after] of players) { const key = name.toLowerCase(), b = people[bucket(key, COUNT)]; if (!b.has(key)) b.set(key, { rows: [] }); const p = b.get(key); p.name = name; p.rows.push([...row, team, after === null ? null : Math.round(after)]); }
  }
}
const put = (f, x) => { const b = gzipSync(JSON.stringify(x), { level: 9 }); b[9] = 255; writeFileSync(`${to}/${f}.json.gz`, b); };
for (const d of ['p', 'm', 'n']) { rmSync(`${to}/${d}`, { recursive: true, force: true }); mkdirSync(`${to}/${d}`, { recursive: true }); }
people.forEach((b, i) => put(`p/${i}`, Object.fromEntries([...b].sort()))); for (const m of maps.values()) put(`m/${m.i}`, m.rows); for (const [n, rows] of numbers) put(`n/${n}`, rows);
writeFileSync(`${to}/index.json`, JSON.stringify({ games, first, last, buckets: COUNT, files, packs, maps: [...maps].map(([name, m]) => [name, m.rows.length]) }));
console.log(games, 'games,', maps.size, 'maps,', people.reduce((n, b) => n + b.size, 0), 'names');
