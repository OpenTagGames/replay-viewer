/* Makes replay files without any real player: bots with invented names play on our own maps, and every tick is written down in the format of FORMAT.md.
   node tools/make-example.mjs <folder of rolling-flags> [minutes]        https://github.com/OpenTagGames/rolling-flags */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const from = resolve(process.argv[2] ?? '../rolling-flags'), minutes = Number(process.argv[3] ?? 4), src = (f) => import(pathToFileURL(`${from}/src/${f}`));
const { loadBox2D } = await src('box2d.ts'), { readMap, buildMap } = await src('map.ts'), { Game } = await src('game.ts'), { Bots } = await src('bots.ts');
await loadBox2D(await readFile(`${from}/docs/box2d.wasm`));
const MAPS = ['crossroads', 'two-doors', 'twin-wells', 'diamonds', 'the-locks', 'open-court'];
const NAMES = ['Pebble', 'Marble', 'Clover', 'Button', 'Walnut', 'Pepper', 'Biscuit', 'Thimble'];
const CODE = { ' ': 0, '#': 1, 1: 1.1, 7: 1.2, 9: 1.3, 3: 1.4, R: 3, B: 4, Y: 16, '[': 17, ']': 18, o: 5, m: 14, n: 15, p: 13, u: 24, v: 25, '%': 6, '*': 7, '@': 10, G: 22, x: 8, g: 9, '(': 11, ')': 12, '=': 23 };
const POWER = [1, 2, 3], round = (n) => Math.round(n * 100) / 100, OUT = new URL('../docs/examples/', import.meta.url);
await mkdir(OUT, { recursive: true });

