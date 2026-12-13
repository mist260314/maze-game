[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/mist260314/maze-game/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/mist260314/maze-game/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

# LANTERNFALL

A lantern-lit living maze. Your light is your sight — and your scent.

Carry a dying lantern through three depths of a maze whose walls move.
Find **3 brass keys** in each depth, then reach the green **EXIT** before
your oil — or your luck — runs out.

## The three hooks

- **Light is a resource and a risk.** Oil burns down and the lantern radius
  shrinks; oil flasks refill it. A tall flame sees farther, but the wardens
  sense it from farther away. You choose, moment to moment, between seeing
  clearly and being seen.
- **The walls are alive.** Nine seconds in (then every 25 seconds) a wall
  segment cracks with red light, sheds dust for 2 seconds, then slides
  into a neighbouring corridor — sealing
  one route and opening another. A breadth-first search proves the exit
  and every remaining key stay reachable before any wall is allowed to move.
- **Real shadows, readable danger.** The lantern light is a DDA-raycast
  visibility polygon: walls throw true shadows, wardens sweep a
  directional alert cone (? while searching, ! in chase), sprinting and
  key pickups ripple sound across the floor, and a golden firefly at the
  lantern's rim drifts toward the nearest key.
- **Wardens hunt your last seen tile.** They pathfind (BFS, never through
  walls) to where your flame was last sensed, search when they lose you,
  and patrol otherwise. **Space** douses the lantern: near-total darkness,
  but the trail goes cold (3-second cooldown to toggle). Caught, or letting
  the flame die, costs one of your 3 lanterns; keys are kept.

## The run

Three depths — 15×15, 19×19, 23×23 — with 1, 2, then 3 wardens and tighter
oil. The HUD always shows depth, elapsed time, score, keys, lanterns and
oil; the minimap fills in as you explore (the exit is always marked, keys
and nearby wardens appear once seen). Score comes from keys, flasks, depth
clears, leftover oil and speed. An attract mode plays itself behind the
title screen. All sound is synthesised WebAudio — footsteps, key chimes,
wall rumble, and a heartbeat that quickens as a warden closes in. No
external assets, no network requests.

## Controls

| Input | Action |
|---|---|
| WASD / Arrow keys / hold mouse | Move |
| Shift | Sprint (double oil burn) |
| Space | Douse / relight the lantern |
| Enter / click | Start, confirm, play again |
| P | Pause |
| M | Mute |
| R | Restart run |

## Run it

Static files, no build step:

```sh
node serve.ts        # then open http://localhost:8080
```

Or open `game/index.html` in desktop Chrome. Add `?seed=N` for a different
maze, or `?shot=start|play|dark|win&seed=1` for the screenshot poses listed
in `shots.json`.

Hand in with `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`, which
copies `game/` and `screenshots/` to the output directory and writes
`dossier.json` via the vendored make.fun library.

## Layout

- `game/src/maze.js` — generation, BFS, living-wall legality
- `game/src/world.js` — simulation: movement, wardens, oil, depths (DOM-free, headless-tested)
- `game/src/render.js` — lantern light, explored memory, minimap, HUD
- `game/src/audio.js` — synthesised sound and heartbeat
- `game/src/input.js` — keyboard and mouse
- `game/src/shots.js` — deterministic screenshot poses
- `game/src/config.js` / `rng.js` — tuning and seeded randomness

MIT licensed; see `LICENSE`.
