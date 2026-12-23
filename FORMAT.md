# The replay file

Written down from looking at files of April to December 2026, two flags and neutral flag. It is not an official description.

A file ends in `.ndjson.gz`: text, packed with gzip. Each line is one JSON list, `[milliseconds, kind, data]`, in order of time. The recording starts about 20 seconds before the game, so the game starts at about 20000. Find the exact place with the `time` line whose `state` is 1.

## Lengths and speeds

| In the file | Means |
|---|---|
| `rx`, `ry` of a ball | hundreds of pixels to the upper left corner of the ball. A tile is 40 pixels, so the middle of the ball in tiles is `rx * 2.5 + 0.5` |
| `lx`, `ly` | speed in hundreds of pixels a second. Times 2.5: tiles a second |
| `ra`, `a` | angle in radians, and how fast it turns |
| `x`, `y` of a splat, bomb or spawn | pixels, again to the upper left corner: `x / 40 + 0.5` tiles |
| `x`, `y` of a map tile | tiles |

## Kinds of lines

| Kind | Data |
|---|---|
| `recorder-metadata` | the first line: `uuid`, `started` (when the game started, not the recording), `duration`, `mapName`, `mapType` (`ctf` or `nf`), `teams`, `winner`, `players` |
| `map` | `info` with name and author, and `tiles[x][y]`, first the column and then the row |
| `mapupdate` | one `{x, y, v}` or a list of them: this tile is now `v` |
| `p` | a list of players with only what changed: see below |
| `time` | `time` in milliseconds and `state`: 3 before the start, 1 counts down, 5 overtime, counts up |
| `score` | `r` and `b` |
| `splat`, `bomb`, `spawn` | a pop's mark (`t`: team), a blast (`type` 2: a bomb of the map, 1: a rolling bomb), a ball that will appear |
| `chat` | `from` (a player's number or null for the game), `to`, `message` |
| `end`, `playerLeft` | the winner, the number of a player who left |
| `postGameStats` | the ratings before and after |
| `replayPlayerMessage` | sounds for each player |

## Players

The first `p` line of a player has everything, later ones only changes. `team` 1 is red, 2 is blue. `dead` is true until the ball appears. `flag` is 1 red, 2 blue, 3 neutral. While a ball rolls, its place comes about every 250 milliseconds. `directSet` true: it was put there, by a portal or a respawn.

`up`, `down`, `left`, `right` count the changes of a key: above 0 it is down, below 0 it was let go. `ac` and `ms` are acceleration for each tick and top speed for the keys, usually 0.025 and 2.5; there are 60 ticks a second and each takes away 0.5 / 60 of the speed.

`jukeJuice`, `grip`, `speed`, `bomb` and `tagpro` are the power-ups. The numbers for the table at the end start with `s-`, for example `s-captures`, `s-grabs`, `s-pops`, `s-returns`, `s-tags`, and `s-hold` in seconds. When one goes up, that is the moment.

## Tiles

| Number | Tile |
|---|---|
| 0, 1, 2 | nothing, wall, floor |
| 1.1, 1.2, 1.3, 1.4 | half walls, filled at the lower left, upper left, upper right, lower right |
| 3, 4, 16 | red, blue, neutral flag. `3.1`: it is away |
| 5, 14, 15 | boost for all, red, blue |
| 6 | an empty power-up place. `6.1` to `6.4`: which one lies there. `6.12` to `6.42`: which one comes next |
| 7, 8, 10, 22 | spike, button, bomb, gravity well |
| 9, 9.1, 9.2, 9.3 | gate: open, closed, red, blue |
| 11, 12, 23 | red, blue, yellow team tile |
| 13, 24, 25 | portal for all, red, blue |
| 17, 18 | red and blue end zone |

A piece that was used gets `.1`, for example `5.1`. Shortly before it is back it counts from `5.101` to `5.112`. These come as text, because 5.110 and 5.11 would be the same number.