for (const [n, id] of MAPS.entries()) {
  const file = await readMap(await readFile(`${from}/docs/maps/${id}.png`), await readFile(`${from}/docs/maps/${id}.json`, 'utf8'), id), map = buildMap(file), game = new Game(map, 40 + n), bots = new Bots();
  game.endsAt = minutes * 3600;
  const lines = [], say = (t, kind, data) => lines.push([Math.round(t), kind, data]), at = (i) => ({ x: i % map.width, y: Math.floor(i / map.width) }), spot = new Map(map.pieces.map((p, i) => [i, { x: p.x - 0.5, y: p.y - 0.5 }]));
  const name = (i) => NAMES[(i + 3 * n) % 8], started = Date.UTC(2026, 11, 1 + 3 * n, 18, 5 * n), old = new Map(), stats = new Map(), taken = new Map();
  const tiles = Array.from({ length: map.width }, (_, x) => Array.from({ length: map.height }, (_, y) => CODE[file.tiles[y * map.width + x]] ?? 2));
  map.pieces.forEach((p, i) => { const { x, y } = spot.get(i); if (p.kind === 'gate' && p.gate) tiles[x][y] = [9, 9.2, 9.3, 9.1][p.gate]; });
  const change = (t, i, v) => say(t, 'mapupdate', { ...spot.get(i), v });
  const FULL = { boost: (p) => [5, 14, 15][p.team], bomb: () => 10, portal: (p) => [13, 24, 25][p.team], flag: (p) => [16, 3, 4][p.team] };
  say(0, 'time', { time: 2000, state: 3 }); say(0, 'score', { r: 0, b: 0 });
  for (let i = 0; i < 8; i++) game.add(name(i));
  const T0 = 2000, resting = new Set(), gates = [...game.gates]; let tick = 0;
  map.pieces.forEach((p, i) => { if (p.kind === 'power') change(T0, i, `6.${POWER[game.offers[i]]}`); });
  say(T0, 'time', { time: minutes * 60000, state: 1 });
  const count = (b, k, by = 1) => { const s = stats.get(b.id); s[k] = (s[k] ?? 0) + by; old.get(b.id)[k] = undefined; };
  for (const b of game.balls.values()) { stats.set(b.id, {}); old.set(b.id, {}); }
  const news = (t) => {
    const all = [];
    for (const b of game.balls.values()) {
      const o = old.get(b.id), s = stats.get(b.id), now = { name: b.name, team: b.team, dead: !b.alive, flag: b.flag < 0 ? null : [3, 1, 2][map.pieces[b.flag].team], grip: b.powers[0] > game.tick, bomb: b.powers[1] > game.tick, tagpro: b.powers[2] > game.tick, ac: b.powers[0] > game.tick ? 0.031 : 0.025, ms: 2.5 };
      const u = { id: b.id + 1 };
      ['up', 'down', 'left', 'right'].forEach((k, i) => { const v = (b.keys >> i) & 1; if (o[k] !== v) { o[k] = v; o.n = (o.n ?? 0) + 1; u[k] = v ? o.n : -o.n; } });
      for (const k in now) if (o[k] !== now[k]) { if (k === 'dead' && !now.dead) { u.directSet = true; o.due = 0; } o[k] = u[k] = now[k]; }
      for (const k in s) if (o[k] === undefined) { o[k] = u[k] = Math.floor(s[k]); }
      const bounce = Math.hypot(b.vx - (o.vx ?? 0), b.vy - (o.vy ?? 0)) > 1; o.vx = b.vx; o.vy = b.vy;
      if (b.portal === game.tick + 12 && !o.through) { u.directSet = true; o.due = 0; } o.through = b.portal > game.tick;
      if (b.alive && (bounce || !(o.due > game.tick))) { o.due = game.tick + 15; Object.assign(u, { rx: round((b.x - 0.5) / 2.5), ry: round((b.y - 0.5) / 2.5), lx: round(b.vx / 2.5), ly: round(b.vy / 2.5), a: round(b.spin), ra: round(b.angle) }); }
      if (Object.keys(u).length > 1) all.push(u);
    }
    if (all.length) say(t, 'p', all);
  };
  news(T0);
  let over = 0;
  while (!over || tick < over + 90) {
    const was = new Map([...game.balls.values()].map((b) => [b.id, { alive: b.alive, flag: b.flag, x: b.x, y: b.y }]));
    for (const b of game.balls.values()) b.keys = over ? 0 : bots.think(game, b);
    tick++; game.step(); const t = T0 + tick * 1000 / 60;
    for (const b of game.balls.values()) {
      const w = was.get(b.id);
      if (w.alive && !b.alive) {
        count(b, 's-pops'); say(t, 'splat', { x: Math.round((b.x - 0.5) * 40), y: Math.round((b.y - 0.5) * 40), t: b.team, temp: false }); if (w.flag >= 0) count(b, 's-drops');
        const by = [...game.balls.values()].filter((q) => q.team !== b.team && q.alive).sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y))[0];
        if (by && Math.hypot(by.x - b.x, by.y - b.y) < 1.3) { count(by, 's-tags'); if (w.flag >= 0) count(by, 's-returns'); }
      }
      if (b.flag >= 0) { const s = stats.get(b.id), h = (s['s-hold'] ?? 0) + 1 / 60; if (Math.floor(h) > Math.floor(s['s-hold'] ?? 0)) old.get(b.id)['s-hold'] = undefined; s['s-hold'] = h; }
    }
    for (const e of game.events) {
      const b = game.balls.get(e.ball);
      if (e.kind === 'grab') count(b, 's-grabs');
      if (e.kind === 'power') count(b, 's-powerups');
      if (e.kind === 'capture') { count(b, 's-captures'); say(t, 'score', { r: game.score[1], b: game.score[2] }); say(t, 'chat', { from: b.id + 1, to: 'all', message: ['Good run!', 'That was close.', 'Thanks for the block.'][(game.score[1] + game.score[2]) % 3] }); }
      if (e.kind === 'bomb') say(t, 'bomb', { x: Math.round((e.x - 0.5) * 40), y: Math.round((e.y - 0.5) * 40), type: b ? 1 : 2 });
      if (e.kind === 'overtime') say(t, 'time', { time: 0, state: 5 });
      if (e.kind === 'over') { over = tick; say(t, 'end', { winner: e.team === 1 ? 'red' : 'blue' }); }
    }
    map.pieces.forEach((p, i) => {
      if (p.kind === 'gate' && gates[i] !== game.gates[i]) change(t, i, [9, 9.2, 9.3, 9.1][gates[i] = game.gates[i]]);
      if (p.kind === 'flag') { const home = game.isHome(i); if ((taken.get(i) ?? true) !== home) { taken.set(i, home); change(t, i, home ? FULL.flag(p) : `${FULL.flag(p)}.1`); } }
      const rest = game.readyAt[i] > game.tick;
      if (rest && !resting.has(i)) { resting.add(i); change(t, i, p.kind === 'power' ? 6 : `${FULL[p.kind](p)}.1`); }
      if (!rest && resting.has(i)) { resting.delete(i); change(t, i, p.kind === 'power' ? `6.${POWER[game.offers[i]]}` : FULL[p.kind](p)); }
    });
    news(t);
    if (tick > 60 * 60 * 20) break;
  }
  const end = lines.find((l) => l[1] === 'end')?.[0] ?? lines.at(-1)[0];
  const head = { uuid: `example-${id}`, started, duration: end - T0, finished: true, mapName: file.name, mapType: map.pieces.some((p) => p.kind === 'flag' && !p.team) ? 'nf' : 'ctf', teams: { red: { name: 'Red', score: game.score[1] }, blue: { name: 'Blue', score: game.score[2] } }, winner: game.score[1] > game.score[2] ? 1 : 2, players: [...game.balls.values()].map((b) => ({ id: b.id + 1, team: b.team, displayName: b.name })), follow: n % 2 ? [] : [2] };
  const text = [[0, 'recorder-metadata', head], [0, 'map', { tiles, info: { name: file.name, author: 'Rolling flags', gameMode: 'normal' } }], ...lines].map((l) => JSON.stringify(l)).join('\n') + '\n';
  const packed = gzipSync(text, { level: 9 }); packed[9] = 255; await writeFile(new URL(`${id}.ndjson.gz`, OUT), packed);
  console.log(id, file.name, head.mapType, 'score', game.score.slice(1).join(':'), 'seconds', Math.round(end / 1000), 'KB', Math.round(packed.length / 1024));
  game.free();
}
