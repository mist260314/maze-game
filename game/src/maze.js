// Maze generation, breadth-first pathfinding, and the living-wall rule:
// a wall may only slide into a neighbouring corridor if BFS still proves
// the exit (and every remaining key) reachable from the player afterwards.

import { makeRng, shuffle } from './rng.js';

export const WALL = 1;
export const FLOOR = 0;

// Recursive-backtracker maze on an odd-sized grid, then a few loop walls
// knocked through so a chase has escape routes instead of dead-end traps.
export function generateMaze(size, seed) {
  const rng = makeRng(seed);
  const grid = new Uint8Array(size * size).fill(WALL);
  const at = (x, y) => y * size + x;
  const stack = [[1, 1]];
  grid[at(1, 1)] = FLOOR;
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const options = [];
    for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
      const nx = cx + dx, ny = cy + dy;
      if (nx > 0 && ny > 0 && nx < size - 1 && ny < size - 1 && grid[at(nx, ny)] === WALL) {
        options.push([nx, ny, cx + dx / 2, cy + dy / 2]);
      }
    }
    if (!options.length) { stack.pop(); continue; }
    const [nx, ny, wx, wy] = options[Math.floor(rng() * options.length)];
    grid[at(wx, wy)] = FLOOR;
    grid[at(nx, ny)] = FLOOR;
    stack.push([nx, ny]);
  }
  // Knock through ~9% of interior walls that separate two corridors.
  const loopWalls = [];
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      if (grid[at(x, y)] !== WALL) continue;
      const horiz = grid[at(x - 1, y)] === FLOOR && grid[at(x + 1, y)] === FLOOR;
      const vert = grid[at(x, y - 1)] === FLOOR && grid[at(x, y + 1)] === FLOOR;
      if (horiz !== vert) loopWalls.push([x, y]);
    }
  }
  shuffle(loopWalls, rng);
  const knock = Math.floor(loopWalls.length * 0.09);
  for (let i = 0; i < knock; i++) grid[at(loopWalls[i][0], loopWalls[i][1])] = FLOOR;
  return grid;
}

export function isWall(grid, size, x, y) {
  if (x < 0 || y < 0 || x >= size || y >= size) return true;
  return grid[y * size + x] === WALL;
}

// BFS distance field from one tile; -1 where unreachable.
export function bfsDistances(grid, size, sx, sy) {
  const dist = new Int32Array(size * size).fill(-1);
  if (isWall(grid, size, sx, sy)) return dist;
  const queue = [sy * size + sx];
  dist[sy * size + sx] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const cx = cur % size, cy = (cur / size) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (isWall(grid, size, nx, ny)) continue;
      const ni = ny * size + nx;
      if (dist[ni] !== -1) continue;
      dist[ni] = dist[cur] + 1;
      queue.push(ni);
    }
  }
  return dist;
}

// Shortest tile path from (sx,sy) to (tx,ty), inclusive, or null.
export function bfsPath(grid, size, sx, sy, tx, ty) {
  if (isWall(grid, size, sx, sy) || isWall(grid, size, tx, ty)) return null;
  const prev = new Int32Array(size * size).fill(-2);
  const queue = [sy * size + sx];
  prev[sy * size + sx] = -1;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    if (cur === ty * size + tx) break;
    const cx = cur % size, cy = (cur / size) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (isWall(grid, size, nx, ny)) continue;
      const ni = ny * size + nx;
      if (prev[ni] !== -2) continue;
      prev[ni] = cur;
      queue.push(ni);
    }
  }
  const target = ty * size + tx;
  if (prev[target] === -2) return null;
  const path = [];
  for (let cur = target; cur !== -1; cur = prev[cur]) {
    path.push([cur % size, (cur / size) | 0]);
  }
  return path.reverse();
}

// A living-wall move: the wall at (wx,wy) slides into the corridor tile
// (fx,fy) beside it, opening where it stood. Legal only when the player can
// still reach the exit and every uncollected key on the changed grid.
export function wallShiftLegal(grid, size, move, playerTile, mustReach) {
  const { wx, wy, fx, fy } = move;
  if (!isWall(grid, size, wx, wy) || isWall(grid, size, fx, fy)) return false;
  if (Math.abs(wx - fx) + Math.abs(wy - fy) !== 1) return false;
  const trial = Uint8Array.from(grid);
  trial[wy * size + wx] = FLOOR;
  trial[fy * size + fx] = WALL;
  const dist = bfsDistances(trial, size, playerTile[0], playerTile[1]);
  return mustReach.every(([x, y]) => dist[y * size + x] >= 0);
}

export function applyWallShift(grid, size, move) {
  grid[move.wy * size + move.wx] = FLOOR;
  grid[move.fy * size + move.fx] = WALL;
}

// Pick a legal living-wall move away from protected tiles, or null.
export function chooseWallShift(grid, size, rng, playerTile, mustReach, protectedTiles) {
  const guard = new Set(protectedTiles.map(([x, y]) => y * size + x));
  const candidates = [];
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      if (grid[y * size + x] !== WALL || guard.has(y * size + x)) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const fx = x + dx, fy = y + dy;
        if (fx < 1 || fy < 1 || fx >= size - 1 || fy >= size - 1) continue;
        if (grid[fy * size + fx] !== FLOOR || guard.has(fy * size + fx)) continue;
        // Keep the slide near the action but never on top of the player.
        const near = Math.abs(fx - playerTile[0]) + Math.abs(fy - playerTile[1]);
        if (near < 3 || near > 14) continue;
        candidates.push({ wx: x, wy: y, fx, fy });
      }
    }
  }
  shuffle(candidates, rng);
  for (const move of candidates.slice(0, 60)) {
    if (wallShiftLegal(grid, size, move, playerTile, mustReach)) return move;
  }
  return null;
}

export function floorTiles(grid, size) {
  const tiles = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (grid[y * size + x] === FLOOR) tiles.push([x, y]);
    }
  }
  return tiles;
}

export function deadEnds(grid, size) {
  return floorTiles(grid, size).filter(([x, y]) => {
    let open = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!isWall(grid, size, x + dx, y + dy)) open++;
    }
    return open === 1;
  });
}
