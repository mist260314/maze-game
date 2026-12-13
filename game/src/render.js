// LANTERNFALL rendering: deep-blue stone, a warm flickering lantern radius,
// explored corridors remembered in dim blue, a filling minimap, and a HUD
// that always shows the run's time, score, keys, oil and lives.

import { DEPTHS, KEYS_PER_DEPTH, WALL_SHIFT_EVERY, lanternRadius, detectionRadius } from './config.js';
import { isWall } from './maze.js';
import { hash2 } from './rng.js';
import { keysHeld, exploredCount } from './world.js';
import { isMuted } from './audio.js';

const particles = [];
const ripples = [];
let darkness = null;

export function spawnParticles(events, game) {
  for (const e of events) {
    if (e.type === 'ripple') {
      ripples.push({ x: e.x, y: e.y, t: e.age || 0, life: 0.65, color: '255,255,255', maxR: 1.5 });
    } else if (e.type === 'key' || e.type === 'flask') {
      burst(e.x, e.y, e.type === 'key' ? '#ffd75e' : '#ffb347', 26, 2.2);
      if (e.type === 'key') ripples.push({ x: e.x, y: e.y, t: e.age || 0, life: 0.9, color: '255,215,94', maxR: 2.6 });
    } else if (e.type === 'wallshift' || e.type === 'wallwarn') {
      burst(e.fx + 0.5, e.fy + 0.5, '#9aa7c7', 46, 1.7);
    } else if (e.type === 'caught' || e.type === 'flameout') {
      burst(game.player.x, game.player.y, '#ff5a4e', 40, 3);
    } else if (e.type === 'depthclear' || e.type === 'win') {
      burst(game.exit.x, game.exit.y, '#5effa1', 60, 3.4);
    }
  }
}
function burst(x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = (0.3 + Math.random() * 0.7) * speed;
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.4, life: 0.9, t: 0, color, r: 0.03 + Math.random() * 0.05 });
  }
}

export function startButtonRect(W, H) {
  return { x: 64, y: H - 208, w: 300, h: 58 };
}

function fmtTime(s) {
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
}

