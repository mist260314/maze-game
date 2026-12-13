// LANTERNFALL world simulation: continuous movement with tile collision,
// wardens that BFS-pathfind to your last seen tile, oil that is both sight
// and risk, a living wall every 25 seconds, and three depths to escape.
// Pure logic — no DOM — so the headless tests drive this file directly.

import {
  DEPTHS, KEYS_PER_DEPTH, PLAYER_SPEED, SPRINT_MULT, DARK_SPEED_MULT,
  PLAYER_RADIUS, WARDEN_RADIUS, WALL_SHIFT_EVERY, FIRST_WALL_SHIFT, WALL_WARN, DOUSE_COOLDOWN,
  START_LIVES, FLASK_OIL, RESPAWN_OIL, lanternRadius, detectionRadius, SCORE,
} from './config.js';
import {
  generateMaze, isWall, bfsDistances, bfsPath, chooseWallShift,
  applyWallShift, floorTiles, deadEnds,
} from './maze.js';
import { makeRng } from './rng.js';

export function createGame(seed = 1) {
  const game = {
    seed, state: 'title', // title | play | clear | over | win | paused handled by flag
    paused: false, depth: 0, score: 0, lives: START_LIVES,
    time: 0, depthTime: 0, caught: 0, keysTotal: 0,
    message: '', messageT: 0, shake: 0, flash: 0, events: [],
    clearT: 0, lastClear: null, attract: true,
  };
  loadDepth(game, 0, seed);
  return game;
}

export function startRun(game) {
  game.score = 0; game.lives = START_LIVES; game.time = 0;
  game.caught = 0; game.keysTotal = 0; game.attract = false;
  game.state = 'play'; game.paused = false;
  loadDepth(game, 0, game.seed);
  say(game, 'Find 3 brass keys. Mind the flame.');
}

export function loadDepth(game, depth, seed) {
  const cfg = DEPTHS[depth];
  const size = cfg.size;
  const grid = generateMaze(size, seed * 7919 + depth * 104729 + 17);
  const rng = makeRng(seed * 31 + depth * 977 + 5);
  const dist = bfsDistances(grid, size, 1, 1);
  const floors = floorTiles(grid, size);
  const far = floors.filter(([x, y]) => dist[y * size + x] >= size * 0.9)
    .sort((a, b) => dist[b[1] * size + b[0]] - dist[a[1] * size + a[0]]);
  const exit = far[0] || [size - 2, size - 2];

  // Keys in far dead ends, spread apart; flasks scattered mid-maze.
  const ends = deadEnds(grid, size)
    .filter(([x, y]) => dist[y * size + x] >= size * 0.55 && !(x === exit[0] && y === exit[1]))
    .sort((a, b) => dist[b[1] * size + b[0]] - dist[a[1] * size + a[0]]);
  const keys = [];
  // First key within sight of the entrance (BFS 4-8 tiles): the opening
  // seconds must show a goal, not just fog. Prefer a near dead end.
  const nearEnds = deadEnds(grid, size)
    .filter(([x, y]) => { const d = dist[y * size + x]; return d >= 4 && d <= 8; })
    .sort((a, b) => dist[a[1] * size + a[0]] - dist[b[1] * size + b[0]]);
  const nearFloors = floors
    .filter(([x, y]) => { const d = dist[y * size + x]; return d >= 5 && d <= 8 && !(x === exit[0] && y === exit[1]); })
    .sort((a, b) => dist[a[1] * size + a[0]] - dist[b[1] * size + b[0]]);
  const firstKey = nearEnds[0] || nearFloors[0];
  if (firstKey) keys.push({ x: firstKey[0] + 0.5, y: firstKey[1] + 0.5, tx: firstKey[0], ty: firstKey[1], taken: false });
  for (const [x, y] of ends) {
    if (keys.length >= KEYS_PER_DEPTH) break;
    if (keys.every((k) => Math.abs(k.tx - x) + Math.abs(k.ty - y) >= size * 0.45)) {
      keys.push({ x: x + 0.5, y: y + 0.5, tx: x, ty: y, taken: false });
    }
  }
  for (const [x, y] of far) {
    if (keys.length >= KEYS_PER_DEPTH) break;
    if (!(x === exit[0] && y === exit[1]) && keys.every((k) => k.tx !== x || k.ty !== y)) {
      keys.push({ x: x + 0.5, y: y + 0.5, tx: x, ty: y, taken: false });
    }
  }
  const takenTiles = new Set(keys.map((k) => k.ty * size + k.tx));
  takenTiles.add(exit[1] * size + exit[0]); takenTiles.add(size + 1);
  const flaskPool = floors.filter(([x, y]) => {
    const d = dist[y * size + x];
    return d >= 4 && !takenTiles.has(y * size + x);
  });
  const flasks = [];
  for (let i = 0; i < cfg.flasks && flaskPool.length; i++) {
    const pick = flaskPool.splice(Math.floor(rng() * flaskPool.length), 1)[0];
    flasks.push({ x: pick[0] + 0.5, y: pick[1] + 0.5, tx: pick[0], ty: pick[1], taken: false });
  }

  // First warden patrols just beyond the lantern's edge (BFS 7-10 from
  // the entrance): visible menace in the opening seconds, too far to
  // sense a fresh flame. The rest start far and spread out.
  const wardens = [];
  const edge = floors
    .filter(([x, y]) => { const d = dist[y * size + x]; return d >= 7 && d <= 10 && !(x === exit[0] && y === exit[1]) && !takenTiles.has(y * size + x); })
    .sort((a, b) => dist[a[1] * size + a[0]] - dist[b[1] * size + b[0]]);
  if (edge.length && cfg.wardens > 0) { const pick = edge[Math.floor(rng() * edge.length)]; wardens.push(makeWarden(pick[0], pick[1])); }
  for (const [x, y] of far) {
    if (wardens.length >= cfg.wardens) break;
    if ((x === exit[0] && y === exit[1])) continue;
    if (wardens.every((w) => Math.abs(w.tx - x) + Math.abs(w.ty - y) >= size * 0.5)) {
      wardens.push(makeWarden(x, y));
    }
  }
  while (wardens.length < cfg.wardens && far.length) {
    const [x, y] = far[Math.floor(rng() * far.length)];
    wardens.push(makeWarden(x, y));
  }

  Object.assign(game, {
    depth, cfg, size, grid, rng, exit: { x: exit[0] + 0.5, y: exit[1] + 0.5, tx: exit[0], ty: exit[1] },
    keys, flasks, wardens, depthTime: 0,
    player: {
      x: 1.5, y: 1.5, vx: 0, vy: 0, facing: 1, walkPhase: 0, moving: false,
      oil: 100, lit: true, douseCd: 0, invuln: 0, stepAcc: 0,
    },
    explored: new Uint8Array(size * size),
    wallTimer: FIRST_WALL_SHIFT, wallPeriod: FIRST_WALL_SHIFT, wallWarn: null, wallAnim: null,
    moveTime: 0, douseFlash: 0, rippleAcc: 0,
    aiPath: null, aiRepath: 0,
  });
  markExplored(game);
}

