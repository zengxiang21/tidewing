// The screenshot scenes behind ?shot=name: each one puts the world into a real state of the game
// (the same rings, the same instruments, the same rules) and lets the loop paint it, so what the
// camera saves is a render of the game's own code, never a mock-up. ?shot=title, course, cockpit
// or approach; any other name is the title.

import { PHASE_DROP, PHASE_RETURN, PHASE_RINGS } from './world.js';
import { CAMERA_CHASE, CAMERA_COCKPIT } from './render/camera.js';
import { STEP } from './config.js';

/** Put the aircraft at a place and attitude, flying. */
function place(aircraft, x, y, z, yaw, pitch, roll, speed, throttle) {
  const plane = aircraft.state;
  plane.position.x = x;
  plane.position.y = y;
  plane.position.z = z;
  plane.yaw = yaw;
  plane.pitch = pitch;
  plane.roll = roll;
  plane.speed = speed;
  plane.throttle = throttle;
  plane.onGround = false;
  plane.airborne = true;
  plane.stalled = false;
  plane.stress = 12;
  plane.gLoad = 1.4;
}

/** Line the aircraft up 150 m short of a ring, on its heading, a touch below its centre. */
function lineUpOnRing(aircraft, world, index) {
  const ring = world.state.rings[index];
  const back = 165;
  place(
    aircraft,
    ring.x - Math.sin(ring.heading) * back,
    ring.y - 7,
    ring.z - Math.cos(ring.heading) * back,
    ring.heading,
    0.04,
    0.12,
    58,
    0.72,
  );
  for (let i = 0; i < index; i += 1) world.state.rings[i].passed = true;
  world.state.nextRing = index;
  world.state.phase = PHASE_RINGS;
  world.state.ringsPassed = index;
  world.state.score = index * 100 + 40;
}

/**
 * The ring the shots line up on: the one over the most interesting ground (coast or hills,
 * neither open sea nor the flat shelf), preferring the middle of the course.
 */
function pickScenicRing(world, terrain) {
  let best = Math.min(2, world.state.rings.length - 1);
  let bestScore = -Infinity;
  for (let i = 0; i < world.state.rings.length; i += 1) {
    const ring = world.state.rings[i];
    const ground = terrain.heightAt(ring.x, ring.z);
    const coast = ground > 2 && ground < 150 ? 40 : 0;
    const height = Math.abs(ring.y - ground) < 160 ? 20 : 0;
    const middle = -Math.abs(i - 2) * 6;
    const score = coast + height + middle;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

export function stageShot(name, { aircraft, world, camera, terrain }) {
  world.resetRun(aircraft);
  camera.setMode(CAMERA_CHASE);

  if (name === 'course' || name === 'cockpit') {
    world.buildCourse(aircraft);
    lineUpOnRing(aircraft, world, pickScenicRing(world, terrain));
    // A little time on the clock and the tank, as a real flight would have.
    world.state.time = 74;
    world.state.sortieTime = 74;
    world.state.fuel = 68;
    world.state.briefing = '';
    world.state.message = '';
    if (name === 'cockpit') camera.setMode(CAMERA_COCKPIT);
    camera.snap(aircraft);
    camera.update(aircraft, STEP, terrain);
    return 'play';
  }

  if (name === 'approach') {
    world.buildCourse(aircraft);
    const runway = world.runway;
    const along = { x: Math.sin(runway.heading), z: Math.cos(runway.heading) };
    place(
      aircraft,
      runway.x - along.x * 460,
      62,
      runway.z - along.z * 460,
      runway.heading,
      -0.09,
      -0.1,
      36,
      0.3,
    );
    world.state.phase = PHASE_RETURN;
    world.state.nextRing = world.state.rings.length;
    for (const ring of world.state.rings) ring.passed = true;
    world.state.beacon.active = false;
    world.state.time = 191;
    world.state.sortieTime = 191;
    world.state.fuel = 41;
    world.state.score = 710;
    world.state.crates = 1;
    world.state.briefing = '';
    world.state.message = 'CLEARED TO LAND - WATCH YOUR SINK RATE';
    world.state.messageUntil = 999;
    camera.snap(aircraft);
    camera.update(aircraft, STEP, terrain);
    return 'play';
  }

  // The title: parked at the threshold, engine idling, the strip ahead.
  const runway = world.runway;
  const along = { x: Math.sin(runway.heading), z: Math.cos(runway.heading) };
  const plane = aircraft.state;
  plane.position.x = runway.x - along.x * (runway.length / 2 - 14);
  plane.position.y = runway.y + 1.8;
  plane.position.z = runway.z - along.z * (runway.length / 2 - 14);
  plane.yaw = runway.heading;
  plane.pitch = 0;
  plane.roll = 0;
  plane.speed = 0;
  plane.throttle = 0.08;
  plane.onGround = true;
  plane.airborne = false;
  camera.snap(aircraft);
  camera.update(aircraft, STEP, terrain);
  return 'title';
}

export { PHASE_DROP };

