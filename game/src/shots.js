// Screenshot poses (?shot=start|play|dark|win&seed=1): deterministic,
// frozen renders of real gameplay states for shots.json — the title over
// the attract maze, a warden chase mid-run, doused-lamp hiding, and the
// escape tally. Each pose drives the real world simulation to that state.

import { createGame, startRun, update, say, loadDepth } from './world.js';
import { bfsPath, bfsDistances } from './maze.js';
import { spawnParticles } from './render.js';

function exploreAround(game, radius) {
  const { size } = game;
  const px = Math.floor(game.player.x), py = Math.floor(game.player.y);
  for (let y = py - radius; y <= py + radius; y++) {
    for (let x = px - radius; x <= px + radius; x++) {
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      if ((x - px) ** 2 + (y - py) ** 2 <= radius * radius) game.explored[y * size + x] = 1;
    }
  }
}

// Walk the real simulation along the BFS route toward a tile.
function walkTo(game, tx, ty, seconds) {
  const step = 1 / 30;
  for (let t = 0; t < seconds; t += step) {
    const px = Math.floor(game.player.x), py = Math.floor(game.player.y);
    const path = bfsPath(game.grid, game.size, px, py, tx, ty);
    if (!path || path.length < 2) break;
    const [nx, ny] = path[1];
    const dx = nx + 0.5 - game.player.x, dy = ny + 0.5 - game.player.y;
    const len = Math.hypot(dx, dy) || 1;
    update(game, step, { x: dx / len, y: dy / len, sprint: false });
    if (game.state !== 'play') break;
  }
}

export function makeShot(name, seed) {
  const game = createGame(seed);
  if (name === 'start') {
    // Attract mode mid-wander behind the title.
    for (let i = 0; i < 60 * 7; i++) update(game, 1 / 60);
    game.player.oil = 88;
    exploreAround(game, 7);
    return game;
  }
  startRun(game);
  if (name === 'play') {
    // Deep into depth 1: two keys held, warden in chase, wall about to shift.
    const key = game.keys[0];
    walkTo(game, key.tx, key.ty, 40);
    game.keys[1].taken = true; game.keysTotal = 2; game.score += 500;
    game.score += 50; game.time = 74; game.depthTime = 74;
    game.player.oil = 76;
    game.wallTimer = 6;
    exploreAround(game, 6);
    // Stage the chase: nearest warden three tiles behind, alert raised.
    const dist = bfsDistances(game.grid, game.size,
      Math.floor(game.player.x), Math.floor(game.player.y));
    let spot = null;
    const py0 = Math.floor(game.player.y);
    for (let y = py0; y < game.size && !spot; y++) {
      for (let x = 0; x < game.size; x++) {
        if (dist[y * game.size + x] === 3) { spot = [x, y]; break; }
      }
    }
    if (!spot) {
      for (let y = 0; y < game.size && !spot; y++) {
        for (let x = 0; x < game.size; x++) {
          if (dist[y * game.size + x] === 3) { spot = [x, y]; break; }
        }
      }
    }
    if (spot) {
      const w = game.wardens[0];
      w.x = spot[0] + 0.5; w.y = spot[1] + 0.5;
      w.state = 'chase'; w.alert = 1;
      w.heading = Math.atan2(game.player.y - w.y, game.player.x - w.x);
      w.lastSeen = [Math.floor(game.player.x), Math.floor(game.player.y)];
    }
    // Living wall about to slide: red cracks in frame.
    game.wallTimer = 1.9; game.wallPeriod = 25;
    update(game, 1 / 30, { x: 0, y: 0, sprint: false });
    if (game.wardens[0]) {
      const w = game.wardens[0];
      w.state = 'chase'; w.alert = 1;
      w.heading = Math.atan2(game.player.y - w.y, game.player.x - w.x);
    }
    spawnParticles([
      { type: 'key', x: game.player.x, y: game.player.y, age: 0.32 },
      { type: 'ripple', x: game.player.x - 0.8, y: game.player.y + 0.4, age: 0.28 },
    ], game);
    game.moveTime = 2;
    say(game, 'Brass key! 1 to go — and something is coming.');
    return game;
  }
  if (name === 'dark') {
    const key = game.keys[0];
    walkTo(game, key.tx, key.ty, 40);
    game.keysTotal = 1; game.score = 300; game.time = 96; game.depthTime = 96;
    game.player.oil = 54;
    game.player.lit = false;
    game.player.douseCd = 1.7; game.moveTime = 9;
    exploreAround(game, 6);
    const dist = bfsDistances(game.grid, game.size,
      Math.floor(game.player.x), Math.floor(game.player.y));
    let spot = null;
    for (let y = Math.floor(game.player.y); y < game.size && !spot; y++) {
      for (let x = 0; x < game.size; x++) {
        if (dist[y * game.size + x] === 2) { spot = [x, y]; break; }
      }
    }
    if (!spot) {
      for (let y = 0; y < game.size && !spot; y++) {
        for (let x = 0; x < game.size; x++) {
          if (dist[y * game.size + x] === 2) { spot = [x, y]; break; }
        }
      }
    }
    if (spot) {
      const w = game.wardens[0];
      w.x = spot[0] + 0.5; w.y = spot[1] + 0.5;
      w.state = 'search'; w.alert = 0.6;
      w.heading = Math.atan2(game.player.y - w.y, game.player.x - w.x) + 0.7;
    }
    say(game, 'Dark. Hold still, breathe slow.');
    return game;
  }
  // win: the escape tally over the final depth.
  startRun(game);
  loadDepth(game, 2, seed);
  game.state = 'win';
  game.score = 5340; game.time = 412; game.keysTotal = 9;
  game.caught = 1; game.lives = 2;
  game.player.oil = 63;
  game.player.x = game.exit.x - 1; game.player.y = game.exit.y;
  for (const k of game.keys) k.taken = true;
  exploreAround(game, 10);
  return game;
}