export function cameraFor(game, W, H) {
  const tile = H / 12.4;
  const viewW = W / tile, viewH = H / tile;
  const cx = clamp(game.player.x, viewW / 2 - 1.5, Math.max(viewW / 2 - 1.5, game.size - viewW / 2 + 1.5));
  const cy = clamp(game.player.y, viewH / 2 - 1.2, Math.max(viewH / 2 - 1.2, game.size - viewH / 2 + 1.2));
  return { tile, ox: W / 2 - cx * tile, oy: H / 2 - cy * tile };
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function draw(ctx, W, H, game, now, dt) {
  const cam = cameraFor(game, W, H);
  const { tile } = cam;
  const shakeX = game.shake > 0 ? (Math.random() - 0.5) * game.shake * 14 : 0;
  const shakeY = game.shake > 0 ? (Math.random() - 0.5) * game.shake * 14 : 0;
  const ox = cam.ox + shakeX, oy = cam.oy + shakeY;
  const X = (wx) => ox + wx * tile;
  const Y = (wy) => oy + wy * tile;

  ctx.fillStyle = '#05070f';
  ctx.fillRect(0, 0, W, H);

  drawMaze(ctx, game, X, Y, tile, now);
  drawExit(ctx, game, X, Y, tile, now);
  for (const f of game.flasks) if (!f.taken) drawFlask(ctx, f, X, Y, tile, now);
  for (const k of game.keys) if (!k.taken) drawKey(ctx, k, X, Y, tile, now);
  if (game.wallWarn) drawWallWarn(ctx, game, X, Y, tile, now);
  if (game.wallAnim) drawWallAnim(ctx, game, X, Y, tile);
  for (const w of game.wardens) drawWarden(ctx, w, X, Y, tile, now);
  drawPlayer(ctx, game, X, Y, tile, now);
  drawParticles(ctx, X, Y, tile, dt);
  drawDarkness(ctx, W, H, game, X, Y, tile, now);
  for (const w of game.wardens) drawWardenCone(ctx, game, w, X, Y, tile, now);
  drawRipples(ctx, X, Y, tile, dt);
  drawKeyPointer(ctx, game, X, Y, tile, now);
  drawDouseArc(ctx, game, X, Y, tile);
  for (const w of game.wardens) drawWardenMarker(ctx, w, X, Y, tile, now);
  if (game.douseFlash > 0) {
    ctx.fillStyle = `rgba(0,0,10,${game.douseFlash * 0.45})`;
    ctx.fillRect(0, 0, W, H);
  }
  drawDetectionRing(ctx, W, game, X, Y, tile, now);
  if (game.flash > 0) {
    ctx.fillStyle = `rgba(255,60,40,${game.flash * 0.28})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (game.state !== 'title') drawHud(ctx, W, H, game, now);
  drawMinimap(ctx, W, game, now);
  if (game.messageT > 0 && game.state === 'play') drawMessage(ctx, W, H, game);
  if (game.state === 'title') { drawTitle(ctx, W, H, game, now); drawControlsBar(ctx, W, H, game); }
  if (game.state === 'clear') drawClear(ctx, W, H, game);
  if (game.state === 'win') drawEnd(ctx, W, H, game, true);
  if (game.state === 'over') drawEnd(ctx, W, H, game, false);
  if (game.paused) drawPaused(ctx, W, H);
}

function drawMaze(ctx, game, X, Y, tile, now) {
  const { grid, size, explored } = game;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = X(x), py = Y(y);
      if (px < -tile || py < -tile || px > ctx.canvas.width + tile || py > ctx.canvas.height + tile) continue;
      const h = hash2(x, y, game.depth);
      if (grid[y * size + x] === 0) {
        // Flagstone floor, alternating slate with worn variation.
        const base = (x + y) % 2 === 0 ? [34, 30, 44] : [27, 24, 38];
        const v = Math.floor(h * 10);
        ctx.fillStyle = `rgb(${base[0] + v},${base[1] + v},${base[2] + v})`;
        ctx.fillRect(px, py, tile + 1, tile + 1);
        ctx.strokeStyle = 'rgba(8,10,22,0.55)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, tile - 1, tile - 1);
        if (h > 0.82) { // crack
          ctx.strokeStyle = 'rgba(10,12,26,0.7)';
          ctx.beginPath();
          ctx.moveTo(px + tile * h * 0.7, py + tile * 0.2);
          ctx.lineTo(px + tile * 0.5, py + tile * 0.55);
          ctx.lineTo(px + tile * (1 - h * 0.6), py + tile * 0.85);
          ctx.stroke();
        }
      } else {
        // Pseudo-2.5D wall: dark front face, raised top face offset up
        // with a 1px highlight edge, so blocks read as standing stone.
        const v = Math.floor(h * 16);
        const lift = tile * 0.17;
        ctx.fillStyle = `rgb(${38 + v},${48 + v},${80 + v})`; // front face
        ctx.fillRect(px, py, tile + 1, tile + 1);
        ctx.fillStyle = 'rgba(8,10,24,0.55)';
        ctx.fillRect(px, py + tile * 0.8, tile + 1, tile * 0.2 + 1);
        // Brick seams on the front face.
        ctx.strokeStyle = 'rgba(10,13,28,0.5)'; ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px, py + tile * 0.55); ctx.lineTo(px + tile, py + tile * 0.55);
        ctx.moveTo(px + tile * (0.3 + h * 0.4), py + tile * 0.34);
        ctx.lineTo(px + tile * (0.3 + h * 0.4), py + tile * 0.55);
        ctx.stroke();
        // Top face only where the block meets open floor above: a lifted
        // cap with a lit edge, so wall masses read as standing stone
        // instead of striped planks.
        const exposed = y === 0 || grid[(y - 1) * size + x] === 0;
        if (exposed) {
          ctx.fillStyle = `rgb(${88 + v},${104 + v},${150 + v})`;
          ctx.fillRect(px + 1, py - lift, tile - 1, tile * 0.52);
          ctx.fillStyle = `rgb(${122 + v},${140 + v},${190 + v})`;
          ctx.fillRect(px + 1, py - lift, tile - 1, 2);
          ctx.fillStyle = 'rgba(255,214,140,0.18)';
          ctx.fillRect(px + 1, py - lift + 2, tile - 1, 1);
          ctx.strokeStyle = 'rgba(6,8,18,0.85)';
          ctx.strokeRect(px + 0.5, py - lift + 0.5, tile - 1, tile * 0.52);
        } else {
          ctx.fillStyle = `rgb(${52 + v},${64 + v},${102 + v})`;
          ctx.fillRect(px + 1, py + 1, tile - 1, tile * 0.3);
        }
        ctx.strokeStyle = 'rgba(6,8,18,0.85)';
        ctx.strokeRect(px + 0.5, py + 0.5, tile - 1, tile - 1);
        if (h > 0.7) { // mossy fleck
          ctx.fillStyle = 'rgba(64,120,84,0.5)';
          ctx.beginPath();
          ctx.arc(px + tile * h, py + tile * (1 - h) * 0.8, tile * 0.07, 0, 7);
          ctx.fill();
        }
      }
      // Explored memory tint is applied in the darkness pass; unexplored
      // tiles stay near-black there, so the map visibly fills as you go.
      void explored;
    }
  }
}

function drawExit(ctx, game, X, Y, tile, now) {
  const { exit } = game;
  const open = keysHeld(game) >= KEYS_PER_DEPTH;
  const px = X(exit.tx), py = Y(exit.ty);
  const pulse = 0.65 + Math.sin(now * 3.2) * 0.35;
  const glow = ctx.createRadialGradient(X(exit.x), Y(exit.y), 2, X(exit.x), Y(exit.y), tile * 1.5);
  glow.addColorStop(0, open ? `rgba(80,255,160,${0.5 * pulse})` : `rgba(60,220,150,${0.28 * pulse})`);
  glow.addColorStop(1, 'rgba(60,220,150,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(px - tile, py - tile, tile * 3, tile * 3);
  // Arched door.
  ctx.fillStyle = open ? '#0d5c38' : '#123d2c';
  ctx.beginPath();
  ctx.moveTo(px + tile * 0.16, py + tile * 0.96);
  ctx.lineTo(px + tile * 0.16, py + tile * 0.38);
  ctx.quadraticCurveTo(px + tile * 0.5, py - tile * 0.06, px + tile * 0.84, py + tile * 0.38);
  ctx.lineTo(px + tile * 0.84, py + tile * 0.96);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = open ? '#5effa1' : '#2e9e6b';
  ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px + tile * 0.5, py + tile * 0.14);
  ctx.lineTo(px + tile * 0.5, py + tile * 0.96);
  ctx.stroke();
  // Keyholes / open light.
  for (let i = 0; i < KEYS_PER_DEPTH; i++) {
    ctx.fillStyle = i < keysHeld(game) ? '#ffd75e' : 'rgba(0,0,0,0.6)';
    ctx.beginPath();
    ctx.arc(px + tile * (0.32 + i * 0.18), py + tile * 0.55, tile * 0.055, 0, 7);
    ctx.fill();
  }
  ctx.fillStyle = open ? '#a9ffcb' : '#7fd8ab';
  ctx.font = `700 ${Math.max(11, tile * 0.24)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(open ? 'EXIT OPEN' : 'EXIT', X(exit.x), py - tile * 0.12);
}

function drawKey(ctx, k, X, Y, tile, now) {
  const bob = Math.sin(now * 2.6 + k.tx) * tile * 0.05;
  const cx = X(k.x), cy = Y(k.y) + bob;
  const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, tile * 0.75);
  glow.addColorStop(0, 'rgba(255,205,70,0.55)');
  glow.addColorStop(1, 'rgba(255,205,70,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - tile * 0.75, cy - tile * 0.75, tile * 1.5, tile * 1.5);
  ctx.strokeStyle = '#ffd75e'; ctx.lineWidth = Math.max(3, tile * 0.07);
  ctx.beginPath(); ctx.arc(cx - tile * 0.14, cy - tile * 0.1, tile * 0.15, 0, 7); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - tile * 0.04, cy);
  ctx.lineTo(cx + tile * 0.3, cy + tile * 0.24);
  ctx.moveTo(cx + tile * 0.18, cy + tile * 0.15);
  ctx.lineTo(cx + tile * 0.28, cy + tile * 0.04);
  ctx.moveTo(cx + tile * 0.28, cy + tile * 0.22);
  ctx.lineTo(cx + tile * 0.38, cy + tile * 0.11);
  ctx.stroke();
}

function drawFlask(ctx, f, X, Y, tile, now) {
  const cx = X(f.x), cy = Y(f.y) + Math.sin(now * 2 + f.ty * 2) * tile * 0.03;
  const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, tile * 0.55);
  glow.addColorStop(0, 'rgba(255,160,60,0.4)');
  glow.addColorStop(1, 'rgba(255,160,60,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - tile * 0.55, cy - tile * 0.55, tile * 1.1, tile * 1.1);
  ctx.fillStyle = '#8a4d16';
  ctx.beginPath();
  ctx.arc(cx, cy + tile * 0.1, tile * 0.19, 0, 7); ctx.fill();
  ctx.fillRect(cx - tile * 0.06, cy - tile * 0.24, tile * 0.12, tile * 0.2);
  ctx.fillStyle = '#ffb347';
  ctx.beginPath(); ctx.arc(cx, cy + tile * 0.12, tile * 0.13, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffe2b0';
  ctx.beginPath(); ctx.arc(cx - tile * 0.05, cy + tile * 0.04, tile * 0.045, 0, 7); ctx.fill();
}

function drawWallWarn(ctx, game, X, Y, tile, now) {
  const m = game.wallWarn;
  const jx = (Math.random() - 0.5) * 3, jy = (Math.random() - 0.5) * 3;
  const pulse = 0.55 + Math.sin(now * 14) * 0.4;
  ctx.strokeStyle = `rgba(255,190,90,${pulse})`;
  ctx.lineWidth = 3;
  ctx.setLineDash([7, 5]);
  ctx.strokeRect(X(m.fx) + 3 + jx, Y(m.fy) + 3 + jy, tile - 6, tile - 6);
  ctx.setLineDash([]);
  // Glowing red cracks spider across the block about to slide.
  const cx = X(m.fx + 0.5) + jx, cy = Y(m.fy + 0.5) + jy;
  ctx.strokeStyle = `rgba(255,70,50,${0.45 + pulse * 0.55})`;
  ctx.shadowColor = 'rgba(255,60,40,0.9)'; ctx.shadowBlur = 9 * pulse;
  ctx.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + hash2(m.fx, m.fy + i) * 0.8;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * tile * 0.26, cy + Math.sin(a) * tile * 0.22);
    ctx.lineTo(cx + Math.cos(a + 0.5) * tile * 0.46, cy + Math.sin(a + 0.5) * tile * 0.4);
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
  if (Math.random() < 0.7) burst(m.fx + Math.random(), m.fy + 0.2, '#c7b299', 2, 0.6);
}

function drawWallAnim(ctx, game, X, Y, tile) {
  const a = game.wallAnim;
  const t = Math.min(1, a.t / 0.9);
  const ease = 1 - (1 - t) * (1 - t);
  const wx = a.wx + (a.fx - a.wx) * ease;
  const wy = a.wy + (a.fy - a.wy) * ease;
  ctx.fillStyle = '#46587f';
  ctx.fillRect(X(wx) + 1, Y(wy) + 1, tile - 2, tile - 2);
  ctx.fillStyle = '#6478a8';
  ctx.fillRect(X(wx) + 3, Y(wy) + 3, tile - 6, tile * 0.32);
  if (Math.random() < 0.8) burst(wx + Math.random(), wy + 1, '#9aa7c7', 2, 0.7);
}

function drawPlayer(ctx, game, X, Y, tile, now) {
  const p = game.player;
  const cx = X(p.x), cy = Y(p.y);
  const bob = p.moving ? Math.abs(Math.sin(p.walkPhase)) * tile * 0.05 : Math.sin(now * 2) * tile * 0.015;
  if (p.invuln > 0 && Math.floor(now * 10) % 2 === 0) ctx.globalAlpha = 0.45;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath(); ctx.ellipse(cx, cy + tile * 0.34, tile * 0.26, tile * 0.1, 0, 0, 7); ctx.fill();
  // Cloak.
  const sway = Math.sin(p.walkPhase) * tile * 0.03;
  ctx.fillStyle = '#7a2e35';
  ctx.beginPath();
  ctx.moveTo(cx, cy - tile * 0.42 - bob);
  ctx.quadraticCurveTo(cx + tile * 0.34, cy - tile * 0.1 - bob, cx + tile * 0.3 + sway, cy + tile * 0.36);
  ctx.quadraticCurveTo(cx, cy + tile * 0.26, cx - tile * 0.3 + sway, cy + tile * 0.36);
  ctx.quadraticCurveTo(cx - tile * 0.34, cy - tile * 0.1 - bob, cx, cy - tile * 0.42 - bob);
  ctx.fill();
  ctx.fillStyle = '#93393f';
  ctx.beginPath();
  ctx.moveTo(cx, cy - tile * 0.42 - bob);
  ctx.quadraticCurveTo(cx + tile * 0.2, cy - tile * 0.05 - bob, cx + tile * 0.14, cy + tile * 0.3);
  ctx.quadraticCurveTo(cx, cy + tile * 0.22, cx - tile * 0.05, cy + tile * 0.3);
  ctx.quadraticCurveTo(cx - tile * 0.12, cy - tile * 0.1 - bob, cx, cy - tile * 0.42 - bob);
  ctx.fill();
  // Hood and face in shadow.
  ctx.fillStyle = '#5c2229';
  ctx.beginPath(); ctx.arc(cx, cy - tile * 0.3 - bob, tile * 0.21, 0, 7); ctx.fill();
  ctx.fillStyle = '#f0c8a0';
  ctx.beginPath(); ctx.arc(cx + p.facing * tile * 0.04, cy - tile * 0.28 - bob, tile * 0.125, 0, 7); ctx.fill();
  ctx.fillStyle = '#2a1a12';
  ctx.beginPath();
  ctx.arc(cx + p.facing * tile * 0.09, cy - tile * 0.29 - bob, tile * 0.022, 0, 7);
  ctx.arc(cx + p.facing * tile * 0.01, cy - tile * 0.29 - bob, tile * 0.022, 0, 7);
  ctx.fill();
  // Lantern on a swinging arm — the light source itself.
  const swing = Math.sin(p.walkPhase * 0.9) * tile * 0.06;
  const lx = cx + p.facing * tile * 0.38, ly = cy + tile * 0.02 - bob + swing * 0.4;
  ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = Math.max(2, tile * 0.045);
  ctx.beginPath();
  ctx.moveTo(cx + p.facing * tile * 0.14, cy - tile * 0.08 - bob);
  ctx.lineTo(lx, ly - tile * 0.14);
  ctx.stroke();
  if (p.lit) {
    const flicker = 0.85 + Math.sin(now * 11) * 0.08 + Math.sin(now * 23) * 0.07;
    const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, tile * 0.85);
    glow.addColorStop(0, `rgba(255,214,120,${0.85 * flicker})`);
    glow.addColorStop(0.35, `rgba(255,170,70,${0.4 * flicker})`);
    glow.addColorStop(1, 'rgba(255,150,50,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(lx - tile * 0.85, ly - tile * 0.85, tile * 1.7, tile * 1.7);
  }
  ctx.fillStyle = '#2e2a33';
  ctx.fillRect(lx - tile * 0.1, ly - tile * 0.15, tile * 0.2, tile * 0.3);
  ctx.fillStyle = p.lit ? '#ffd98a' : '#4a4a55';
  ctx.fillRect(lx - tile * 0.065, ly - tile * 0.1, tile * 0.13, tile * 0.2);
  if (p.lit) {
    ctx.fillStyle = '#fff3cf';
    ctx.beginPath();
    ctx.ellipse(lx, ly, tile * 0.035, tile * 0.07 + Math.sin(now * 13) * tile * 0.012, 0, 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawWarden(ctx, w, X, Y, tile, now) {
  const cx = X(w.x), cy = Y(w.y);
  const bob = Math.abs(Math.sin(w.walkPhase)) * tile * 0.04;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath(); ctx.ellipse(cx, cy + tile * 0.38, tile * 0.3, tile * 0.11, 0, 0, 7); ctx.fill();
  // Tall tattered robe.
  ctx.fillStyle = '#141824';
  ctx.beginPath();
  ctx.moveTo(cx, cy - tile * 0.52 - bob);
  ctx.quadraticCurveTo(cx + tile * 0.36, cy - tile * 0.15 - bob, cx + tile * 0.34, cy + tile * 0.4);
  for (let i = 0; i < 4; i++) {
    ctx.lineTo(cx + tile * (0.34 - (i + 0.5) * 0.17), cy + tile * (0.3 + (i % 2) * 0.09));
    ctx.lineTo(cx + tile * (0.34 - (i + 1) * 0.17), cy + tile * 0.4);
  }
  ctx.quadraticCurveTo(cx - tile * 0.36, cy - tile * 0.15 - bob, cx, cy - tile * 0.52 - bob);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,140,190,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  // Pale mask and burning eyes.
  ctx.fillStyle = '#cfd6e4';
  ctx.beginPath(); ctx.ellipse(cx, cy - tile * 0.36 - bob, tile * 0.15, tile * 0.19, 0, 0, 7); ctx.fill();
  const eye = w.state === 'chase' ? '#ff3b30' : w.state === 'search' ? '#ffb340' : '#7d8aa8';
  ctx.fillStyle = eye;
  ctx.shadowColor = eye; ctx.shadowBlur = w.state === 'chase' ? 12 : 4;
  ctx.beginPath();
  ctx.arc(cx - tile * 0.06 + w.facing * tile * 0.02, cy - tile * 0.38 - bob, tile * 0.028, 0, 7);
  ctx.arc(cx + tile * 0.06 + w.facing * tile * 0.02, cy - tile * 0.38 - bob, tile * 0.028, 0, 7);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#232a3d';
  ctx.beginPath(); ctx.ellipse(cx, cy - tile * 0.24 - bob, tile * 0.04, tile * 0.06, 0, 0, 7); ctx.fill();
  // Brass key-ring at the belt: these were lantern-bearers once.
  ctx.strokeStyle = '#c9a44a'; ctx.lineWidth = Math.max(2, tile * 0.035);
  ctx.beginPath(); ctx.arc(cx + tile * 0.2, cy + tile * 0.08 - bob, tile * 0.07, 0, 7); ctx.stroke();
}

function drawParticles(ctx, X, Y, tile, dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.t += dt;
    if (p.t >= p.life) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 1.6 * dt;
    ctx.globalAlpha = 1 - p.t / p.life;
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), Math.max(1.5, p.r * tile), 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}


// DDA raycast visibility polygon: 240 rays from the lantern, each walked
// through the grid until it strikes a wall face. The polygon is the true
// lit area — walls throw long shadows behind them.
function visibilityPolygon(game, maxDist) {
  const { grid, size, player } = game;
  const pts = [];
  const RAYS = 240;
  for (let i = 0; i < RAYS; i++) {
    const a = (i / RAYS) * Math.PI * 2;
    const dx = Math.cos(a), dy = Math.sin(a);
    let mx = Math.floor(player.x), my = Math.floor(player.y);
    const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1;
    const tdx = Math.abs(1 / (dx || 1e-9)), tdy = Math.abs(1 / (dy || 1e-9));
    let tmx = ((dx > 0 ? mx + 1 - player.x : player.x - mx)) * tdx;
    let tmy = ((dy > 0 ? my + 1 - player.y : player.y - my)) * tdy;
    let t = maxDist;
    for (let guard = 0; guard < 64; guard++) {
      if (tmx < tmy) { t = tmx; tmx += tdx; mx += stepX; }
      else { t = tmy; tmy += tdy; my += stepY; }
      if (t >= maxDist) { t = maxDist; break; }
      if (isWall(grid, size, mx, my)) break;
    }
    pts.push([player.x + dx * t, player.y + dy * t]);
  }
  return pts;
}
function tracePolygon(ctx, pts, X, Y) {
  ctx.beginPath();
  pts.forEach(([wx, wy], i) => {
    if (i === 0) ctx.moveTo(X(wx), Y(wy)); else ctx.lineTo(X(wx), Y(wy));
  });
  ctx.closePath();
}

// Directional alert cone: where the warden is looking, tinted by state.
function drawWardenCone(ctx, game, w, X, Y, tile, now) {
  if (game.state === 'title') return;
  const cx = X(w.x), cy = Y(w.y);
  const chase = w.state === 'chase', search = w.state === 'search';
  const range = (chase ? 3.6 : 3.1) * tile;
  const half = 0.52;
  const flick = 0.9 + Math.sin(now * 7 + w.x) * 0.1;
  const grad = ctx.createRadialGradient(cx, cy, tile * 0.2, cx, cy, range);
  const rgb = chase ? '255,70,50' : search ? '255,170,60' : '255,214,130';
  grad.addColorStop(0, `rgba(${rgb},${(chase ? 0.34 : 0.22) * flick})`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, range, w.heading - half, w.heading + half);
  ctx.closePath(); ctx.fill();
  // Small near-sense circle: even doused, do not touch them.
  ctx.strokeStyle = `rgba(${rgb},0.4)`;
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(cx, cy, tile * 0.95, 0, 7); ctx.stroke();
}

function drawWardenMarker(ctx, w, X, Y, tile, now) {
  const chase = w.state === 'chase';
  if (!chase && w.state !== 'search' && !(w.stun > 0)) return;
  const pop = 1 + Math.max(0, Math.sin(now * 10)) * 0.18;
  ctx.fillStyle = chase ? '#ff5a4e' : '#ffb340';
  ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 10;
  ctx.font = `900 ${tile * 0.46 * pop}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(chase ? '!' : '?', X(w.x), Y(w.y) - tile * 0.72 + Math.sin(now * 6) * 2);
  ctx.shadowBlur = 0;
  ctx.textAlign = 'left';
}

function drawRipples(ctx, X, Y, tile, dt) {
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i];
    r.t += dt;
    if (r.t >= r.life) { ripples.splice(i, 1); continue; }
    const f = r.t / r.life;
    for (let ring = 0; ring < 2; ring++) {
      const rf = f - ring * 0.18;
      if (rf <= 0) continue;
      ctx.strokeStyle = `rgba(${r.color},${(1 - rf) * 0.55})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(X(r.x), Y(r.y) + tile * 0.3, rf * r.maxR * tile, rf * r.maxR * tile * 0.42, 0, 0, 7);
      ctx.stroke();
    }
  }
}

// A golden firefly drifts at the lantern's rim toward the nearest key.
function drawKeyPointer(ctx, game, X, Y, tile, now) {
  if (game.state !== 'play') return;
  const p = game.player;
  const key = game.keys.filter((k) => !k.taken)
    .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
  if (!key) return;
  const d = Math.hypot(key.x - p.x, key.y - p.y);
  if (d < 1.6) return;
  const a = Math.atan2(key.y - p.y, key.x - p.x) + Math.sin(now * 2.4) * 0.14;
  const rim = Math.min(d - 0.4, lanternRadius(p.oil, p.lit) * 0.92);
  const fx = X(p.x + Math.cos(a) * rim), fy = Y(p.y + Math.sin(a) * rim) + Math.sin(now * 3.1) * 3;
  const glow = ctx.createRadialGradient(fx, fy, 1, fx, fy, tile * 0.34);
  glow.addColorStop(0, 'rgba(255,220,120,0.95)');
  glow.addColorStop(1, 'rgba(255,190,70,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(fx, fy, tile * 0.34, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff3cf';
  ctx.beginPath(); ctx.arc(fx, fy, 2.6, 0, 7); ctx.fill();
  // Tiny chevron beyond the firefly, pointing onward.
  ctx.strokeStyle = 'rgba(255,215,120,0.8)'; ctx.lineWidth = 2.5;
  const chx = fx + Math.cos(a) * tile * 0.3, chy = fy + Math.sin(a) * tile * 0.3;
  ctx.beginPath();
  ctx.moveTo(chx - Math.cos(a - 0.7) * 8, chy - Math.sin(a - 0.7) * 8);
  ctx.lineTo(chx, chy);
  ctx.lineTo(chx - Math.cos(a + 0.7) * 8, chy - Math.sin(a + 0.7) * 8);
  ctx.stroke();
}

// Douse cooldown as an arc sweeping around the bearer's feet.
function drawDouseArc(ctx, game, X, Y, tile) {
  const p = game.player;
  if (p.douseCd <= 0 || game.state !== 'play') return;
  const frac = 1 - p.douseCd / 3;
  ctx.strokeStyle = 'rgba(160,190,255,0.85)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.ellipse(X(p.x), Y(p.y) + tile * 0.36, tile * 0.42, tile * 0.18, 0,
    -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
  ctx.stroke();
}

function drawDarkness(ctx, W, H, game, X, Y, tile, now) {
  const p = game.player;
  if (!darkness || darkness.width !== W || darkness.height !== H) {
    darkness = document.createElement('canvas');
    darkness.width = W; darkness.height = H;
  }
  const d = darkness.getContext('2d');
  d.clearRect(0, 0, W, H);
  d.fillStyle = p.lit ? 'rgba(3,5,16,0.9)' : 'rgba(1,2,8,0.965)';
  d.fillRect(0, 0, W, H);
  // Explored memory: corridors you have seen stay dimly readable.
  d.globalCompositeOperation = 'destination-out';
  const { size, explored } = game;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!explored[y * size + x]) continue;
      d.fillStyle = 'rgba(0,0,0,0.30)';
      d.fillRect(X(x), Y(y), tile + 1, tile + 1);
    }
  }
  // The lantern light, occluded by walls: a DDA visibility polygon
  // filled with the flickering radial falloff, so corridors bend the
  // light and wall backs stay in true shadow.
  const flicker = p.lit ? 1 + Math.sin(now * 9) * 0.02 + Math.sin(now * 23) * 0.015 : 1;
  const rTiles = lanternRadius(p.oil, p.lit) * flicker;
  const r = rTiles * tile;
  const cx = X(p.x), cy = Y(p.y);
  const poly = visibilityPolygon(game, rTiles);
  const grad = d.createRadialGradient(cx, cy, r * 0.12, cx, cy, r);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.97)');
  grad.addColorStop(0.85, 'rgba(0,0,0,0.6)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  d.fillStyle = grad;
  tracePolygon(d, poly, X, Y); d.fill();
  // Soft spill just past the polygon edge so wall faces catch light.
  const spill = d.createRadialGradient(cx, cy, r * 0.3, cx, cy, r * 1.04);
  spill.addColorStop(0, 'rgba(0,0,0,0.22)');
  spill.addColorStop(1, 'rgba(0,0,0,0)');
  d.fillStyle = spill;
  d.beginPath(); d.arc(cx, cy, r * 1.04, 0, 7); d.fill();
  // Exit and key glows pierce the dark a little: worth finding.
  const pierce = (wx, wy, rad, alpha) => {
    const g = d.createRadialGradient(X(wx), Y(wy), 1, X(wx), Y(wy), rad);
    g.addColorStop(0, `rgba(0,0,0,${alpha})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    d.fillStyle = g;
    d.beginPath(); d.arc(X(wx), Y(wy), rad, 0, 7); d.fill();
  };
  pierce(game.exit.x, game.exit.y, tile * 1.15, 0.75);
  for (const k of game.keys) if (!k.taken) pierce(k.x, k.y, tile * 0.6, 0.55);
  d.globalCompositeOperation = 'source-over';
  ctx.drawImage(darkness, 0, 0);
  // Warm tint inside the occluded light, plus a lit rim where the
  // light dies against stone.
  if (p.lit) {
    ctx.save();
    tracePolygon(ctx, poly, X, Y); ctx.clip();
    const warm = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
    warm.addColorStop(0, 'rgba(255,186,92,0.20)');
    warm.addColorStop(0.6, 'rgba(255,160,70,0.10)');
    warm.addColorStop(1, 'rgba(255,150,50,0)');
    ctx.fillStyle = warm;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    // Golden dust motes drifting in the beam.
    for (let i = 0; i < 46; i++) {
      const h1 = hash2(i, 31), h2 = hash2(i, 47);
      const a = h1 * Math.PI * 2 + now * 0.06 * (h2 - 0.5);
      const rr = ((h2 + now * 0.01 * (0.5 + h1)) % 1) * r * 0.94;
      ctx.globalAlpha = 0.3 + h1 * 0.55;
      ctx.fillStyle = i % 3 ? '#ffe6b0' : '#ffd75e';
      const sz = 1.6 + h2 * 1.8;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.92 + Math.sin(now * 0.9 + i) * 3, sz, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }
}

// When a warden is alerted, show the flame's detection radius: the exact
// circle your light betrays you within. Dousing collapses it to a whisper.
function drawDetectionRing(ctx, W, game, X, Y, tile, now) {
  const alerted = game.wardens.some((w) => w.state === 'chase' || w.state === 'search');
  if (!alerted || game.state !== 'play') return;
  const p = game.player;
  const r = detectionRadius(p.oil, p.lit) * tile;
  ctx.strokeStyle = p.lit ? 'rgba(255,120,80,0.5)' : 'rgba(140,170,255,0.55)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 7]);
  ctx.lineDashOffset = -now * 22;
  ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), r, 0, 7); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = p.lit ? 'rgba(255,160,110,0.9)' : 'rgba(170,195,255,0.9)';
  ctx.font = '700 12.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const labelY = Y(p.y) - r - 8;
  ctx.fillText(p.lit ? 'wardens sense your flame inside this ring' : 'doused — the ring collapses',
    Math.max(190, Math.min(W - 190, X(p.x))), labelY < 262 ? Y(p.y) + r + 20 : labelY);
  ctx.textAlign = 'left';
}

function panel(ctx, x, y, w, h, alpha = 0.78) {
  ctx.fillStyle = `rgba(8,11,24,${alpha})`;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(150,170,220,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
}

function drawHud(ctx, W, H, game, now) {
  const p = game.player;
  panel(ctx, 16, 14, 392, 118);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd98a';
  ctx.font = '800 21px Georgia, serif';
  ctx.fillText(`DEPTH ${game.depth + 1} / ${DEPTHS.length}`, 32, 44);
  ctx.fillStyle = '#aebadd';
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText(game.cfg.name, 196, 44);
  ctx.fillStyle = '#f2f5ff';
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.fillText(`⏱ ${fmtTime(game.time)}`, 32, 82);
  ctx.fillText(`SCORE ${game.score}`, 190, 82);
  // Keys held.
  for (let i = 0; i < KEYS_PER_DEPTH; i++) {
    const kx = 36 + i * 34, ky = 108;
    ctx.strokeStyle = i < keysHeld(game) ? '#ffd75e' : 'rgba(160,170,200,0.4)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(kx, ky - 4, 6, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(kx + 4, ky); ctx.lineTo(kx + 14, ky + 8); ctx.stroke();
  }
  ctx.fillStyle = '#aebadd'; ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText('KEYS', 140, 113);
  // Lives as little lanterns.
  for (let i = 0; i < game.lives; i++) {
    const lx = 210 + i * 26, ly = 104;
    ctx.fillStyle = '#2e2a33'; ctx.fillRect(lx - 6, ly - 9, 12, 18);
    ctx.fillStyle = '#ffd98a'; ctx.fillRect(lx - 3.5, ly - 5, 7, 11);
  }
  ctx.fillStyle = '#aebadd';
  ctx.fillText('LANTERNS', 292, 113);
  // Oil bar.
  panel(ctx, 16, 142, 392, 58);
  ctx.fillStyle = '#ffd98a'; ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillText(p.lit ? '🪔 LANTERN OIL' : '🌑 DOUSED — wardens lose you', 32, 166);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.roundRect(32, 176, 360, 13, 6); ctx.fill();
  const oilFrac = Math.max(0, p.oil / 100);
  const oilColor = oilFrac > 0.35 ? '#ffb347' : oilFrac > 0.15 ? '#ff7a3c' : '#ff3b30';
  ctx.fillStyle = oilColor;
  if (oilFrac > 0) { ctx.beginPath(); ctx.roundRect(32, 176, 360 * oilFrac, 13, 6); ctx.fill(); }
  if (p.oil < 22 && p.lit && Math.floor(now * 3) % 2 === 0) {
    ctx.fillStyle = '#ff8a7a'; ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillText('FLAME DYING — FIND OIL', 238, 166);
  }
  // Living-wall countdown.
  const wallFrac = 1 - game.wallTimer / (game.wallPeriod || WALL_SHIFT_EVERY);
  ctx.fillStyle = 'rgba(8,11,24,0.72)';
  ctx.beginPath(); ctx.roundRect(16, 208, 392, 34, 9); ctx.fill();
  ctx.strokeStyle = 'rgba(150,170,220,0.3)'; ctx.stroke();
  ctx.fillStyle = game.wallWarn ? '#ffb340' : '#aebadd';
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText(game.wallWarn ? '⚠ THE WALLS ARE SHIFTING' : `🧱 WALLS SHIFT IN ${Math.ceil(game.wallTimer)}s`, 32, 230);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(268, 219, 124, 7);
  ctx.fillStyle = '#8fa3d9';
  ctx.fillRect(268, 219, 124 * wallFrac, 7);
  drawControlCapsules(ctx, W, H, game);
}

// Key-cap capsules instead of a text bar; once you have moved for a few
// seconds they fade to a whisper and the maze takes the screen.
function drawControlCapsules(ctx, W, H, game) {
  const items = [
    ['WASD', 'move'], ['SHIFT', 'sprint · 2× oil'], ['SPACE', 'douse / relight'],
    ['P', 'pause'], ['M', isMuted() ? 'unmute' : 'mute'], ['R', 'restart'],
  ];
  const fade = game && game.state === 'play'
    ? Math.max(0.3, 1 - Math.max(0, (game.moveTime || 0) - 4) * 0.35) : 1;
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.font = '700 12.5px system-ui, sans-serif';
  const widths = items.map(([k, label]) =>
    ctx.measureText(k).width + ctx.measureText(label).width + 34);
  const total = widths.reduce((a, b) => a + b, 0) + (items.length - 1) * 10;
  let x = W / 2 - total / 2;
  const y = H - 38;
  items.forEach(([k, label], i) => {
    const w = widths[i];
    ctx.fillStyle = 'rgba(8,11,24,0.72)';
    ctx.beginPath(); ctx.roundRect(x, y, w, 26, 13); ctx.fill();
    ctx.strokeStyle = 'rgba(150,170,220,0.35)'; ctx.lineWidth = 1; ctx.stroke();
    const kw = ctx.measureText(k).width + 12;
    ctx.fillStyle = 'rgba(255,211,130,0.92)';
    ctx.beginPath(); ctx.roundRect(x + 4, y + 4, kw, 18, 6); ctx.fill();
    ctx.fillStyle = '#2a1a05';
    ctx.textAlign = 'center';
    ctx.fillText(k, x + 4 + kw / 2, y + 17.5);
    ctx.fillStyle = '#c6d0ee';
    ctx.textAlign = 'left';
    ctx.fillText(label, x + kw + 10, y + 17.5);
    x += w + 10;
  });
  ctx.restore();
  ctx.textAlign = 'left';
}

function drawControlsBar(ctx, W, H, game) {
  drawControlCapsules(ctx, W, H, game);
}

function drawMinimap(ctx, W, game, now) {
  const { size, grid, explored } = game;
  const panelW = 248;
  const x0 = W - panelW - 16, y0 = 14;
  const mapSize = panelW - 28;
  const cell = mapSize / size;
  panel(ctx, x0, y0, panelW, mapSize + 62);
  ctx.fillStyle = '#ffd98a';
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.textAlign = 'left';
  const pct = Math.round((exploredCount(game) / (size * size)) * 100);
  ctx.fillText(`MAP — ${pct}% explored`, x0 + 14, y0 + 26);
  const mx = x0 + 14, my = y0 + 36;
  ctx.fillStyle = '#04060e';
  ctx.fillRect(mx, my, mapSize, mapSize);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!explored[y * size + x]) continue;
      ctx.fillStyle = grid[y * size + x] === 1 ? '#5b6f9e' : '#232f52';
      ctx.fillRect(mx + x * cell, my + y * cell, Math.ceil(cell), Math.ceil(cell));
    }
  }
  // Exit always marked: the way out is worth finding.
  const pulse = 2.5 + Math.sin(now * 4) * 1.2;
  ctx.fillStyle = '#5effa1';
  ctx.beginPath();
  ctx.arc(mx + game.exit.x * cell, my + game.exit.y * cell, Math.max(4, cell * 0.42) + pulse * 0.4, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#06281a';
  ctx.font = `900 ${Math.max(9, cell * 0.7)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('⇪', mx + game.exit.x * cell, my + game.exit.y * cell + cell * 0.26);
  for (const k of game.keys) {
    if (k.taken || !explored[k.ty * size + k.tx]) continue;
    ctx.fillStyle = '#ffd75e';
    ctx.beginPath(); ctx.arc(mx + k.x * cell, my + k.y * cell, Math.max(3, cell * 0.3), 0, 7); ctx.fill();
  }
  for (const w of game.wardens) {
    const near = Math.hypot(w.x - game.player.x, w.y - game.player.y) < lanternRadius(game.player.oil, game.player.lit);
    if (!near && w.state !== 'chase') continue;
    ctx.fillStyle = '#ff5a4e';
    ctx.beginPath(); ctx.arc(mx + w.x * cell, my + w.y * cell, Math.max(3.5, cell * 0.34), 0, 7); ctx.fill();
  }
  // Player arrow.
  const px = mx + game.player.x * cell, py = my + game.player.y * cell;
  ctx.fillStyle = '#fff3cf';
  ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(px, py, Math.max(4.5, cell * 0.4), 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#aebadd';
  ctx.font = '600 12.5px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('● you   ● exit   ● key   ● warden', x0 + 14, my + mapSize + 20);
}

function drawMessage(ctx, W, H, game) {
  ctx.font = '700 21px Georgia, serif';
  const w = ctx.measureText(game.message).width + 44;
  panel(ctx, W / 2 - w / 2, H - 104, w, 44, 0.82);
  ctx.fillStyle = '#ffe9bd';
  ctx.textAlign = 'center';
  ctx.fillText(game.message, W / 2, H - 75);
  ctx.textAlign = 'left';
}

function drawTitle(ctx, W, H, game, now) {
  const grad = ctx.createLinearGradient(0, 0, W * 0.62, 0);
  grad.addColorStop(0, 'rgba(4,6,14,0.92)');
  grad.addColorStop(0.75, 'rgba(4,6,14,0.72)');
  grad.addColorStop(1, 'rgba(4,6,14,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffb347';
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillText('🪔  A LIVING MAZE · THREE DEPTHS · ONE FLAME', 64, 92);
  ctx.fillStyle = '#fff3cf';
  ctx.font = '900 76px Georgia, serif';
  ctx.shadowColor = 'rgba(255,170,70,0.55)'; ctx.shadowBlur = 26;
  ctx.fillText('LANTERN', 60, 168);
  ctx.fillText('FALL', 60, 244);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#d7def5';
  ctx.font = 'italic 600 20px Georgia, serif';
  ctx.fillText('Your light is your sight — and your scent.', 64, 288);
  ctx.font = '500 17.5px system-ui, sans-serif';
  ctx.fillStyle = '#c6d0ee';
  const lines = [
    '🔑  Find 3 brass keys in each depth, then reach the green EXIT.',
    '🪔  Oil burns down: a tall flame sees far, but wardens sense it sooner.',
    '🌑  Space douses the lamp — blind, but the wardens lose your trail.',
    '🧱  The walls slide — first at 9s, then every 25s. Always a way through.',
    '👁  Wardens hunt your last seen tile. Caught = a lantern lost, keys kept.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, 64, 336 + i * 34));
  const btn = startButtonRect(W, H);
  const hoverPulse = 0.9 + Math.sin(now * 3) * 0.1;
  ctx.fillStyle = `rgba(255,150,50,${hoverPulse})`;
  ctx.beginPath(); ctx.roundRect(btn.x, btn.y, btn.w, btn.h, 14); ctx.fill();
  ctx.fillStyle = '#2a1503';
  ctx.font = '900 25px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('▶  ENTER THE MAZE', btn.x + btn.w / 2, btn.y + 38);
  ctx.fillStyle = '#aebadd';
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText('or press Enter · WASD / arrows / mouse to move', btn.x + btn.w / 2, btn.y + btn.h + 28);
  ctx.textAlign = 'left';
  void game;
}

function drawClear(ctx, W, H, game) {
  ctx.fillStyle = 'rgba(4,10,8,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 270, H / 2 - 150, 540, 300, 0.92);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#5effa1';
  ctx.font = '900 44px Georgia, serif';
  ctx.fillText(`DEPTH ${game.lastClear.depth + 1} ESCAPED`, W / 2, H / 2 - 84);
  ctx.fillStyle = '#f2f5ff';
  ctx.font = '600 21px system-ui, sans-serif';
  ctx.fillText(`Time ${fmtTime(game.lastClear.time)}   ·   Oil bonus +${game.lastClear.oilBonus}   ·   Speed bonus +${game.lastClear.timeBonus}`, W / 2, H / 2 - 34);
  ctx.fillStyle = '#ffd98a';
  ctx.font = '800 30px system-ui, sans-serif';
  ctx.fillText(`+${game.lastClear.gained}   ·   SCORE ${game.score}`, W / 2, H / 2 + 22);
  ctx.fillStyle = '#c6d0ee';
  ctx.font = 'italic 600 19px Georgia, serif';
  ctx.fillText(`Descending to ${DEPTHS[game.depth + 1].name}…`, W / 2, H / 2 + 78);
  ctx.textAlign = 'left';
}

function drawEnd(ctx, W, H, game, won) {
  ctx.fillStyle = won ? 'rgba(4,14,10,0.6)' : 'rgba(14,4,6,0.66)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 300, H / 2 - 210, 600, 420, 0.94);
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#5effa1' : '#ff8a7a';
  ctx.font = '900 52px Georgia, serif';
  ctx.fillText(won ? 'YOU ESCAPED' : 'THE FLAME DIES', W / 2, H / 2 - 128);
  ctx.fillStyle = '#d7def5';
  ctx.font = 'italic 600 20px Georgia, serif';
  ctx.fillText(won ? 'Dawn, and the maze lets go of your name.' : 'The wardens hang your lantern with the others.', W / 2, H / 2 - 88);
  ctx.fillStyle = '#ffd98a';
  ctx.font = '900 64px system-ui, sans-serif';
  ctx.fillText(String(game.score), W / 2, H / 2 - 8);
  ctx.fillStyle = '#aebadd';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText('FINAL SCORE', W / 2, H / 2 + 22);
  ctx.fillStyle = '#f2f5ff';
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillText(`⏱ Time ${fmtTime(game.time)}    🔑 Keys ${game.keysTotal}    👁 Caught ${game.caught}×    🪔 Lanterns left ${Math.max(0, game.lives)}`, W / 2, H / 2 + 72);
  const rank = !won ? 'Rank: Warden-bait'
    : game.score >= 5200 ? 'Rank: S — Keeper of the Flame'
    : game.score >= 4200 ? 'Rank: A — Lantern-bearer'
    : game.score >= 3300 ? 'Rank: B — Maze-runner' : 'Rank: C — Survivor';
  ctx.fillStyle = '#ffd98a';
  ctx.font = '800 22px Georgia, serif';
  ctx.fillText(rank, W / 2, H / 2 + 118);
  ctx.fillStyle = '#c6d0ee';
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText('Press Enter or click to play again', W / 2, H / 2 + 162);
  ctx.textAlign = 'left';
}

function drawPaused(ctx, W, H) {
  ctx.fillStyle = 'rgba(4,6,14,0.62)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff3cf';
  ctx.font = '900 54px Georgia, serif';
  ctx.fillText('PAUSED', W / 2, H / 2 - 10);
  ctx.fillStyle = '#c6d0ee';
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText('The flame waits. Press P to continue.', W / 2, H / 2 + 34);
  ctx.textAlign = 'left';
}
