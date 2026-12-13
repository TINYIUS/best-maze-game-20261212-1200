// Keyboard and mouse input. Held movement keys are polled each step; discrete presses and
// clicks are queued as action names for main.js to dispatch ('hint', 'break', 'pause', ...).
// Mouse clicks arrive in stage coordinates (the renderer owns the letterbox transform).

const MOVE_KEYS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};

const ACTION_KEYS = {
  KeyH: 'hint',
  Space: 'dash',
  ShiftLeft: 'dash',
  ShiftRight: 'dash',
  KeyB: 'break',
  KeyP: 'pause',
  Escape: 'pause',
  KeyR: 'restart',
  KeyM: 'mute',
  Enter: 'confirm',
};

/** Attach listeners to the canvas/window. toStage converts client pixels to stage coords. */
export function createInput(canvas, toStage) {
  const held = new Set();
  const actions = [];
  const clicks = [];

  window.addEventListener('keydown', (event) => {
    if (MOVE_KEYS[event.code] || event.code === 'Space') event.preventDefault();
    if (MOVE_KEYS[event.code]) held.add(event.code);
    const action = ACTION_KEYS[event.code];
    if (action && !event.repeat) actions.push(action);
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => held.clear());
  canvas.addEventListener('pointerdown', (event) => {
    const point = toStage(event.clientX, event.clientY);
    if (point) clicks.push(point);
  });

  return {
    /** Current movement vector from held keys (not normalised; the world normalises). */
    movement() {
      let moveX = 0;
      let moveY = 0;
      for (const code of held) {
        const [dx, dy] = MOVE_KEYS[code];
        moveX += dx;
        moveY += dy;
      }
      return { moveX, moveY };
    },
    /** Drain queued discrete actions. */
    takeActions() {
      return actions.splice(0, actions.length);
    },
    /** Drain queued clicks, each { x, y } in stage coordinates. */
    takeClicks() {
      return clicks.splice(0, clicks.length);
    },
  };
}
