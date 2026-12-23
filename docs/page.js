import { unpack, readHead, read, readLines, about, clock, stateAt, STATS } from './lib/read.js';
import { ballAt, heat, rolled } from './lib/roll.js';
import { Finder, linesOf, zip } from './lib/find.js';
import { readHead as setHead } from './lib/replay.js';
import { Scene, sheets, warm, RED, BLUE } from './lib/draw.js';
const $ = (id) => document.getElementById(id), add = (to, tag, more = {}) => to.appendChild(Object.assign(document.createElement(tag), more));
const say = (text) => { $('said').textContent = text; }, num = (n, d = 0) => Number(n).toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d });
const store = { get: (k) => { try { return localStorage.getItem(`replay-viewer-${k}`); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(`replay-viewer-${k}`, v); } catch { /* private window */ } } };
const WORDS = { capture: 'captures', grab: 'grabs the flag', pop: 'pops', return: 'returns the flag', tag: 'tags', power: 'takes a power-up' };
const NAMES = { capture: 'Captures', grab: 'Grabs', pop: 'Pops', return: 'Returns', tag: 'Tags', power: 'Power-ups' };
const { packs } = await (await fetch('packs.json')).json();
const cv = $('field'), ctx = cv.getContext('2d', { alpha: false }), small = () => innerWidth <= 700, kinds = new Set(small() ? ['capture', 'grab'] : ['capture', 'grab', 'pop', 'return']);
let G = null, scene = null, t = 0, playing = false, speed = 1, own = null, zoom = 1, pan = [0, 0], heatPic = null, looks = 'blue-slate', film = null, asked = 0;

/* ---------- a game ---------- */
async function show(what, from = {}) {
  const n = ++asked, game = typeof what === 'string' ? read(what) : readLines(what), s = await sheets(looks); if (n !== asked) return;
  if (film) stopFilm(false);
  G = game; scene = new Scene(G, s); window.replay = { game: G, get t() { return t; } };
  G.list = [...G.players.values()].filter((p) => p.t.length).sort((a, b) => a.team - b.team || a.id - b.id);
  G.names = new Map(G.list.map((p) => [p.id, p.name]));
  $('welcome').hidden = from.welcome !== true;
  own = null; const mine = from.follow ?? store.get('me'), me = G.list.find((p) => p.name === mine) ?? G.list.find((p) => p.id === G.head.own);
  if (me && !from.whole) own = me.id;
  t = from.t ?? Math.max(0, G.start - 1500); zoom = 1; pan = [0, 0]; play(from.still !== true);
  $('chatlabel').hidden = !G.chat.some((c) => c.from !== null);
  fillWho(); fillPlayers(); fillMoments(); fillHeat(); say(''); lineStill = null;
  $('line').setAttribute('aria-valuemax', Math.round((G.length - G.start) / 1000));
}
function play(on) { playing = on; $('play').setAttribute('aria-label', on ? 'Pause' : 'Play'); $('playicon').setAttribute('d', on ? 'M5 3h4v14H5zM11 3h4v14h-4z' : 'M5 3l12 7-12 7z'); }
const go = (to) => { t = Math.max(0, Math.min(G.length, to)); };
function follow(id) { own = id; pan = [0, 0]; for (const b of $('who').children) b.setAttribute('aria-pressed', b.dataset.id === String(id ?? 'all')); if (id !== null) store.set('follow', G.names.get(id)); }
function fillWho() {
  $('who').replaceChildren(); const all = add($('who'), 'button', { textContent: 'Whole map' }); all.dataset.id = 'all'; all.onclick = () => follow(null);
  for (const p of G.list) {
    const b = add($('who'), 'button', { className: p.team === 2 ? 'blue' : '', title: `Follow ${p.name}` }); b.dataset.id = p.id; add(b, 'i'); add(b, 'b', { textContent: p.name });
    b.onclick = () => follow(own === p.id ? null : p.id);
  }
  follow(own);
}
const sees = () => {
  const W = cv.width, H = cv.height, r = devicePixelRatio || 1, side = small() ? 0 : $('who').offsetWidth + 16, top = small() ? 54 : 0, low = small() ? 56 : 0;
  const whole = Math.min((W - 2 * 8 * r - side * r) / scene.w, (H - (top + low + 12) * r) / scene.h);
  return { W, H, r, dx: (side * r) / 2, dy: ((top - low) * r) / 2, S: (own === null ? whole : Math.max(whole, Math.min(40 * r, Math.max(W / 34, H / 20)))) * zoom };
};
let center = null;
function look(W, H, S, at, dx = 0, dy = 0) {
  let cx = scene.w / 2, cy = scene.h / 2;
  if (own !== null) {
    const p = G.players.get(own), b = ballAt(p, at);
    if (b) center = { id: own, x: b.x, y: b.y, t: at };
    else if (center?.id !== own) { const i = Math.max(0, p.t.findIndex((x) => x > at)); center = { id: own, x: p.x[i], y: p.y[i], t: at }; }
    cx = center.x; cy = center.y;
  }
  cx += pan[0]; cy += pan[1];
  /* no more than a little of the outside */
  const fit = (c, all, seen) => (all + 2 <= seen ? all / 2 : Math.max(seen / 2 - 1, Math.min(all + 1 - seen / 2, c)));
  const free = own === null && zoom === 1;
  return { S, cx: free ? cx - dx / S : fit(cx, scene.w, W / S), cy: free ? cy - dy / S : fit(cy, scene.h, H / S), own, names: $('shownames').checked, keys: $('showkeys').checked, chat: $('showchat').checked, board: true };
}
let old = 0;
function frame(now) {
  const dt = Math.min(100, now - old); old = now;
  if (G) {
    if (film) filmStep(dt); else if (playing) { t += dt * speed; if (t >= G.length) { t = G.length; play(false); } }
    const r = devicePixelRatio || 1, W = Math.round(cv.clientWidth * r), H = Math.round(cv.clientHeight * r);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    if (W && H) { const v = sees(); scene.paint(ctx, W, H, t, { ...look(W, H, v.S, t, v.dx, v.dy), ui: r, low: small() ? 52 * r : 0, board: $('welcome').hidden }); }
    drawLine(); $('time').textContent = `${clock(Math.max(0, t - G.start))} / ${clock(G.end - G.start)}`;
    if (Math.floor(now / 200) !== Math.floor((now - dt) / 200)) for (const b of $('who').children) if (b.dataset.id !== 'all') b.classList.toggle('away', stateAt(G.players.get(+b.dataset.id), t)?.dead !== false);
  }
  requestAnimationFrame(frame);
}

