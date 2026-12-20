// The flight model and nothing else: an arcade envelope where the aircraft goes where its nose
// points, the bank turns it, and energy is honest (climbing costs speed, diving gives it back,
// dragging the stick costs more). step() advances one fixed step and answers what happened as
// bit flags, so the run above it decides what a touchdown or a broken wing means.

import { PLANE } from './config.js';
import { clamp, forwardVector, wrapAngle } from './geo.js';

export const EVENT_GROUND = 1;
export const EVENT_OVERSPEED = 2;
export const EVENT_STRUCTURAL = 4;

export function createAircraft(terrain) {
  const state = {
    position: { x: 0, y: 0, z: 0 },
    yaw: 0,
    pitch: 0,
    roll: 0,
    speed: 0,
    throttle: 0,
    verticalSpeed: 0,
    gLoad: 1,
    stalled: false,
    onGround: true,
    stress: 0,
    airborne: false,
  };

  function reset(x, y, z, yaw) {
    state.position.x = x;
    state.position.y = y;
    state.position.z = z;
    state.yaw = yaw;
    state.pitch = 0;
    state.roll = 0;
    state.speed = 0;
    state.throttle = 0;
    state.verticalSpeed = 0;
    state.gLoad = 1;
    state.stalled = false;
    state.onGround = true;
    state.stress = 0;
    state.airborne = false;
  }

  /** The unit vector the nose points along. */
  function forward() {
    return forwardVector(state.yaw, state.pitch);
  }

  /**
   * One step. `controls` is {pitch, roll, rudder, throttle} with the first three in -1..1 and
   * `throttle` in 0..1 (the lever's new place). Answers EVENT_* flags.
   */
  function step(dt, controls) {
    let events = 0;
    const before = state.position.y;
    const rolling = state.onGround;

    state.throttle = clamp(controls.throttle, 0, 1);

    // How much the wing has to work with: authority grows with speed and dies near the stall.
    const speedFactor = clamp(state.speed / PLANE.cruiseSpeed, 0.3, 1.3);
    const stallFactor = clamp(state.speed / PLANE.stallSpeed, 0, 1);

    state.pitch = clamp(state.pitch + controls.pitch * PLANE.pitchRate * speedFactor * dt, -1.15, 1.15);
    state.roll = wrapAngle(state.roll + controls.roll * PLANE.rollRate * speedFactor * dt);
    state.yaw = wrapAngle(state.yaw + controls.rudder * PLANE.yawRate * speedFactor * dt);

    // A banked wing turns the aircraft: the shallower the bank, the wider the turn. On the wheels
    // there is no bank to turn with, only the rudder steering the nose.
    if (rolling) {
      state.yaw = wrapAngle(state.yaw + controls.rudder * 0.9 * dt);
      state.roll = clamp(state.roll * (1 - 3 * dt), -0.2, 0.2);
      if (state.throttle < 0.05) state.speed = Math.max(0, state.speed - 5.5 * dt);
    } else {
      const bank = clamp(state.roll, -1.25, 1.25);
      const turn = (PLANE.gravity * Math.tan(bank) / Math.max(state.speed, 14)) * PLANE.turnFactor;
      state.yaw = wrapAngle(state.yaw + turn * dt);
    }

    // Energy: thrust in, drag and the climb out.
    const bankNow = Math.abs(state.roll);
    const drag = PLANE.drag * state.speed * state.speed
      + PLANE.inducedDrag * state.speed * state.speed * Math.min(1, Math.abs(controls.pitch) + bankNow * 0.6);
    const climb = PLANE.gravity * Math.sin(state.pitch);
    state.speed = clamp(state.speed + (PLANE.thrust * state.throttle - drag - climb) * dt, 0, PLANE.maxSpeed * 1.08);
    if (state.speed > PLANE.maxSpeed) events |= EVENT_OVERSPEED;

    // Below the stall speed the nose falls and the aircraft sinks, however it is held: except on
    // the wheels, which hold it level, and never past a mushing attitude.
    state.stalled = state.speed < PLANE.stallSpeed;
    if (rolling) state.pitch = clamp(state.pitch, -0.04, 0.3);
    else if (state.stalled) state.pitch = Math.max(-0.5, state.pitch - PLANE.stallDrop * (1 - stallFactor) * dt);

    const flight = forwardVector(state.yaw, state.pitch);
    state.position.x += flight.x * state.speed * dt;
    state.position.z += flight.z * state.speed * dt;
    state.position.y += flight.y * state.speed * dt;
    // Insufficient lift is a sink on top of wherever the nose points.
    const sink = (1 - stallFactor * stallFactor) * 22;
    if (sink > 0) state.position.y -= sink * dt;

    state.verticalSpeed = (state.position.y - before) / dt;

    // Load: the pull's own g plus what the bank holds.
    const pull = Math.abs(controls.pitch) * Math.max(0, state.speed - PLANE.stallSpeed) / 40;
    state.gLoad = 1 / Math.max(0.35, Math.cos(clamp(state.roll, -1.25, 1.25))) + pull;
    if (state.gLoad > PLANE.stressLimit) {
      state.stress = Math.min(100, state.stress + (state.gLoad - PLANE.stressLimit) * PLANE.stressRate * dt);
      if (state.stress >= 100) events |= EVENT_STRUCTURAL;
    }

    const ground = terrain.groundAt(state.position.x, state.position.z);
    if (state.position.y <= ground + 1.8) {
      state.position.y = ground + 1.8;
      state.onGround = true;
      events |= EVENT_GROUND;
    } else {
      state.onGround = false;
      if (state.position.y > ground + 12) state.airborne = true;
    }
    return events;
  }

  return { state, reset, step, forward };
}
