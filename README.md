# Replay viewer

**[Open it in your browser](https://opentaggames.github.io/replay-viewer/)** and drop the replay files of your own games on it.

![Balls roll on a map, with the line of time below](media/viewer.png)

It shows a game of the classic flag game from the replay file that you downloaded from the game's own site. Your file stays on your computer: the page has no server and sends nothing.

- Every ball with its spin, name and keys, flags, pops, boosts, gates, bombs, portals, power-ups, score, clock and chat
- Follow one player or see the whole map, from a tenth of the speed to eight times, and frame by frame
- A line of time with captures, grabs, pops and returns to jump to
- Numbers for each player, and a heat map of where the balls rolled
- Forty looks from [flag texture packs](https://github.com/OpenTagGames/flag-texture-packs)
- Saves a piece as a video, one moment as a picture, or a link that opens the same moment for anybody with the same file
- Many files at once: a list of your games to search by map, player, day and result

## How it gets smooth movement

A replay file holds the place of a ball about four times a second, and every key at the moment it was pressed. Straight lines between the places look wrong in curves. The viewer rolls the ball on from the older place with the game's own acceleration and drag, and back from the newer one. Where the two ways meet, the ball hit something. We tried it on 17 games by hiding every second place: half of the hidden places were met within 0.013 tiles, and nine of ten within about 0.05. With straight lines it is 0.10 and 0.17. The code is in [roll.js](docs/lib/roll.js).

## Use the code

Plain JavaScript modules, nothing to install and nothing to build. Serve the folder `docs` with any small web server, for example `python3 -m http.server -d docs`.

| File | What it does |
|---|---|
| `docs/lib/read.js` | reads a file into a map, players, moments, score, clock and chat |
| `docs/lib/roll.js` | says where a ball is at any time, and counts for the heat map |
| `docs/lib/draw.js` | draws one moment on a canvas with a texture pack |
| `docs/lib/find.js`, `docs/lib/replay.js` | find and open games of the public set of ranked replays |
| `docs/page.js` | the page |
| `tools/make-find.mjs` | makes the small index files for "Find a game" |
| `tools/make-example.mjs` | makes the example games: bots with invented names on our own six maps |

[FORMAT.md](FORMAT.md) describes the replay file. `node test/test.mjs` checks reading and rolling on the example games.

Code: [MIT](LICENSE). The pictures in `docs/packs`: CC BY 4.0. An unofficial fan project, not made by the makers of the game.