/* ---------- the line of time ---------- */
const line = $('line'), lg = line.getContext('2d'); let lineStill = null, hover = null;
const SIDE = 16, X = (at, w) => SIDE + ((at - G.start) / (G.end - G.start)) * (w - 2 * SIDE), T = (x, w) => G.start + ((x - SIDE) / (w - 2 * SIDE)) * (G.end - G.start);
function mark(g, e, x, y) {
  g.fillStyle = g.strokeStyle = e.team === 2 ? BLUE : RED; g.lineWidth = 2; g.beginPath();
  if (e.kind === 'capture') { g.fillRect(x - 1.5, 12, 3, 56); g.arc(x, y, 7, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
  else if (e.kind === 'grab') { g.moveTo(x - 3, y + 6); g.lineTo(x - 3, y - 6); g.lineTo(x + 5, y - 2.5); g.lineTo(x - 3, y + 1); g.stroke(); g.fill(); }
  else if (e.kind === 'pop') { g.arc(x, y, 3.6, 0, 7); g.stroke(); }
  else if (e.kind === 'return') { g.arc(x, y, 4, 0, 7); g.fill(); }
  else if (e.kind === 'tag') { g.moveTo(x, y - 5); g.lineTo(x + 5, y); g.lineTo(x, y + 5); g.lineTo(x - 5, y); g.fill(); }
  else g.fillRect(x - 3.5, y - 3.5, 7, 7);
}
function drawLine() {
  const r = devicePixelRatio || 1, w = line.clientWidth, h = line.clientHeight, key = `${w} ${r} ${[...kinds]}`; if (!w) return;
  if (lineStill?.key !== key) {
    const c = document.createElement('canvas'); c.width = w * r; c.height = h * r; const g = c.getContext('2d'); g.scale(r, r); g.font = '13px system-ui, sans-serif'; g.textAlign = 'center';
    g.fillStyle = '#232b32'; g.beginPath(); g.roundRect(SIDE - 8, 12, w - 2 * SIDE + 16, 56, 8); g.fill();
    const step = (G.end - G.start) / (w > 700 ? 12 : 5), every = [15e3, 30e3, 60e3, 120e3, 300e3].find((s) => s >= step) ?? 600e3;
    for (let q = 0; q <= G.end - G.start; q += every) { const x = X(G.start + q, w); g.fillStyle = '#39444d'; g.fillRect(x, 12, 1, 56); g.fillStyle = '#a9b4bc'; g.fillText(clock(q), Math.max(20, Math.min(w - 20, x)), 81); }
    for (const pass of [false, true]) for (const e of G.events) if (kinds.has(e.kind) && (e.kind === 'capture') === pass && e.t >= G.start) mark(g, e, X(e.t, w), e.team === 2 ? 54 : 26);
    lineStill = { key, c }; line.width = c.width; line.height = c.height;
  }
  lg.setTransform(1, 0, 0, 1, 0, 0); lg.clearRect(0, 0, line.width, line.height); lg.drawImage(lineStill.c, 0, 0); lg.setTransform(r, 0, 0, r, 0, 0);
  if (!$('filmbox').hidden) { const a = X(clip[0], w), b = X(clip[1], w); lg.fillStyle = '#f2b84b38'; lg.fillRect(a, 12, b - a, 56); lg.fillStyle = '#f2b84b'; lg.fillRect(a - 1, 12, 2, 56); lg.fillRect(b - 1, 12, 2, 56); }
  const x = Math.max(SIDE - 8, Math.min(w - SIDE + 8, X(t, w))); lg.fillStyle = '#fff'; lg.fillRect(x - 1, 6, 2, 66); lg.beginPath(); lg.arc(x, 7, 6, 0, 7); lg.fill();
  if (hover) {
    const e = nearest(hover.x, hover.y), text = e ? `${clock(e.t - G.start)}  ${G.names.get(e.id) ?? ''} ${WORDS[e.kind]}` : clock(Math.max(0, T(hover.x, w) - G.start));
    lg.font = '14px system-ui, sans-serif'; const m = lg.measureText(text).width + 20, at = Math.max(4, Math.min(w - m - 4, hover.x - m / 2)); lg.fillStyle = '#0a0c0ff2'; lg.beginPath(); lg.roundRect(at, 28, m, 26, 7); lg.fill(); lg.fillStyle = '#fff'; lg.textAlign = 'left'; lg.fillText(text, at + 10, 46);
  }
}
function nearest(x, y) {
  let best = null, d = 9; for (const e of G.events) if (kinds.has(e.kind) && e.t >= G.start) { const n = Math.hypot(X(e.t, line.clientWidth) - x, ((e.team === 2 ? 54 : 26) - y) / 3) - (e.kind === 'capture' ? 2 : 0); if (n < d) { d = n; best = e; } } return best;
}
const jump = (e) => { go(e.t - 2500); play(true); };
let dragging = false;
line.onpointerdown = (e) => { if (!G) return; const e2 = nearest(e.offsetX, e.offsetY); line.setPointerCapture(e.pointerId); if (e2) jump(e2); else { dragging = true; go(T(e.offsetX, line.clientWidth)); } $('welcome').hidden = true; };
line.onpointermove = (e) => { if (!G) return; if (e.pointerType === 'mouse') hover = { x: e.offsetX, y: e.offsetY }; if (dragging) go(T(e.offsetX, line.clientWidth)); };
line.onpointerup = line.onpointercancel = () => { dragging = false; }; line.onpointerleave = () => { hover = null; };
const step = (way) => {
  const l = G.events.filter((e) => kinds.has(e.kind) && e.t >= G.start), now = t + 2500, e = way > 0 ? l.find((x) => x.t > now + 60) : l.findLast((x) => x.t < now - 900); if (e) jump(e);
};

/* ---------- the pages under it ---------- */
const HEAD = { captures: 'Captures', grabs: 'Grabs', hold: 'Hold', returns: 'Returns', prevent: 'Prevent', tags: 'Tags', pops: 'Pops', drops: 'Drops', support: 'Support', powerups: 'Power-ups' };
function fillPlayers() {
  const table = $('players'); table.replaceChildren(); const h = add(add(table, 'thead'), 'tr'), body = add(table, 'tbody'), rates = G.list.some((p) => G.rating.get(p.name)?.[1] > 0);
  for (const x of ['Player', ...STATS.map((k) => HEAD[k]), 'Tiles rolled', 'Top speed', ...(rates ? ['Rating'] : [])]) add(h, 'th', { textContent: x });
  for (const p of G.list) {
    const r = add(body, 'tr', { className: p.team === 2 ? 'blue' : '' }), first = add(r, 'td'); add(first, 'i'); first.append(p.name);
    for (const k of STATS) add(r, 'td', { textContent: k === 'hold' || k === 'prevent' ? clock(p.sum[k] * 1000) : num(p.sum[k]) });
    const w = rolled(G, p), q = G.rating.get(p.name); add(r, 'td', { textContent: num(w.way) }); add(r, 'td', { textContent: num(w.top, 1) });
    if (rates) add(r, 'td', { textContent: q ? `${num(q[1])} (${q[1] >= q[0] ? '+' : '−'}${num(Math.abs(q[1] - q[0]), 1)})` : '' });
  }
}
function fillMoments() {
  $('kinds').replaceChildren(); for (const k in NAMES) { const b = add($('kinds'), 'button', { textContent: NAMES[k] }); b.setAttribute('aria-pressed', kinds.has(k)); b.onclick = () => { if (!kinds.delete(k)) kinds.add(k); lineStill = null; fillMoments(); }; }
  const l = G.events.filter((e) => kinds.has(e.kind) && e.t >= G.start); $('moments').replaceChildren(); if (!l.length) add($('moments'), 'p', { className: 'small', textContent: 'Nothing of this kind happened.' });
  for (const e of l) { const b = add($('moments'), 'button', { className: `${e.kind} ${e.team === 2 ? 'blue' : ''}` }); add(b, 'time', { textContent: clock(e.t - G.start) }); add(b, 'i'); add(b, 'span', { textContent: `${G.names.get(e.id) ?? 'Somebody'} ${WORDS[e.kind]}` }); b.onclick = () => { jump(e); $('player').scrollIntoView(); }; }
}
function fillHeat() {
  const s = $('heatwho'); s.replaceChildren(new Option('Everybody', 'all'), new Option('Red team', 'team1'), new Option('Blue team', 'team2'), ...G.list.map((p) => new Option(p.name, p.id))); s.value = own ?? 'all'; drawHeat();
}
function drawHeat() {
  const v = $('heatwho').value, who = G.list.filter((p) => v === 'all' || v === `team${p.team}` || v === String(p.id)), c = $('heat'), k = Math.min(1, 1600 / (scene.w * 40));
  c.width = Math.round(scene.w * 40 * k); c.height = Math.round(scene.h * 40 * k); const g = c.getContext('2d'); g.drawImage(scene.still, 0, 0, c.width, c.height); g.fillStyle = '#0a0c0f90'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(warm(heat(G, who)), 0, 0, c.width, c.height);
}
$('heatwho').onchange = drawHeat;

/* ---------- files ---------- */
let games = [], shown = 60, open = null; const wish = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
const wished = (id) => (wish.game && wish.game === id ? { t: Number(wish.t) * 1000 || 0, follow: wish.follow, whole: !wish.follow, still: true } : {});
/* a file of the public set starts with RRP1 */
const isSet = async (file) => (await file.slice(0, 4).text()) === 'RRP1', bytesOf = async (file) => new Uint8Array(await file.arrayBuffer());
const head = async (file) => { if (!(await isSet(file))) return readHead(file); const [h] = await setHead(await bytesOf(file)); return about({ ...h.meta, uuid: `game-${h.game}` }); };
const whole = async (file) => ((await isSet(file)) ? linesOf(await bytesOf(file)) : unpack(file));
async function take(files) {
  files = [...files]; if (!files.length) return; say(files.length > 1 ? `Reading ${num(files.length)} files.` : 'Reading the file.');
  const bad = [], fresh = [];
  for (let i = 0; i < files.length; i += 8) {
    await Promise.all(files.slice(i, i + 8).map(async (file) => { try { fresh.push({ file, ...(await head(file)) }); } catch { bad.push(file); } }));
    if (files.length > 40) say(`${num(Math.min(files.length, i + 8))} of ${num(files.length)} files read.`);
  }
  /* a file without its first line can still hold a game */
  if (files.length === 1 && bad.length) { try { await show(await unpack(bad[0])); return; } catch (e) { say(/map/.test(e.message) ? e.message : `${bad[0].name} is not a replay file. A replay file ends in .ndjson.gz or .ndjson.`); return; } }
  for (const f of fresh) { const i = f.id ? games.findIndex((g) => g.id === f.id) : -1; if (i >= 0) games[i] = f; else games.push(f); }
  games.sort((a, b) => b.started - a.started); fillFind();
  const first = fresh.find((f) => f.id && f.id === wish.game) ?? fresh.sort((a, b) => b.started - a.started)[0];
  if (first) await start(first);
  if (bad.length) say(`${num(bad.length)} of ${num(files.length)} files are not replay files.`);
}
async function start(g) {
  say('Reading the game.');
  try { const text = await whole(g.file); open = g; await show(text, wished(g.id)); fillList(); } catch (e) { console.error(e); say(`This file could not be shown. ${/map|replay/.test(e.message) ? e.message : 'It may be damaged. Please download it again.'}`); }
}
function fillFind() {
  $('mine').hidden = games.length < 2; const maps = [...new Set(games.map((g) => g.map))].sort((a, b) => a.localeCompare(b)), m = $('fmap').value, count = new Map();
  $('fmap').replaceChildren(new Option('All maps', ''), ...maps.map((x) => new Option(x, x))); $('fmap').value = maps.includes(m) ? m : '';
  for (const g of games) for (const p of g.players) count.set(p.name, (count.get(p.name) ?? 0) + 1);
  const names = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])), saved = store.get('me');
  /* who is in every file is the one who downloaded them */
  const me = count.has($('me').value) ? $('me').value : count.has(saved) ? saved : names[0]?.[1] === games.length && names[1]?.[1] < games.length ? names[0][0] : '';
  $('me').replaceChildren(new Option('Choose your name', ''), ...names.slice(0, 200).map(([x]) => new Option(x, x))); if (me && ![...$('me').options].some((x) => x.value === me)) $('me').add(new Option(me, me)); $('me').value = me; if (me) store.set('me', me); fillList();
}
const outcome = (g) => { const p = g.players.find((x) => x.name === $('me').value); if (!p || g.score[0] === g.score[1]) return ''; return (g.score[0] > g.score[1]) === (p.team === 1) ? 'won' : 'lost'; };
const day = (g) => { const d = new Date(g.started); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function fillList() {
  const q = $('find').value.trim().toLowerCase(), m = $('fmap').value, a = $('day1').value, b = $('day2').value, r = $('result').value;
  const l = games.filter((g) => (!m || g.map === m) && (!a || day(g) >= a) && (!b || day(g) <= b) && (!r || outcome(g) === r) && (!q || g.map.toLowerCase().includes(q) || g.players.some((p) => p.name.toLowerCase().includes(q))));
  $('many').textContent = `${num(l.length)} of ${num(games.length)} games${$('me').value ? `, ${num(l.filter((g) => outcome(g) === 'won').length)} won` : ''}.`; $('more').hidden = l.length <= shown; $('result').disabled = !$('me').value;
  const table = $('list'); table.replaceChildren(); const h = add(add(table, 'thead'), 'tr'), body = add(table, 'tbody'); for (const x of ['Map', 'Day', 'Red', 'Blue', 'Result', 'Length', '']) add(h, 'th', { textContent: x });
  for (const g of l.slice(0, shown)) {
    const row = add(body, 'tr', { className: g === open ? 'on' : '' }), o = outcome(g); add(row, 'td', { textContent: g.map }); add(row, 'td', { textContent: g.started ? new Date(g.started).toLocaleString('en', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '' });
    add(row, 'td', { textContent: g.score[0] }); add(row, 'td', { textContent: g.score[1] }); add(row, 'td', { textContent: o === 'won' ? 'Won' : o === 'lost' ? 'Lost' : '', className: o }); add(row, 'td', { textContent: clock(g.length) });
    add(add(row, 'td'), 'button', { textContent: g === open ? 'On screen' : 'Watch', disabled: g === open }).onclick = () => { start(g); $('player').scrollIntoView(); };
  }
}
for (const id of ['find', 'fmap', 'day1', 'day2', 'result']) $(id).oninput = () => { shown = 60; fillList(); };
$('me').onchange = () => { store.set('me', $('me').value); const p = G.list.find((x) => x.name === $('me').value); if (p) follow(p.id); fillList(); };
$('more').onclick = () => { shown += 60; fillList(); };
$('open').onclick = $('open2').onclick = () => $('files').click(); $('files').onchange = () => { take($('files').files).finally(() => { $('files').value = ''; }); };
let over = 0; const files = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
addEventListener('dragenter', (e) => { if (files(e)) { over++; document.body.classList.add('over'); } }); addEventListener('dragleave', (e) => { if (files(e) && --over <= 0) { over = 0; document.body.classList.remove('over'); } });
addEventListener('dragover', (e) => { if (files(e)) e.preventDefault(); }); addEventListener('drop', (e) => { if (!files(e)) return; e.preventDefault(); over = 0; document.body.classList.remove('over'); take(e.dataTransfer.files); });

/* ---------- the public set ---------- */
const RATED = (r) => (r === null ? '' : num(r)); let finder = null, found = [], foundName = '', foundShown = 50;
/* the same numbers as on the set's own page, from the same file */
async function setLine(games) {
  const said = $('setsaid'), day = (d) => new Date(`${d}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); said.textContent = `${num(games)} ranked games with their players' names, without chat.`;
  try {
    const r = await fetch(new URL('../ranked-replays/set.json', location.href), { cache: 'no-cache' }); if (!r.ok) return; const s = await r.json();
    said.textContent = `${num(s.games)} of ${num(s.total)} replays are ready, ${s.first === s.last ? `all from ${day(s.first)}` : `from ${day(s.first)} to ${day(s.last)}`}. Last set added ${day(s.added)}. Names are in, chat is not. `;
    add(said, 'a', { href: '../ranked-replays/', textContent: 'Download everything' });
  } catch { /* the line above stays */ }
}
async function openSet() {
  try { finder = await Finder.open(new URL('../ranked-replays/find/', location.href)); } catch { finder = null; }
  if (!finder) return; const x = finder.index; $('set').hidden = $('tofind').hidden = false; $('tofind').onclick = () => { $('set').scrollIntoView(); $('sname').focus({ preventScroll: true }); }; setLine(x.games);
  $('smap').replaceChildren(new Option('All maps', ''), ...x.maps.map((m) => m[0]).sort((a, b) => a.localeCompare(b)).map((m) => new Option(m, m)));
  const months = []; for (let [y, m] = x.first.split('-').map(Number); `${y}-${String(m).padStart(2, '0')}` <= x.last.slice(0, 7); m === 12 ? (y++, m = 1) : m++) months.push(`${y}-${String(m).padStart(2, '0')}`);
  $('smonth').replaceChildren(new Option('All months', ''), ...months.map((m) => new Option(new Date(`${m}-15`).toLocaleString('en', { month: 'long', year: 'numeric' }), m)));
  $('sname').value = store.get('me') ?? '';
}
async function search(e) {
  e?.preventDefault(); const name = $('sname').value.trim(), map = $('smap').value, month = $('smonth').value, said = $('found'); $('foundbox').hidden = true;
  if (/^#?\d+$/.test(name) && !(await finder.player(name).catch(() => null))) { said.textContent = ''; watch(Number(name.replace('#', ''))); return; }
  if (!name && !map) { said.textContent = 'Type a name, or choose a map.'; return; }
  said.textContent = 'Searching.';
  try {
    if (name) { const p = await finder.player(name); if (!p) { said.textContent = `No game with a player called ${name}. A name has to be complete.`; return; } foundName = p.name; found = p.rows.filter((g) => !map || g.map === map); } else { foundName = ''; found = await finder.onMap(map); }
  } catch { said.textContent = 'The list could not be loaded. Please try again.'; return; }
  found = found.filter((g) => !month || g.day.startsWith(month)).sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : b.game - a.game)); foundShown = 50; fillFound();
}
function fillFound() {
  const won = found.filter((g) => g.team && (g.score[0] > g.score[1]) === (g.team === 1)).length;
  $('found').textContent = found.length ? `${num(found.length)} ${found.length === 1 ? 'game' : 'games'}${foundName ? ` of ${foundName}, ${num(won)} won` : ''}.` : 'No game fits all of that.'; $('foundbox').hidden = !found.length; $('allgames').hidden = found.length < 2; $('morefound').hidden = found.length <= foundShown;
  const table = $('foundlist'); table.replaceChildren(); const h = add(add(table, 'thead'), 'tr'), body = add(table, 'tbody'); for (const x of ['Map', 'Day', 'Red', 'Blue', ...(foundName ? ['Result', 'Rating'] : []), 'Number', '']) add(h, 'th', { textContent: x });
  for (const g of found.slice(0, foundShown)) {
    const r = add(body, 'tr'), o = (g.score[0] > g.score[1]) === (g.team === 1); for (const x of [g.map, new Date(`${g.day}T12:00`).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' }), g.score[0], g.score[1]]) add(r, 'td', { textContent: x });
    if (foundName) { add(r, 'td', { textContent: o ? 'Won' : 'Lost', className: o ? 'won' : 'lost' }); add(r, 'td', { textContent: RATED(g.rating) }); } add(r, 'td', { textContent: g.game });
    const c = add(r, 'td'); add(c, 'button', { textContent: 'Watch' }).onclick = () => watch(g, foundName); c.append(' '); add(c, 'button', { textContent: 'Download' }).onclick = async () => { try { save(new Blob([await finder.file(g)]), nameOf(g)); } catch { $('found').textContent = 'This game could not be loaded. Please try again.'; } };
  }
}
const nameOf = (g) => `${g.day}-${g.map.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${g.game}.rrp`;
async function watch(game, name, from = {}) {
  say('Loading the game.'); $('player').scrollIntoView();
  try { await show(await linesOf(await finder.file(typeof game === 'number' ? await finder.byNumber(game) : game)), { follow: name || undefined, whole: !name, ...from }); open = null; if (games.length) fillList(); } catch (e) { console.error(e); say('This game could not be loaded. Please check the number or try again.'); }
}
$('ask').onsubmit = search; $('smap').onchange = $('smonth').onchange = () => { if ($('sname').value.trim() || $('smap').value) search(); }; $('morefound').onclick = () => { foundShown += 100; fillFound(); };
$('allgames').onclick = async () => {
  const b = $('allgames'), list = [...found], got = []; let failed = 0; b.disabled = true;
  for (let i = 0; i < list.length; i += 6) { await Promise.all(list.slice(i, i + 6).map(async (g) => { try { got.push({ name: nameOf(g), bytes: await finder.file(g) }); } catch { failed++; } })); $('found').textContent = `${num(Math.min(i + 6, list.length))} of ${num(list.length)} games loaded.`; }
  if (got.length) save(zip(got), `${foundName || 'games'}-replays.zip`.replace(/[^\w.-]+/g, '-')); $('found').textContent = failed ? `${num(failed)} games could not be loaded. The others are saved.` : `${num(got.length)} games saved. Unpack the file and drop them here, or watch them from the list.`; b.disabled = false;
};

/* ---------- keys and mouse ---------- */
$('play').onclick = () => { if (t >= G.length) t = Math.max(0, G.start - 1500); play(!playing); $('welcome').hidden = true; };
const one = (way) => { play(false); go(t + (way * 1000) / 60); }; $('back').onclick = () => one(-1); $('on').onclick = () => one(1); $('prev').onclick = () => step(-1); $('next').onclick = () => step(1);
$('speed').onchange = () => { speed = Number($('speed').value); };
const zoomed = (n) => { zoom = Math.max(own === null ? 1 : 0.35, Math.min(6, zoom * n)); }; $('in').onclick = () => zoomed(1.25); $('out').onclick = () => zoomed(0.8);
cv.onwheel = (e) => { if (!G || e.ctrlKey) return; e.preventDefault(); zoomed(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) / 300)); };
let hold = null; cv.onpointerdown = (e) => { hold = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); };
cv.onpointermove = (e) => { if (!hold || !G) return; const v = sees(), l = look(v.W, v.H, v.S, t), k = v.r / v.S, base = [l.cx - pan[0], l.cy - pan[1]]; pan = [l.cx - (e.clientX - hold[0]) * k - base[0], l.cy - (e.clientY - hold[1]) * k - base[1]]; hold = [e.clientX, e.clientY]; };
cv.onpointerup = cv.onpointercancel = () => { hold = null; };
/* after a click with the mouse, Space plays and pauses again */
addEventListener('click', (e) => { if (e.detail) e.target.closest?.('button, input[type=checkbox]')?.blur(); });
addEventListener('keydown', (e) => {
  if (!G || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'checkbox') return;
  if (e.key === ' ' && /^(BUTTON|INPUT|A)$/.test(e.target.tagName)) return;
  const S = $('speed'), speeds = (d) => { S.selectedIndex = Math.max(0, Math.min(S.options.length - 1, S.selectedIndex + d)); S.onchange(); }, k = e.key.toLowerCase();
  const does = { ' ': () => $('play').click(), arrowleft: () => go(t - 5000), arrowright: () => go(t + 5000), ',': () => one(-1), '.': () => one(1), n: () => step(1), p: () => step(-1), arrowup: () => speeds(1), arrowdown: () => speeds(-1), 0: () => follow(null), '+': () => zoomed(1.25), '=': () => zoomed(1.25), '-': () => zoomed(0.8) }[k] ?? (/^[1-9]$/.test(k) && G.list[k - 1] ? () => follow(G.list[k - 1].id) : null);
  if (does) { e.preventDefault(); does(); }
});
$('look').replaceChildren(...packs.map((p) => new Option(p.name, p.id)).sort((a, b) => a.text.localeCompare(b.text)));
if (packs.some((p) => p.id === store.get('look'))) looks = store.get('look'); $('look').value = looks;
$('look').onchange = async () => { const id = looks = $('look').value; store.set('look', id); try { const s = await sheets(id); if (id === looks) { scene.wear(s); drawHeat(); } } catch { say('This look could not be loaded. Please try again.'); } };

/* ---------- link, picture, video ---------- */
const save = (blob, name) => { const a = add(document.body, 'a', { href: URL.createObjectURL(blob), download: name }); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
const called = (end) => `${(G.map.name || 'game').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${clock(Math.max(0, t - G.start)).replace(':', '-')}.${end}`;
$('link').onclick = async () => {
  const q = new URLSearchParams({ game: G.head.id, map: G.map.name, t: (t / 1000).toFixed(2) }); if (own !== null) q.set('follow', G.names.get(own)); const url = `${location.href.split('#')[0]}#${q}`;
  try { await navigator.clipboard.writeText(url); say('Link copied. ' + (G.head.id.startsWith('game-') || G.head.id.startsWith('example-') ? 'It opens this moment for everybody.' : 'It opens this moment for everybody who has the same file.')); } catch { say(url); } setTimeout(() => { if ($('said').textContent.startsWith('Link')) say(''); }, 5000);
};
$('picture').onclick = () => cv.toBlob((b) => save(b, called('png')), 'image/png');
let clip = [0, 0];
const put = () => { $('from').value = clock(clip[0] - G.start); $('to').value = clock(clip[1] - G.start); const s = (clip[1] - clip[0]) / 1000 / speed; $('filmsaid').textContent = s >= 1 ? `The video is ${num(s)} seconds long and takes as long to save.` : 'Choose a longer piece.'; $('record').disabled = !film && s < 1; };
$('film').onclick = () => { const b = $('filmbox'); b.hidden = !b.hidden; document.body.classList.toggle('filming', !b.hidden); if (!b.hidden) { clip = [Math.max(G.start, t - 8000), Math.min(G.length, Math.max(G.start, t - 8000) + 10000)]; put(); } };
$('fromnow').onclick = () => { clip[0] = t; clip[1] = Math.max(clip[1], t + 1000); put(); }; $('tonow').onclick = () => { clip[1] = t; clip[0] = Math.min(clip[0], Math.max(0, t - 1000)); put(); };
for (const [id, i] of [['from', 0], ['to', 1]]) $(id).onchange = () => { const m = $(id).value.trim().match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/); if (m) clip[i] = Math.min(G.length, G.start + ((Number(m[1]) || 0) * 60 + Number(m[2])) * 1000); put(); };
$('speed').addEventListener('change', () => { if (!$('filmbox').hidden && !film) put(); });
$('record').onclick = () => {
  if (film) { stopFilm(true); return; }
  const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((x) => window.MediaRecorder?.isTypeSupported(x)); if (!type) { $('filmsaid').textContent = 'This browser cannot save videos. Chrome, Edge and Firefox can.'; return; }
  const c = document.createElement('canvas'), h = Number($('size').value); c.height = h; c.width = (h * 16) / 9; const parts = [], rec = new MediaRecorder(c.captureStream(60), { mimeType: type, videoBitsPerSecond: h === 720 ? 10e6 : 18e6 });
  rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  film = { c, g: c.getContext('2d'), rec, h, keep: true, back: t, end: clip[1] }; t = clip[0]; const name = called(type.includes('mp4') ? 'mp4' : 'webm');
  rec.onstop = () => { if (film?.keep) save(new Blob(parts, { type: type.split(';')[0] }), name); $('filmsaid').textContent = film?.keep ? 'Saved.' : ''; film = null; $('record').textContent = 'Save video'; };
  filmPaint(); rec.start(1000); $('record').textContent = 'Stop and save';
};
function filmPaint() { const { c, g, h } = film, v = sees(), ui = h / 720 * 1.15, whole = Math.min(c.width / (scene.w + 1), c.height / (scene.h + 1)), S = own === null ? whole * zoom : v.S * (c.height / cv.height); scene.paint(g, c.width, c.height, t, { ...look(c.width, c.height, S, t), ui }); }
function filmStep(dt) { if (film.rec.state !== 'recording') return; t += dt * speed; if (t >= film.end) { t = film.end; filmPaint(); stopFilm(true); } else { filmPaint(); $('filmsaid').textContent = `Saving, ${num((film.end - t) / 1000 / speed)} seconds to go. Keep this page in front.`; } }
function stopFilm(keep) { film.keep = keep; if (film.rec.state !== 'inactive') film.rec.stop(); play(false); }

/* ---------- the start ---------- */
const example = async (more) => { const r = await fetch('examples/two-doors.ndjson.gz'); if (!r.ok) throw new Error('example'); await show(await unpack(await r.blob()), more); };
$('example').onclick = () => { $('welcome').hidden = true; t = Math.max(0, G.start - 1500); play(true); };
await openSet();
const inSet = finder && /^game-(\d+)$/.exec(wish.game ?? '');
if (wish.game && !inSet && !wish.game.startsWith('example-')) { $('hello').textContent = `A moment on ${wish.map || 'one map'}`; $('hello2').textContent = 'Somebody sent you a link into a game. Drop the replay file of that game here to see it. Your file stays on this computer.'; }
try {
  if (inSet) await watch(Number(inSet[1]), wish.follow, wished(wish.game)); else if (wish.game?.startsWith('example-')) await example(wished(wish.game)); else await example({ welcome: true, whole: !small(), follow: 'Marble', t: 14000 });
} catch (e) { console.error(e); say('The example could not be loaded. Your own files still work.'); }
if (finder && location.hash === '#find') $('tofind').click();
requestAnimationFrame(frame);
