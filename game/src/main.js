// LANTERNFALL entry point: canvas setup, the fixed-step game loop, event
// sounds, pointer steering, and the ?shot= screenshot poses.

import { createGame, startRun, update, toggleLantern } from './world.js';
import { draw, spawnParticles, startButtonRect, cameraFor } from './render.js';
import { createInput } from './input.js';
import { ensureAudio, playEvent, heartbeat, toggleMute } from './audio.js';
import { makeShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 1;
const shot = params.get('shot');

let W = 1280, H = 800;
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

if (shot) {
  const game = makeShot(shot, seed);
  const renderShot = () => draw(ctx, W, H, game, 12.5, 0);
  renderShot();
  window.addEventListener('resize', renderShot);
  status.textContent = `LANTERNFALL screenshot pose ${shot}`;
} else {
  const game = createGame(seed);
  let last = performance.now();
  let announced = '';

  const confirm = () => {
    ensureAudio();
    if (game.state === 'title' || game.state === 'over' || game.state === 'win') {
      startRun(game);
    } else if (game.state === 'clear') {
      game.clearT = Math.min(game.clearT, 0.01);
    }
  };
  const input = createInput(canvas, {
    onToggleLantern: () => { ensureAudio(); toggleLantern(game); },
    onConfirm: confirm,
    onPause: () => { if (game.state === 'play') game.paused = !game.paused; },
    onMute: () => toggleMute(),
    onRestart: () => { ensureAudio(); startRun(game); },
    onPointer: (x, y) => {
      ensureAudio();
      if (game.state === 'title') {
        const b = startButtonRect(W, H);
        if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) confirm();
      } else if (game.state === 'over' || game.state === 'win') {
        confirm();
      }
    },
  });

  function frame(nowMs) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (nowMs - last) / 1000);
    last = nowMs;
    // Pointer steering: hold the mouse and the bearer walks toward it.
    let steer = null;
    if (input.pointerDown && input.pointer && game.state === 'play') {
      const cam = cameraFor(game, W, H);
      const wx = (input.pointer.x - cam.ox) / cam.tile;
      const wy = (input.pointer.y - cam.oy) / cam.tile;
      const dx = wx - game.player.x, dy = wy - game.player.y;
      const len = Math.hypot(dx, dy);
      if (len > 0.35) steer = { x: dx / len, y: dy / len };
    }
    const move = input.poll(steer);
    // Fixed substeps keep collision stable at any refresh rate.
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    for (let i = 0; i < steps; i++) {
      update(game, dt / steps, move);
      spawnParticles(game.events, game);
      for (const e of game.events) playEvent(e.type);
    }
    const nearest = Math.min(...game.wardens.map((w) =>
      Math.hypot(w.x - game.player.x, w.y - game.player.y)), 99);
    heartbeat(dt, nearest, game.state === 'play' && !game.paused);
    draw(ctx, W, H, game, nowMs / 1000, dt);
    const line = `${game.state} depth ${game.depth + 1} score ${game.score}`;
    if (line !== announced) { announced = line; status.textContent = `LANTERNFALL: ${line}`; }
  }
  requestAnimationFrame(frame);
}
