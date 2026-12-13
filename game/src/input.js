// Keyboard and mouse input. WASD/arrows move, Shift sprints (double oil),
// Space douses or relights the lantern, P pauses, M mutes, R restarts.
// Holding the mouse steers the lantern-bearer toward the pointer instead.

export function createInput(canvas, hooks) {
  const keys = new Set();
  const input = { x: 0, y: 0, sprint: false, pointer: null, pointerDown: false };

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (e.repeat) return;
    keys.add(k);
    if (k === ' ') hooks.onToggleLantern();
    else if (k === 'enter') hooks.onConfirm();
    else if (k === 'p' || k === 'escape') hooks.onPause();
    else if (k === 'm') hooks.onMute();
    else if (k === 'r') hooks.onRestart();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => { keys.clear(); input.pointerDown = false; });

  canvas.addEventListener('pointerdown', (e) => {
    input.pointerDown = true;
    input.pointer = { x: e.clientX, y: e.clientY };
    hooks.onPointer(e.clientX, e.clientY);
  });
  canvas.addEventListener('pointermove', (e) => {
    input.pointer = { x: e.clientX, y: e.clientY };
  });
  window.addEventListener('pointerup', () => { input.pointerDown = false; });

  // Resolve the held keys (or pointer steering) into a move vector each frame.
  input.poll = (steerVector) => {
    let x = 0, y = 0;
    if (keys.has('a') || keys.has('arrowleft')) x -= 1;
    if (keys.has('d') || keys.has('arrowright')) x += 1;
    if (keys.has('w') || keys.has('arrowup')) y -= 1;
    if (keys.has('s') || keys.has('arrowdown')) y += 1;
    if (x === 0 && y === 0 && input.pointerDown && steerVector) {
      x = steerVector.x; y = steerVector.y;
    }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    input.x = x; input.y = y;
    input.sprint = keys.has('shift');
    return input;
  };
  return input;
}
