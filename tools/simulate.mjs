// A headless flight of Tidewing's own rules (no browser, no drawing): an autopilot takes off,
// threads the markers, drops the crate and lands, and the run's phases and score are printed.
// It is the fast way to check a change to the flight model or the mission rules.
//
//   node tools/simulate.mjs [seed]

import { STEP } from '../game/src/config.js';
import { clamp, wrapAngle } from '../game/src/geo.js';
import { createAircraft } from '../game/src/physics.js';
import { createTerrain } from '../game/src/terrain.js';
import { createWorld, PHASE_COMPLETE, PHASE_DROP, PHASE_RINGS, PHASE_RETURN } from '../game/src/world.js';

const seed = Number(process.argv[2] ?? 7);
const terrain = createTerrain(seed);
const aircraft = createAircraft(terrain);
const world = createWorld(terrain, seed);
world.resetRun(aircraft);

const seen = [];
let dropped = false;
let steps = 0;
const maxSteps = 60 * 60 * 8;

/** Turn toward a point, climb toward its height, and hold a throttle. */
function steer(target, altitude, throttle) {
  const plane = aircraft.state;
  const dx = target.x - plane.position.x;
  const dz = target.z - plane.position.z;
  const wanted = Math.atan2(dx, dz);
  const error = wrapAngle(wanted - plane.yaw);
  const roll = clamp(error * 2.2 - plane.roll * 0.9, -1, 1);
  const climb = clamp((altitude - plane.position.y) * 0.05, -0.6, 0.6);
  const pitch = clamp(climb - plane.pitch * 0.4, -1, 1);
  return { pitch, roll, rudder: clamp(error * 1.5, -1, 1), throttle };
}

while (steps < maxSteps) {
  steps += 1;
  const plane = aircraft.state;
  const state = world.state;
  let controls;
  let drop = false;

  if (state.phase === PHASE_COMPLETE) break;
  if (state.phase === PHASE_RINGS) {
    const ring = state.rings[state.nextRing];
    controls = steer(ring, ring.y, 0.9);
  } else if (state.phase === PHASE_DROP) {
    controls = steer(state.beacon, state.beacon.y + 80, 0.7);
    if (Math.hypot(plane.position.x - state.beacon.x, plane.position.z - state.beacon.z) < state.beacon.radius) drop = true;
  } else if (state.phase === PHASE_RETURN) {
    const distance = Math.hypot(world.runway.x - plane.position.x, world.runway.z - plane.position.z);
    const height = world.runway.y + Math.max(9, Math.min(110, distance * 0.11));
    controls = steer(world.runway, height, distance < 320 ? 0.22 : 0.65);
    if (distance < 170) {
      // Over the numbers: hold it off, feel for the ground.
      controls.pitch = clamp(-0.05 - plane.verticalSpeed * 0.06, -0.25, 0.08);
    }
  } else {
    // The takeoff roll: hold the centreline and let the speed build before rotating.
    controls = { pitch: plane.speed > 32 ? 0.35 : 0, roll: 0, rudder: 0, throttle: 1 };
  }

  aircraft.step(STEP, controls);
  const result = world.update(STEP, aircraft, { drop });
  if (result.ring) seen.push(`ring ${state.ringsPassed} at ${Math.round(plane.position.y)} m`);
  if (result.dropped) seen.push(`crate at ${Math.round(state.dropDistance)} m`);
  if (result.landed) seen.push(`landed at ${Math.round(plane.speed * 1.94)} kt after ${Math.round(state.time)} s`);
  if (result.crashed) {
    seen.push(`crashed: ${state.crashReason} at (${Math.round(plane.position.x)}, ${Math.round(plane.position.y)}, ${Math.round(plane.position.z)})`);
    break;
  }
}

console.log(seen.join('\n'));
console.log({
  phase: world.state.phase,
  score: world.state.score,
  rings: world.state.ringsPassed,
  crashes: world.state.crashed,
  landed: world.state.landed,
  seconds: Math.round(world.state.time),
  fuel: Math.round(world.state.fuel),
});

// ---- the landing rule, on its own: a gentle touchdown on the strip is a landing, a fast one a crash ----
function landingCase(speed, sink) {
  const plane = aircraft.state;
  plane.position.x = world.runway.x;
  plane.position.z = world.runway.z;
  plane.position.y = world.runway.y + 1.8;
  plane.speed = speed;
  plane.verticalSpeed = -sink;
  plane.onGround = true;
  plane.airborne = true;
  world.state.phase = PHASE_RETURN;
  world.state.crashed = false;
  world.state.landed = false;
  const result = world.update(STEP, aircraft, { drop: false });
  return { speed, sink, landed: result.landed, crashed: result.crashed, reason: world.state.crashReason };
}
console.log('landing rule:', [
  landingCase(28, 1.5),
  landingCase(40, 1.5),
  landingCase(20, 5),
]);