function makeWarden(tx, ty) {
  return {
    x: tx + 0.5, y: ty + 0.5, tx, ty, path: null, pathI: 0,
    state: 'patrol', lastSeen: null, loseT: 0, repath: 0, walkPhase: 0, stun: 0,
    facing: -1, alert: 0, heading: Math.PI,
  };
}

export function say(game, text) { game.message = text; game.messageT = 3.2; }
function emit(game, type, data = {}) { game.events.push({ type, ...data }); }

export function tileOf(p) { return [Math.floor(p.x), Math.floor(p.y)]; }

function markExplored(game) {
  const { size, player } = game;
  const r = Math.ceil(lanternRadius(player.oil, player.lit)) + 1;
  const [px, py] = tileOf(player);
  for (let y = py - r; y <= py + r; y++) {
    for (let x = px - r; x <= px + r; x++) {
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      if ((x - px) ** 2 + (y - py) ** 2 <= r * r) game.explored[y * size + x] = 1;
    }
  }
}

// Circle-vs-tile collision, resolved per axis so sliding along walls feels right.
function moveActor(game, actor, dx, dy, radius) {
  const { grid, size } = game;
  const hits = (x, y) => {
    const x0 = Math.floor(x - radius), x1 = Math.floor(x + radius);
    const y0 = Math.floor(y - radius), y1 = Math.floor(y + radius);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (!isWall(grid, size, tx, ty)) continue;
        const cx = Math.max(tx, Math.min(x, tx + 1));
        const cy = Math.max(ty, Math.min(y, ty + 1));
        if ((x - cx) ** 2 + (y - cy) ** 2 < radius * radius) return true;
      }
    }
    return false;
  };
  if (!hits(actor.x + dx, actor.y)) actor.x += dx;
  if (!hits(actor.x, actor.y + dy)) actor.y += dy;
}

