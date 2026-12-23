/* The walls and floor of a map, drawn from a texture pack's tiles.png. A copy of the part of the texture pack gallery's field.js which does that. */
var WALL_TABLE = "310:21,15 410:22,15 110:22,16 210:21,16 310d:1,7 410d:2,7 210d:1,8 321:9,19 421:10,19 121:10,20 221:9,20 321d:3,5 421d:4,5 221d:3,6 332:13,19 432:14,19 132:14,20 232:13,20 332d:19,5 432d:20,5 132d:20,6 343:1,15 443:2,15 143:2,16 243:1,16 343d:21,7 443d:22,7 143d:22,8 354:3,13 454:4,13 154:4,14 254:3,14 454d:18,3 154d:18,4 254d:17,4 365:13,17 465:14,17 165:14,18 265:13,18 465d:22,3 165d:22,4 265d:21,4 376:9,17 476:10,17 176:10,18 276:9,18 376d:1,3 176d:2,4 276d:1,4 307:19,13 407:20,13 107:20,14 207:19,14 307d:5,3 107d:6,4 207d:5,4 320:3,15 420:4,15 220:3,16 320d:21,1 420d:22,1 220d:21,2 331:11,13 431:12,13 131:12,14 231:11,14 331d:11,1 431d:12,1 342:19,15 442:20,15 142:20,16 342d:1,1 442d:2,1 142d:2,2 353:9,11 453:10,11 153:10,12 253:9,12 453d:14,3 153d:14,4 464:8,19 164:8,20 264:7,20 464d:4,7 164d:4,8 264d:3,8 375:11,5 475:12,5 175:12,8 275:11,8 175d:12,6 275d:11,6 306:15,19 106:16,20 206:15,20 306d:19,7 106d:20,8 206d:19,8 317:13,11 417:14,11 117:14,12 217:13,12 317d:9,3 217d:9,4 327:15,17 427:16,17 101:8,10 227:15,18 327d:17,7 227d:17,8 330:17,15 430:18,15 112:4,0 230:17,16 330d:7,1 430d:8,1 341:5,15 441:6,15 141:6,16 223:19,0 341d:15,1 441d:16,1 352:7,17 452:8,17 152:8,18 234:15,10 452d:6,7 152d:6,8 345:15,13 463:20,17 163:20,18 263:19,18 463d:4,1 163d:4,2 356:13,15 474:18,19 174:18,20 274:17,20 174d:20,10 274d:19,10 305:5,19 467:10,15 105:6,20 205:5,20 105d:4,10 205d:3,10 316:3,17 470:8,13 116:4,18 216:3,18 316d:19,1 216d:19,2 337:21,19 437:22,19 102:0,14 237:21,20 337d:21,9 102d:0,0 340:17,21 440:18,21 113:12,16 213:11,16 340d:7,5 440d:16,5 351:1,19 451:2,19 151:2,20 224:23,14 224d:23,0 451d:2,9 335:23,17 462:0,11 162:0,10 235:23,18 462d:0,9 162d:0,12 346:23,15 473:16,13 173:16,14 273:15,14 346d:5,9 173d:18,6 357:11,21 457:12,21 104:12,10 204:11,10 104d:14,10 204d:9,10 315:7,13 460:0,15 115:8,14 215:7,14 460d:18,9 215d:5,6 326:23,11 471:0,17 171:0,18 226:23,10 326d:23,9 226d:23,12 347:19,21 447:20,21 103:18,12 203:17,12 347d:7,3 103d:8,2 350:3,21 450:4,21 114:6,12 214:5,12 214d:15,2 450d:16,3 325:9,15 461:8,7 161:8,8 225:9,16 225d:17,10 461d:16,9 336:15,7 472:14,15 172:14,16 236:15,8 336d:7,9 172d:6,10 300:11,11 400:12,11 100:12,12 200:11,12 300d:11,17 400d:12,17 100d:12,20 200d:11,20";
var WALLS = /* @__PURE__ */ new Map();
for (const e of WALL_TABLE.split(" ")) {
  const [k, v] = e.split(":");
  const [c, r] = v.split(",").map(Number);
  WALLS.set(k, c * 32 + r);
}
var FULL_QUARTERS = [1, 2, 3, 4].map((k) => WALLS.get(`${k}00`));
var quarterAt = (q) => [q >> 5, q & 31];
var CORNERS = {
  "#": [1, 1, 1, 1],
  "=": [1, 1, 1, 1],
  "~": [1, 1, 1, 1],
  "&": [1, 1, 1, 1],
  $: [1, 1, 1, 1],
  "1": [3, 0, 4, 2],
  /* ◣ */
  "7": [2, 3, 0, 4],
  /* ◤ */
  "9": [4, 2, 3, 0],
  /* ◥ */
  "3": [0, 4, 2, 3]
  /* ◢ */
};
var AROUND = [[0, 0], [-1, 0], [-1, -1], [0, -1]];
function wallQuarters(m) {
  const { w, h, grid } = m;
  const out = new Int16Array(w * h * 4).fill(-1);
  const corner = (x, y, k) => x < 0 || y < 0 || x >= w || y >= h ? 0 : CORNERS[grid[y][x]]?.[k] ?? 0;
  const v = [0, 0, 0, 0];
  const slot = new Array(8).fill(false);
  for (let py = 0; py <= h; py++) {
    for (let px = 0; px <= w; px++) {
      let any = false, full = true;
      for (let k = 0; k < 4; k++) {
        v[k] = corner(px + AROUND[k][0], py + AROUND[k][1], k);
        if (v[k]) any = true;
        if (v[k] !== 1 && v[k] !== 2) full = false;
      }
      if (!any) continue;
      for (let k = 0; k < 4; k++) {
        slot[k * 2] = v[k] === 1 || v[k] === 2 || v[k] === 4;
        slot[k * 2 + 1] = v[k] === 1 || v[k] === 2 || v[k] === 3;
      }
      for (let k = 0; k < 4; k++) {
        if (!v[k]) continue;
        const tx = px + AROUND[k][0], ty = py + AROUND[k][1];
        let span = "00";
        if (!full) {
          let s = slot[k * 2] ? k * 2 : k * 2 + 1;
          for (let n = 0; n < 8 && slot[(s + 7) % 8]; n++) s = (s + 7) % 8;
          let e = s;
          for (let n = 0; n < 8 && slot[e % 8]; n++) e++;
          span = `${s}${e % 8}`;
        }
        const key2 = `${k + 1}${span}`;
        const q = (v[k] === 2 ? WALLS.get(`${key2}d`) : void 0) ?? WALLS.get(key2);
        if (q !== void 0) out[(ty * w + tx) * 4 + k] = q;
      }
    }
  }
  return out;
}

