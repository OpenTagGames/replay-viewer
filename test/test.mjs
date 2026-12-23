/* node test/test.mjs: reads every example game and checks what is in it */
import assert from 'node:assert'; import { readFileSync, readdirSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
import { read, clockAt, scoreAt } from '../docs/lib/read.js'; import { ballAt, heat } from '../docs/lib/roll.js';
const dir = new URL('../docs/examples/', import.meta.url);
for (const f of readdirSync(dir).filter((x) => x.endsWith('.gz'))) {
  const g = read(gunzipSync(readFileSync(new URL(f, dir))).toString()), caps = [0, 1].map((i) => g.events.filter((e) => e.kind === 'capture' && e.team === i + 1).length);
  assert.deepEqual(caps, g.head.score); assert.deepEqual(scoreAt(g, g.length).slice(1), g.head.score); assert.equal(g.players.size, 8); assert.equal(clockAt(g, g.start).text, '3:00');
  let seen = 0; for (const p of g.players.values()) for (let t = g.start, old = null; t < g.end; t += 1000 / 60) {
    const b = ballAt(p, t); if (b) { seen++; assert(b.x > 0 && b.y > 0 && b.x < g.map.w && b.y < g.map.h); const n = g.map.tiles[Math.floor(b.x)][Math.floor(b.y)]; assert(n !== 0 && n !== 1, `${p.name} is in a wall of ${f} at ${t}`); } old = b;
  }
  assert(heat(g, [...g.players.values()]).count > 1000); console.log('ok', g.map.name, g.head.score.join(':'), seen, 'places');
}