export function toggleLantern(game) {
  const p = game.player;
  if (p.douseCd > 0 || game.state !== 'play') return false;
  p.lit = !p.lit;
  p.douseCd = DOUSE_COOLDOWN;
  if (!p.lit) {
    for (const w of game.wardens) if (w.state === 'chase') { w.state = 'search'; w.loseT = 0; }
    game.douseFlash = 1;
    say(game, 'Dark. Hold still, breathe slow.');
    emit(game, 'douse');
  } else {
    say(game, 'The flame catches again.');
    emit(game, 'relight');
  }
  return true;
}

function loseLife(game, reason) {
  game.lives--;
  game.flash = 1; game.shake = 0.6;
  emit(game, reason === 'caught' ? 'caught' : 'flameout');
  if (game.lives <= 0) {
    game.state = 'over';
    say(game, reason === 'caught' ? 'The wardens keep the maze.' : 'The last flame dies.');
    return;
  }
  const p = game.player;
  p.x = 1.5; p.y = 1.5; p.oil = Math.max(p.oil, RESPAWN_OIL);
  p.lit = true; p.invuln = 2.5;
  for (const w of game.wardens) { w.state = 'patrol'; w.lastSeen = null; w.path = null; }
  say(game, reason === 'caught'
    ? `Caught! ${game.lives} lantern${game.lives > 1 ? 's' : ''} left — keys kept.`
    : `The flame died. ${game.lives} lantern${game.lives > 1 ? 's' : ''} left.`);
}

function clearDepth(game) {
  const oilBonus = Math.round(game.player.oil) * SCORE.oilBonus;
  const par = DEPTHS[game.depth].size * 6;
  const timeBonus = Math.max(0, Math.round(par - game.depthTime)) * SCORE.secondBonus;
  const gained = SCORE.depth + oilBonus + timeBonus;
  game.score += gained;
  game.lastClear = { depth: game.depth, gained, oilBonus, timeBonus, time: game.depthTime };
  emit(game, 'depthclear', { depth: game.depth });
  if (game.depth >= DEPTHS.length - 1) {
    game.state = 'win';
    emit(game, 'win');
  } else {
    game.state = 'clear';
    game.clearT = 3.4;
  }
}

function updateLivingWall(game, dt) {
  if (game.wallAnim) {
    game.wallAnim.t += dt;
    if (game.wallAnim.t >= 0.9) game.wallAnim = null;
    return;
  }
  game.wallTimer -= dt;
  if (!game.wallWarn && game.wallTimer <= WALL_WARN) {
    const mustReach = [[game.exit.tx, game.exit.ty],
      ...game.keys.filter((k) => !k.taken).map((k) => [k.tx, k.ty])];
    const protect = [tileOf(game.player), [game.exit.tx, game.exit.ty],
      ...game.keys.filter((k) => !k.taken).map((k) => [k.tx, k.ty]),
      ...game.flasks.filter((f) => !f.taken).map((f) => [f.tx, f.ty]),
      ...game.wardens.map((w) => tileOf(w))];
    const move = chooseWallShift(game.grid, game.size, game.rng, tileOf(game.player), mustReach, protect);
    if (move) {
      game.wallWarn = move;
      say(game, 'The walls are shifting…');
      emit(game, 'wallwarn', move);
    }
  }
  if (game.wallTimer <= 0) {
    game.wallTimer = WALL_SHIFT_EVERY; game.wallPeriod = WALL_SHIFT_EVERY;
    if (game.wallWarn) {
      // Re-validate at slide time: actors may have moved into the way.
      const move = game.wallWarn;
      const occupied = [tileOf(game.player), ...game.wardens.map((w) => tileOf(w))]
        .some(([x, y]) => x === move.fx && y === move.fy);
      if (!occupied) {
        applyWallShift(game.grid, game.size, move);
        game.explored[move.wy * game.size + move.wx] = 1;
        game.explored[move.fy * game.size + move.fx] = 1;
        game.wallAnim = { ...move, t: 0 };
        game.shake = Math.max(game.shake, 0.5);
        for (const w of game.wardens) w.path = null;
        game.aiPath = null;
        emit(game, 'wallshift', move);
      }
      game.wallWarn = null;
    }
  }
}

