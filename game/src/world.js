// The run above the aircraft: the course of rings, the beacon and its drop zone, the airstrip,
// fuel, score and which phase of a sortie you are in. It owns the rules of the mission and the
// state the HUD reads; the flight model stays in physics.js and the drawing in render/.

import { FUEL, PLANE, TERRAIN } from './config.js';
import { clamp } from './geo.js';
import { sortieFor } from './missions.js';
import { createRandom } from './random.js';

export const PHASE_TAKEOFF = 'takeoff';
export const PHASE_RINGS = 'rings';
export const PHASE_DROP = 'drop';
export const PHASE_RETURN = 'return';
export const PHASE_COMPLETE = 'complete';

const CRATES = 3;

export function createWorld(terrain, seed = 1) {
  const random = createRandom(seed * 7919 + 13);
  const runway = {
    x: TERRAIN.airstrip.x,
    z: TERRAIN.airstrip.z,
    y: TERRAIN.airstrip.y,
    heading: TERRAIN.runway.heading,
    length: TERRAIN.runway.length,
    width: TERRAIN.runway.width,
  };

  // Clouds: fixed banks around the coast, each a few soft puffs.
  const clouds = [];
  for (let i = 0; i < 26; i += 1) {
    const angle = random() * Math.PI * 2;
    const distance = 1100 + random() * 3200;
    const puffs = [];
    const count = 3 + Math.floor(random() * 4);
    for (let p = 0; p < count; p += 1) {
      puffs.push({ dx: (random() - 0.5) * 2.2, dy: (random() - 0.5) * 0.5, r: 0.32 + random() * 0.45 });
    }
    clouds.push({
      position: { x: Math.cos(angle) * distance, y: 190 + random() * 320, z: Math.sin(angle) * distance },
      size: 90 + random() * 130,
      alpha: 0.5 + random() * 0.45,
      puffs,
    });
  }

  const buildings = [
    { x: runway.x - 72, z: runway.z - 46, width: 34, height: 10, depth: 26, color: '#6f6455', roof: '#8a7c68' },
    { x: runway.x + 58, z: runway.z + 48, width: 7, height: 16, depth: 7, color: '#7b7568', roof: '#a09884' },
    { x: runway.x + 62, z: runway.z - 62, width: 15, height: 6, depth: 9, color: '#6b6154', roof: '#8d8069' },
  ];
  const windsock = { x: runway.x - 22, z: runway.z + 78, dx: 0.8, dz: 0.6 };

  const state = {
    time: 0,
    sortie: 0,
    sortieTime: 0,
    score: 0,
    ringsPassed: 0,
    rings: [],
    nextRing: 0,
    beacon: { active: false, x: 0, z: 0, y: 0, radius: 30, dropped: false },
    phase: PHASE_TAKEOFF,
    fuel: FUEL.capacity,
    engine: true,
    crates: CRATES,
    message: '',
    messageUntil: 0,
    briefing: '',
    briefingUntil: 0,
    best: 0,
    landed: false,
    crashed: false,
    crashReason: '',
    dropDistance: Infinity,
    lastLanding: null,
  };

  function say(text, seconds = 4) {
    state.message = text;
    state.messageUntil = state.time + seconds;
  }

  /** Put the aircraft on the threshold of the strip, ready for a takeoff. */
  function resetRun(aircraft) {
    state.time = 0;
    state.sortie = 0;
    state.sortieTime = 0;
    state.score = 0;
    state.ringsPassed = 0;
    state.rings = [];
    state.nextRing = 0;
    state.beacon.active = false;
    state.phase = PHASE_TAKEOFF;
    state.fuel = FUEL.capacity;
    state.engine = true;
    state.crates = CRATES;
    state.landed = false;
    state.crashed = false;
    state.crashReason = '';
    state.message = '';
    const along = { x: Math.sin(runway.heading), z: Math.cos(runway.heading) };
    aircraft.reset(runway.x - along.x * (runway.length / 2 - 12), runway.y + 1.8, runway.z - along.z * (runway.length / 2 - 12), runway.heading);
    beginBriefing(0);
  }

  function beginBriefing(index) {
    const sortie = sortieFor(index);
    state.briefing = `SORTIE ${index + 1} - ${sortie.name.toUpperCase()}: ${sortie.brief}`;
    state.briefingUntil = state.time + 7;
  }

  /** Lay a new course of rings out from where the aircraft is, then the beacon past them. */
  function buildCourse(aircraft) {
    const sortie = sortieFor(state.sortie);
    const course = createRandom(seed * 31 + state.sortie * 977);
    let x = aircraft.state.position.x;
    let z = aircraft.state.position.z;
    let heading = aircraft.state.yaw;
    let altitude = Math.max(aircraft.state.position.y, terrain.heightAt(x, z) + 80);
    const rings = [];
    for (let i = 0; i < sortie.ringCount; i += 1) {
      heading += (course() - 0.5) * 2 * sortie.turn * 1.6;
      const spacing = sortie.ringSpacing;
      x = clamp(x + Math.sin(heading) * spacing, -3300, 3300);
      z = clamp(z + Math.cos(heading) * spacing, -3300, 3300);
      const ground = terrain.heightAt(x, z);
      altitude = clamp(altitude + (course() - 0.5) * 26, ground + 42, ground + 230);
      rings.push({
        x,
        y: altitude,
        z,
        radius: sortie.ringRadius,
        side: { x: Math.cos(heading), z: -Math.sin(heading) },
        heading,
        passed: false,
      });
    }
    state.rings = rings;
    state.nextRing = 0;
    const last = rings[rings.length - 1] ?? { x, z, heading };
    let bx = clamp(last.x + Math.sin(last.heading) * 330, -3400, 3400);
    let bz = clamp(last.z + Math.cos(last.heading) * 330, -3400, 3400);
    // The beacon stands on land: the nearest dry ground within reach, if it landed on water.
    if (terrain.heightAt(bx, bz) < 4) {
      search: for (let reach = 100; reach <= 3000; reach += 100) {
        for (let k = 0; k < 12; k += 1) {
          const angle = (k / 12) * Math.PI * 2;
          const px = clamp(bx + Math.cos(angle) * reach, -3400, 3400);
          const pz = clamp(bz + Math.sin(angle) * reach, -3400, 3400);
          if (terrain.heightAt(px, pz) >= 4) {
            bx = px;
            bz = pz;
            break search;
          }
        }
      }
    }
    state.beacon.active = true;
    state.beacon.x = bx;
    state.beacon.z = bz;
    state.beacon.y = Math.max(0, terrain.heightAt(bx, bz));
    state.beacon.radius = sortie.dropRadius;
    state.beacon.dropped = false;
    state.phase = PHASE_RINGS;
    state.crates = CRATES;
  }

  /** True when the aircraft's footprint is over the strip. */
  function overRunway(aircraft) {
    const along = { x: Math.sin(runway.heading), z: Math.cos(runway.heading) };
    const dx = aircraft.state.position.x - runway.x;
    const dz = aircraft.state.position.z - runway.z;
    const alongDistance = dx * along.x + dz * along.z;
    const acrossDistance = -dx * along.z + dz * along.x;
    return Math.abs(alongDistance) < runway.length / 2 + 4 && Math.abs(acrossDistance) < runway.width / 2 + 3;
  }

  /**
   * Advance the run one step. `controls` is {drop}: a press of the drop key this step. Answers
   * {ring, dropped, landed, crashed, sortieDone} flags for the caller to react to.
   */
  function update(dt, aircraft, controls) {
    const result = { ring: false, dropped: false, landed: false, crashed: false, sortieDone: false };
    if (state.crashed) return result;
    state.time += dt;
    state.sortieTime += dt;

    // Off the strip and climbing: lay the course out from where the aircraft now is.
    if (state.phase === PHASE_TAKEOFF && aircraft.state.airborne && !aircraft.state.onGround) {
      buildCourse(aircraft);
      say('COURSE SET - follow the markers', 4);
    }

    // Fuel: the engine burns with the lever, and dies when the tank is dry.
    if (state.engine) {
      state.fuel = Math.max(0, state.fuel - (FUEL.idleBurn + FUEL.throttleBurn * aircraft.state.throttle) * dt);
      if (state.fuel <= 0) {
        state.engine = false;
        say('ENGINE OUT - glide to the strip', 6);
      }
    }

    // Markers: fly through a ring's circle and it is taken.
    if (state.phase === PHASE_RINGS && state.nextRing < state.rings.length) {
      const ring = state.rings[state.nextRing];
      const p = aircraft.state.position;
      if (Math.hypot(p.x - ring.x, p.y - ring.y, p.z - ring.z) < ring.radius) {
        ring.passed = true;
        state.nextRing += 1;
        state.ringsPassed += 1;
        state.score += 100;
        result.ring = true;
        if (state.nextRing >= state.rings.length) {
          state.phase = PHASE_DROP;
          say('COURSE CLEAR - drop the crate on the beacon', 5);
        }
      }
    }

    // The drop: a crate released near the beacon counts, and the closer the better.
    if (state.phase === PHASE_DROP && controls.drop && state.crates > 0) {
      state.crates -= 1;
      const distance = Math.hypot(aircraft.state.position.x - state.beacon.x, aircraft.state.position.z - state.beacon.z);
      state.dropDistance = distance;
      result.dropped = true;
      if (distance < state.beacon.radius * 3) {
        const accuracy = clamp(1 - distance / (state.beacon.radius * 3), 0, 1);
        state.score += Math.round(140 + 160 * accuracy);
        state.beacon.dropped = true;
        state.phase = PHASE_RETURN;
        say(`CRATE DOWN ${Math.round(distance)} m FROM THE MARK - fly it home`, 6);
      } else {
        say(`WIDE BY ${Math.round(distance)} m - ${state.crates} crate${state.crates === 1 ? '' : 's'} left`, 5);
        if (state.crates === 0) {
          state.phase = PHASE_RETURN;
          say('NO CRATES LEFT - fly it home', 5);
        }
      }
    }

    // Ground contact: on the strip, slow and level, it is a landing; anywhere else it is a crash.
    const flying = state.phase === PHASE_RINGS || state.phase === PHASE_DROP || state.phase === PHASE_RETURN;
    if (flying && aircraft.state.onGround && aircraft.state.airborne) {
      const speed = aircraft.state.speed;
      const sink = Math.abs(aircraft.state.verticalSpeed);
      if (overRunway(aircraft) && speed < PLANE.landingSpeed && sink < PLANE.landingSink) {
        const quality = clamp(1 - (speed / PLANE.landingSpeed) * 0.5 - (sink / PLANE.landingSink) * 0.5, 0, 1);
        state.score += Math.round(120 + 220 * quality);
        state.landed = true;
        state.lastLanding = { speed, sink, quality };
        state.phase = PHASE_COMPLETE;
        state.fuel = Math.min(FUEL.capacity, state.fuel + FUEL.refuel);
        result.landed = true;
        result.sortieDone = true;
        say(`TOUCHDOWN - ${Math.round(speed * 1.94)} kt, ${quality > 0.65 ? 'a greaser' : 'firm but down'}`, 6);
      } else {
        state.crashed = true;
        state.crashReason = overRunway(aircraft)
          ? speed >= PLANE.landingSpeed ? 'too fast for the strip' : 'slammed into the strip'
          : terrain.isWater(aircraft.state.position.x, aircraft.state.position.z) ? 'ditched in the sea' : 'flew into the ground';
        result.crashed = true;
      }
    }
    return result;
  }

  /** Begin the next sortie: keep the aircraft flying, reset the job and refuel. */
  function nextSortie(aircraft) {
    state.sortie += 1;
    state.sortieTime = 0;
    state.landed = false;
    state.fuel = Math.min(FUEL.capacity, state.fuel + FUEL.refuel);
    state.engine = state.fuel > 0;
    // Back on the wheels: the next touchdown only counts once she has climbed away again.
    aircraft.state.airborne = false;
    state.phase = PHASE_TAKEOFF;
    buildCourse(aircraft);
    state.phase = PHASE_RINGS;
    beginBriefing(state.sortie);
  }

  return {
    state,
    runway,
    clouds,
    buildings,
    windsock,
    resetRun: (aircraft) => {
      resetRun(aircraft);
    },
    update,
    nextSortie,
    buildCourse,
    overRunway,
    say,
  };
}



