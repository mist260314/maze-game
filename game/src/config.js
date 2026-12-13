// LANTERNFALL tuning: three depths, each larger, darker and better guarded.
// Oil is both sight and danger — the flame radius below is also the radius
// at which a warden notices you.

export const DEPTHS = [
  { size: 15, wardens: 1, oilSeconds: 150, wardenSpeed: 2.45, flasks: 5, name: 'The Sunken Vestibule' },
  { size: 19, wardens: 2, oilSeconds: 165, wardenSpeed: 2.65, flasks: 6, name: 'The Drowned Galleries' },
  { size: 23, wardens: 3, oilSeconds: 180, wardenSpeed: 2.85, flasks: 7, name: 'The Heart of the Maze' },
];

export const KEYS_PER_DEPTH = 3;
export const PLAYER_SPEED = 3.35;      // tiles per second
export const SPRINT_MULT = 1.45;
export const DARK_SPEED_MULT = 0.82;
export const PLAYER_RADIUS = 0.31;
export const WARDEN_RADIUS = 0.34;
export const WALL_SHIFT_EVERY = 25;    // seconds between living-wall slides
export const FIRST_WALL_SHIFT = 9;     // first slide comes early: the hook
export const WALL_WARN = 2;            // seconds of dust and rumbling first
export const DOUSE_COOLDOWN = 3;       // seconds before the lamp can toggle again
export const START_LIVES = 3;
export const FLASK_OIL = 38;
export const RESPAWN_OIL = 48;

// Lantern radius in tiles for an oil level 0..100 (0 = guttering ember).
export function lanternRadius(oil, lit) {
  if (!lit) return 1.15;
  return 1.7 + (Math.max(0, Math.min(100, oil)) / 100) * 4.1;
}

// How far a warden can sense the flame: a bright lamp betrays you sooner.
export function detectionRadius(oil, lit) {
  if (!lit) return 0.95;
  return 1.1 + (Math.max(0, Math.min(100, oil)) / 100) * 3.3;
}

export const SCORE = { key: 250, flask: 50, depth: 1000, oilBonus: 5, secondBonus: 2 };