function wardenThink(game, w, dt) {
  const p = game.player;
  const [ptx, pty] = tileOf(p);
  const [wtx, wty] = tileOf(w);
  const distField = bfsDistances(game.grid, game.size, wtx, wty);
  const pathDist = distField[pty * game.size + ptx];
  const sees = p.invuln <= 0 && pathDist >= 0 &&
    pathDist <= detectionRadius(p.oil, p.lit) + 0.5;
  if (sees) {
    if (w.state !== 'chase') { emit(game, 'spotted'); w.stun = 0.55; } // alert wind-up: a beat to run
    w.state = 'chase'; w.lastSeen = [ptx, pty]; w.loseT = 0; w.alert = 1;
  } else if (w.state === 'chase') {
    w.state = 'search'; w.loseT = 0;
  }
  w.alert = Math.max(0, w.alert - dt * 0.4);

  w.repath -= dt;
  const target = w.state === 'chase' ? [ptx, pty]
    : w.state === 'search' ? w.lastSeen : w.patrolTarget;
  if (w.state === 'search') {
    w.loseT += dt;
    if (!target || (wtx === target[0] && wty === target[1]) || w.loseT > 6) {
      w.state = 'patrol'; w.lastSeen = null; w.patrolTarget = null; w.path = null;
    }
  }
  if (w.state === 'patrol' && (!w.patrolTarget ||
      (wtx === w.patrolTarget[0] && wty === w.patrolTarget[1]))) {
    const floors = floorTiles(game.grid, game.size);
    w.patrolTarget = floors[Math.floor(game.rng() * floors.length)];
    w.path = null;
  }
  const goal = w.state === 'chase' ? [ptx, pty]
    : w.state === 'search' ? w.lastSeen : w.patrolTarget;
  if (goal && (w.repath <= 0 || !w.path)) {
    w.path = bfsPath(game.grid, game.size, wtx, wty, goal[0], goal[1]);
    w.pathI = 1;
    w.repath = w.state === 'chase' ? 0.35 : 1.2;
  }
  // Follow the path tile centres; chase aims straight at the player when close.
  let tx = null, ty = null;
  if (w.state === 'chase' && pathDist >= 0 && pathDist <= 2) { tx = p.x; ty = p.y; }
  else if (w.path && w.pathI < w.path.length) {
    tx = w.path[w.pathI][0] + 0.5; ty = w.path[w.pathI][1] + 0.5;
    if (Math.hypot(w.x - tx, w.y - ty) < 0.12) w.pathI++;
  }
  w.stun = Math.max(0, (w.stun || 0) - dt);
  if (tx !== null && w.stun <= 0) {
    const dx = tx - w.x, dy = ty - w.y;
    const len = Math.hypot(dx, dy) || 1;
    const speed = game.cfg.wardenSpeed * (w.state === 'chase' ? 1 : 0.62);
    moveActor(game, w, (dx / len) * speed * dt, (dy / len) * speed * dt, WARDEN_RADIUS);
    w.facing = dx < -0.01 ? -1 : dx > 0.01 ? 1 : w.facing;
    // Smooth heading drives the alert cone; turn rate keeps it readable.
    let dh = Math.atan2(dy, dx) - w.heading;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    w.heading += dh * Math.min(1, dt * 5);
    w.walkPhase += dt * speed * 3.4;
  }
  w.tx = Math.floor(w.x); w.ty = Math.floor(w.y);
}

// Attract mode: the lantern-bearer plays itself behind the title screen.
function attractInput(game, dt) {
  const p = game.player;
  game.aiRepath -= dt;
  const goalKey = game.keys.find((k) => !k.taken);
  const goal = goalKey ? [goalKey.tx, goalKey.ty] : [game.exit.tx, game.exit.ty];
  if (game.aiRepath <= 0 || !game.aiPath) {
    const [px, py] = tileOf(p);
    game.aiPath = bfsPath(game.grid, game.size, px, py, goal[0], goal[1]);
    game.aiI = 1; game.aiRepath = 0.8;
  }
  if (!game.aiPath || game.aiI >= game.aiPath.length) return { x: 0, y: 0, sprint: false };
  const tx = game.aiPath[game.aiI][0] + 0.5, ty = game.aiPath[game.aiI][1] + 0.5;
  if (Math.hypot(p.x - tx, p.y - ty) < 0.15) game.aiI++;
  const dx = tx - p.x, dy = ty - p.y, len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len, sprint: false };
}