var SOLID = "#";
var POLY = { "#": [[0, 0], [1, 0], [1, 1], [0, 1]], "1": [[0, 0], [1, 1], [0, 1]], "7": [[0, 0], [1, 0], [0, 1]], "9": [[0, 0], [1, 0], [1, 1]], "3": [[1, 0], [1, 1], [0, 1]] };
var FLOOR = { "(": [14, 4], ")": [15, 4], y: [13, 5], "[": [14, 5], "]": [15, 5] };
var cell = (g, s, c, r, x, y, n = 1) => g.drawImage(s.tiles, c * 40, r * 40, 40 * n, 40 * n, x * 40, y * 40, 40 * n, 40 * n);
function layer(m, s, k = 1) {
  const w = m.rows[0].length, h = m.rows.length, c = document.createElement("canvas");
  c.width = Math.round(w * 40 * k);
  c.height = Math.round(h * 40 * k);
  const g = c.getContext("2d"), grid = m.rows.map((r) => [...r]), q = wallQuarters({ grid, w, h });
  g.scale(k, k);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ch = grid[y][x];
    if (ch === " " || ch === SOLID) continue;
    const f = FLOOR[ch] ?? [13, 4];
    cell(g, s, f[0], f[1], x, y);
    if (ch === "*") cell(g, s, 12, 0, x, y);
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ch = grid[y][x], p = POLY[ch];
    if (!p) continue;
    for (let k = 0; k < 4; k++) {
      const ox = k === 1 || k === 2 ? 20 : 0, oy = k > 1 ? 20 : 0, v = q[(y * w + x) * 4 + k];
      if (v < 0 && { "1": 1, "7": 2, "9": 3, "3": 0 }[ch] === k) continue;
      if (v < 0 && ch !== SOLID) {
        g.save();
        g.beginPath();
        p.forEach(([a2, b2]) => g.lineTo((x + a2) * 40, (y + b2) * 40));
        g.closePath();
        g.clip();
      }
      const [a, b] = quarterAt(v < 0 ? FULL_QUARTERS[k] : v);
      g.drawImage(s.tiles, a * 20, b * 20, 20, 20, x * 40 + ox, y * 40 + oy, 20, 20);
      if (v < 0 && ch !== SOLID) g.restore();
    }
  }
  return c;
}
export { layer, cell, FULL_QUARTERS, quarterAt };
