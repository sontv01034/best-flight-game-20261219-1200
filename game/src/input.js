// input.js — keyboard and mouse flight controls.
// Arrows/WASD fly, Shift/Ctrl (or +/-) work the throttle, the mouse steers
// when held, the wheel trims throttle. One-shot keys are queued as actions.

export function createInput(canvas) {
  const held = new Set();
  const actions = [];
  const mouse = { down: false, x: 0.5, y: 0.5, wheel: 0 };

  const GAME_KEYS = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyG', 'KeyF', 'KeyC', 'KeyP',
    'KeyR', 'KeyM', 'KeyT', 'KeyB', 'Digit1', 'Digit2', 'Digit3', 'Digit4',
    'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'Equal', 'Minus', 'Escape', 'Enter',
  ]);

  window.addEventListener('keydown', (event) => {
    if (GAME_KEYS.has(event.code)) event.preventDefault();
    if (event.repeat) return;
    held.add(event.code);
    actions.push(event.code);
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => held.clear());

  canvas.addEventListener('pointerdown', (event) => {
    mouse.down = true;
    updateMouse(event);
    actions.push('PointerDown');
  });
  window.addEventListener('pointerup', () => { mouse.down = false; });
  canvas.addEventListener('pointermove', updateMouse);
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    mouse.wheel += event.deltaY < 0 ? 1 : -1;
  }, { passive: false });

  function updateMouse(event) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = (event.clientX - rect.left) / rect.width;
    mouse.y = (event.clientY - rect.top) / rect.height;
  }

  // Continuous controls for this frame, each in -1..1.
  function readControls() {
    let pitch = 0, roll = 0, throttleDelta = 0;
    if (held.has('ArrowUp') || held.has('KeyW')) pitch += 1;    // climb
    if (held.has('ArrowDown') || held.has('KeyS')) pitch -= 1;  // dive
    if (held.has('ArrowLeft') || held.has('KeyA')) roll -= 1;
    if (held.has('ArrowRight') || held.has('KeyD')) roll += 1;
    if (held.has('ShiftLeft') || held.has('ShiftRight') || held.has('Equal')) throttleDelta += 1;
    if (held.has('ControlLeft') || held.has('ControlRight') || held.has('Minus')) throttleDelta -= 1;
    if (mouse.down) {
      // Hold and steer: pointer offset from centre is the stick deflection.
      roll += clamp((mouse.x - 0.5) * 2.6, -1, 1);
      pitch += clamp((0.5 - mouse.y) * 2.6, -1, 1);
    }
    if (mouse.wheel !== 0) {
      throttleDelta += clamp(mouse.wheel, -1, 1) * 1.6;
      mouse.wheel = 0;
    }
    return {
      pitch: clamp(pitch, -1, 1),
      roll: clamp(roll, -1, 1),
      throttleDelta: clamp(throttleDelta, -1.6, 1.6),
      brake: held.has('KeyB') || held.has('Space'),
    };
  }

  function drainActions() {
    return actions.splice(0, actions.length);
  }

  // Test/demo hook: pretend a key was pressed (used by the self-test).
  function press(code) {
    held.add(code);
    actions.push(code);
  }
  function release(code) {
    held.delete(code);
  }

  return { readControls, drainActions, press, release, held };
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export const CONTROL_HELP = [
  ['↑ / W', 'climb'], ['↓ / S', 'dive'], ['← → / A D', 'bank & turn'],
  ['Shift / Ctrl', 'throttle'], ['Mouse hold', 'steer'], ['Wheel', 'throttle trim'],
  ['G', 'gear'], ['F', 'flaps'], ['Space', 'drop cargo / brake'],
  ['C', 'cockpit / chase'], ['T', 'autopilot'], ['P', 'pause'], ['R', 'restart'],
];