export function update(game, dt, input = { x: 0, y: 0, sprint: false }) {
  game.events.length = 0;
  if (game.paused) return;
  game.messageT = Math.max(0, game.messageT - dt);
  game.shake = Math.max(0, game.shake - dt * 1.6);
  game.flash = Math.max(0, game.flash - dt * 2.2);
  game.douseFlash = Math.max(0, (game.douseFlash || 0) - dt * 6);

  if (game.state === 'clear') {
    game.clearT -= dt;
    if (game.clearT <= 0) {
      loadDepth(game, game.depth + 1, game.seed);
      game.state = game.attract ? 'title' : 'play';
      say(game, `Depth ${game.depth + 1} — ${game.cfg.name}`);
    }
    return;
  }
  if (game.state === 'over' || game.state === 'win') return;

  const playing = game.state === 'play';
  const move = playing ? input : attractInput(game, dt);
  const p = game.player;
  p.douseCd = Math.max(0, p.douseCd - dt);
  p.invuln = Math.max(0, p.invuln - dt);

  const len = Math.hypot(move.x, move.y);
  p.moving = len > 0.05;
  if (p.moving) {
    const speed = PLAYER_SPEED * (move.sprint && p.lit ? SPRINT_MULT : 1) *
      (p.lit ? 1 : DARK_SPEED_MULT);
    const dx = (move.x / (len || 1)) * Math.min(1, len) * speed * dt;
    const dy = (move.y / (len || 1)) * Math.min(1, len) * speed * dt;
    moveActor(game, p, dx, dy, PLAYER_RADIUS);
    if (Math.abs(move.x) > 0.05) p.facing = move.x < 0 ? -1 : 1;
    p.walkPhase += dt * speed * 3.6;
    if (playing) game.moveTime += dt;
    if (move.sprint && p.lit) {
      game.rippleAcc += dt;
      if (game.rippleAcc > 0.34) { game.rippleAcc = 0; emit(game, 'ripple', { x: p.x, y: p.y }); }
    }
    p.stepAcc += speed * dt;
    if (p.stepAcc > 0.85) { p.stepAcc = 0; emit(game, 'step'); }
  }

  if (playing) {
    game.time += dt; game.depthTime += dt;
    const drain = (100 / game.cfg.oilSeconds) * (move.sprint && p.moving ? 2 : 1) *
      (p.lit ? 1 : 0.25);
    p.oil -= drain * dt;
    if (p.oil <= 0) { p.oil = 0; loseLife(game, 'flameout'); if (game.state !== 'play') return; }
  } else {
    p.oil = Math.max(55, p.oil - dt * 0.4); // attract flame never quite dies
  }
  markExplored(game);

  // Pickups and the door.
  for (const k of game.keys) {
    if (!k.taken && Math.hypot(p.x - k.x, p.y - k.y) < 0.55) {
      k.taken = true; game.aiPath = null;
      if (playing) {
        game.keysTotal++; game.score += SCORE.key;
        const left = game.keys.filter((o) => !o.taken).length;
        say(game, left ? `Brass key! ${left} to go.` : 'All keys — the green door is open!');
      }
      emit(game, 'key', k);
    }
  }
  for (const f of game.flasks) {
    if (!f.taken && Math.hypot(p.x - f.x, p.y - f.y) < 0.55) {
      f.taken = true;
      p.oil = Math.min(100, p.oil + FLASK_OIL);
      if (playing) { game.score += SCORE.flask; say(game, 'Oil flask — the flame stands taller.'); }
      emit(game, 'flask', f);
    }
  }
  const keysHeld = game.keys.filter((k) => k.taken).length;
  if (Math.hypot(p.x - game.exit.x, p.y - game.exit.y) < 0.55) {
    if (keysHeld >= KEYS_PER_DEPTH) {
      if (playing) { clearDepth(game); return; }
      // Attract loop: dive again from a fresh seed offset.
      game.seed += 1; loadDepth(game, 0, game.seed); return;
    } else if (playing && game.messageT <= 0) {
      say(game, `Locked. ${KEYS_PER_DEPTH - keysHeld} brass key${KEYS_PER_DEPTH - keysHeld > 1 ? 's' : ''} missing.`);
      emit(game, 'locked');
    }
  }

  updateLivingWall(game, dt);
  for (const w of game.wardens) {
    wardenThink(game, w, dt);
    if (playing && p.invuln <= 0 && Math.hypot(p.x - w.x, p.y - w.y) < 0.52) {
      game.caught++;
      loseLife(game, 'caught');
      if (game.state !== 'play') return;
      break;
    }
    if (!playing && Math.hypot(p.x - w.x, p.y - w.y) < 0.52) {
      p.x = 1.5; p.y = 1.5; game.aiPath = null; // attract reset, no penalty
    }
  }
}

export function keysHeld(game) { return game.keys.filter((k) => k.taken).length; }
export function exploredCount(game) {
  let n = 0;
  for (const v of game.explored) n += v;
  return n;
}
