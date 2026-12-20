// Keyboard and mouse input, read once a frame. Held keys make a stick (pitch and roll), a
// throttle nudge and a rudder; one-shot presses (start, pause, drop, camera) are queued as bit
// flags and taken once by the loop, so a press between two frames is never lost or counted
// twice. Holding the right mouse button steers too: the pointer's offset from the window's
// centre is the stick, which is what makes the game playable with a mouse alone.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_DROP = 4;
export const ACTION_CAMERA = 8;

const PITCH_DOWN = new Set(['KeyW', 'ArrowUp']);
const PITCH_UP = new Set(['KeyS', 'ArrowDown']);
const ROLL_LEFT = new Set(['KeyA', 'ArrowLeft']);
const ROLL_RIGHT = new Set(['KeyD', 'ArrowRight']);
const YAW_LEFT = new Set(['KeyQ']);
const YAW_RIGHT = new Set(['KeyE']);
const THROTTLE_UP = new Set(['ShiftLeft', 'ShiftRight']);
const THROTTLE_DOWN = new Set(['ControlLeft', 'ControlRight']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const CAMERA = new Set(['KeyC']);

export function createInput(target) {
  const held = new Set();
  let actions = 0;
  let throttleNudge = 0;
  let mouse = { x: 0, y: 0, steering: false };

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    held.add(event.code);
    if (CONFIRM.has(event.code)) actions |= ACTION_CONFIRM;
    if (PAUSE.has(event.code)) actions |= ACTION_PAUSE;
    if (CAMERA.has(event.code)) actions |= ACTION_CAMERA;
    if (event.code === 'Space') actions |= ACTION_DROP;
    if (PITCH_DOWN.has(event.code) || PITCH_UP.has(event.code) || ROLL_LEFT.has(event.code) || ROLL_RIGHT.has(event.code)) event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    held.clear();
    mouse.steering = false;
  });

  target.addEventListener('pointermove', (event) => {
    const rect = target.getBoundingClientRect();
    mouse.x = (event.clientX - rect.left) / Math.max(1, rect.width);
    mouse.y = (event.clientY - rect.top) / Math.max(1, rect.height);
  });
  target.addEventListener('pointerdown', (event) => {
    if (event.button === 2) {
      mouse.steering = true;
      const rect = target.getBoundingClientRect();
      mouse.x = (event.clientX - rect.left) / Math.max(1, rect.width);
      mouse.y = (event.clientY - rect.top) / Math.max(1, rect.height);
      event.preventDefault();
    } else if (event.button === 0) {
      actions |= ACTION_CONFIRM | ACTION_DROP;
    }
  });
  window.addEventListener('pointerup', (event) => {
    if (event.button === 2) mouse.steering = false;
  });
  target.addEventListener('contextmenu', (event) => event.preventDefault());
  target.addEventListener('wheel', (event) => {
    throttleNudge += event.deltaY < 0 ? 0.06 : -0.06;
    event.preventDefault();
  }, { passive: false });

  function axis(positive, negative) {
    let value = 0;
    for (const code of positive) if (held.has(code)) value += 1;
    for (const code of negative) if (held.has(code)) value -= 1;
    return value;
  }

  return {
    /** The stick, -1..1 each: pitch is positive pulling back (climbing), roll positive to the right. */
    stick() {
      let pitch = axis(PITCH_UP, PITCH_DOWN);
      let roll = axis(ROLL_RIGHT, ROLL_LEFT);
      if (mouse.steering) {
        const dx = (mouse.x - 0.5) * 2;
        const dy = (mouse.y - 0.5) * 2;
        const dead = 0.1;
        if (Math.abs(dx) > dead) roll += Math.sign(dx) * ((Math.abs(dx) - dead) / (1 - dead));
        if (Math.abs(dy) > dead) pitch += -Math.sign(dy) * ((Math.abs(dy) - dead) / (1 - dead));
      }
      return { pitch: Math.max(-1, Math.min(1, pitch)), roll: Math.max(-1, Math.min(1, roll)) };
    },
    /** The rudder, -1 (left) to 1 (right). */
    rudder() {
      return axis(YAW_RIGHT, YAW_LEFT);
    },
    /** The throttle change asked for since the last read, in 0..1 of the lever's travel. */
    takeThrottle() {
      const keys = axis(THROTTLE_UP, THROTTLE_DOWN) * 0.9 / 60;
      const taken = keys + throttleNudge;
      throttleNudge = 0;
      return taken;
    },
    /** The one-shot presses since the last read, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    mouse,
  };
}
