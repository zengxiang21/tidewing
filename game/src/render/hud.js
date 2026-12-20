// The HUD: the instrument panel and the mission's words. Everything the pilot reads while
// flying - heading, airspeed, altitude, attitude, throttle, fuel, stress, the course and the
// beacon - is drawn here over the world, in the same 1280x720 view. It also draws the screens
// that are not flying: the title, the briefing, the pause, the sortie's end and the crash.

import { FONT, PALETTE, VIEW } from '../config.js';
import { CAMERA_COCKPIT } from './camera.js';
import { clamp, headingDegrees, metresToFeet, metresToKnots, wrapAngle } from '../geo.js';
import { PHASE_COMPLETE, PHASE_DROP, PHASE_RETURN, PHASE_RINGS } from '../world.js';

const W = VIEW.width;
const H = VIEW.height;

function roundedRect(context, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

function panel(context, x, y, width, height, radius = 10) {
  roundedRect(context, x, y, width, height, radius);
  context.fillStyle = PALETTE.panel;
  context.fill();
  context.strokeStyle = PALETTE.panelEdge;
  context.lineWidth = 1;
  context.stroke();
}

function label(context, text, x, y, color = PALETTE.inkDim, font = FONT.label, align = 'left') {
  context.font = font;
  context.fillStyle = color;
  context.textAlign = align;
  context.textBaseline = 'middle';
  context.fillText(text, x, y);
}

/** A vertical tape with tick marks and a value box in the middle: speed and altitude share it. */
function verticalTape(context, x, top, height, value, options) {
  const { perPixel, major, minor, label: name, unit, color, format } = options;
  const mid = top + height / 2;
  panel(context, x, top, 74, height);
  context.save();
  context.beginPath();
  context.rect(x, top, 74, height);
  context.clip();
  const range = (height / 2) * perPixel;
  const first = Math.ceil((value - range) / minor) * minor;
  for (let v = first; v <= value + range; v += minor) {
    const y = mid - (v - value) / perPixel;
    const isMajor = Math.round(v / major) * major === v;
    context.strokeStyle = isMajor ? color : 'rgba(244,234,214,0.35)';
    context.lineWidth = isMajor ? 1.5 : 1;
    context.beginPath();
    context.moveTo(x + 8, y);
    context.lineTo(x + 8 + (isMajor ? 16 : 9), y);
    context.stroke();
    if (isMajor) label(context, format(v), x + 30, y, PALETTE.ink, FONT.label);
  }
  context.restore();
  // The value box and the unit.
  roundedRect(context, x - 6, mid - 17, 86, 34, 6);
  context.fillStyle = 'rgba(8,14,18,0.9)';
  context.fill();
  context.strokeStyle = color;
  context.lineWidth = 1.5;
  context.stroke();
  label(context, format(value), x + 37, mid, PALETTE.ink, FONT.box, 'center');
  label(context, name, x + 37, top - 20, PALETTE.inkDim, FONT.label, 'center');
  label(context, unit, x + 37, top + height + 20, PALETTE.inkDim, FONT.label, 'center');
}

/** The compass ribbon across the top, with the cardinal names and a caret on the heading. */
function headingTape(context, heading) {
  const width = 560;
  const x = W / 2 - width / 2;
  const y = 18;
  const height = 38;
  const perPixel = 3.4;
  panel(context, x, y, width, height, 8);
  context.save();
  context.beginPath();
  context.rect(x, y, width, height);
  context.clip();
  for (let degree = -180; degree <= 540; degree += 5) {
    const delta = wrapAngle(((degree - heading) * Math.PI) / 180) * (180 / Math.PI);
    const px = W / 2 + delta * perPixel;
    if (px < x - 10 || px > x + width + 10) continue;
    const normalised = ((degree % 360) + 360) % 360;
    const isMajor = normalised % 30 === 0;
    context.strokeStyle = isMajor ? PALETTE.ink : 'rgba(244,234,214,0.4)';
    context.lineWidth = isMajor ? 1.5 : 1;
    context.beginPath();
    context.moveTo(px, y + height - (isMajor ? 14 : 8));
    context.lineTo(px, y + height);
    context.stroke();
    if (isMajor) {
      const name = normalised === 0 ? 'N' : normalised === 90 ? 'E' : normalised === 180 ? 'S' : normalised === 270 ? 'W' : String(normalised);
      label(context, name, px, y + 12, PALETTE.ink, FONT.label, 'center');
    }
  }
  context.restore();
  // Caret and the boxed heading.
  context.fillStyle = PALETTE.amber;
  context.beginPath();
  context.moveTo(W / 2, y + height + 2);
  context.lineTo(W / 2 - 6, y + height + 10);
  context.lineTo(W / 2 + 6, y + height + 10);
  context.closePath();
  context.fill();
  const text = String(Math.round(heading)).padStart(3, '0');
  roundedRect(context, W / 2 - 26, y + height + 12, 52, 24, 5);
  context.fillStyle = 'rgba(8,14,18,0.9)';
  context.fill();
  context.strokeStyle = PALETTE.amber;
  context.stroke();
  label(context, text, W / 2, y + height + 24, PALETTE.ink, FONT.hud, 'center');
}

/** The horizon: sky and ground split by the bank, the pitch ladder sliding with the nose. */
function attitude(context, roll, pitch, x, y, width, height) {
  context.save();
  roundedRect(context, x, y, width, height, 10);
  context.clip();
  context.translate(x + width / 2, y + height / 2);
  context.rotate(-roll);
  const offset = pitch * (height / 2) / 0.9;
  const sky = context.createLinearGradient(0, -height * 2, 0, offset);
  sky.addColorStop(0, '#2f6f9f');
  sky.addColorStop(1, '#9fd0e2');
  context.fillStyle = sky;
  context.fillRect(-width, -height * 3 + offset, width * 2, height * 3);
  const ground = context.createLinearGradient(0, offset, 0, height * 2);
  ground.addColorStop(0, '#7d6134');
  ground.addColorStop(1, '#3a2b18');
  context.fillStyle = ground;
  context.fillRect(-width, offset, width * 2, height * 3);
  context.strokeStyle = 'rgba(255,255,255,0.95)';
  context.lineWidth = 2.5;
  context.beginPath();
  context.moveTo(-width, offset);
  context.lineTo(width, offset);
  context.stroke();
  for (let degree = -30; degree <= 30; degree += 10) {
    if (degree === 0) continue;
    const ly = offset - degree * (height / 2) / 0.9;
    const half = degree % 20 === 0 ? 46 : 26;
    context.strokeStyle = 'rgba(255,255,255,0.55)';
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(-half, ly);
    context.lineTo(half, ly);
    context.stroke();
    if (degree % 20 === 0) {
      label(context, String(degree), -half - 14, ly, 'rgba(255,255,255,0.7)', FONT.label, 'right');
      label(context, String(degree), half + 14, ly, 'rgba(255,255,255,0.7)', FONT.label, 'left');
    }
  }
  context.restore();

  roundedRect(context, x, y, width, height, 10);
  context.strokeStyle = PALETTE.panelEdge;
  context.lineWidth = 1;
  context.stroke();

  // The bank scale across the top, and its pointer.
  const cx = x + width / 2;
  for (const degree of [-45, -30, -20, -10, 0, 10, 20, 30, 45]) {
    const px = cx + (degree / 90) * (width / 2 - 24);
    const tall = degree % 30 === 0;
    context.strokeStyle = tall ? 'rgba(244,234,214,0.8)' : 'rgba(244,234,214,0.35)';
    context.lineWidth = tall ? 2 : 1;
    context.beginPath();
    context.moveTo(px, y + 4);
    context.lineTo(px, y + (tall ? 12 : 8));
    context.stroke();
  }
  context.fillStyle = PALETTE.amber;
  context.beginPath();
  const pointer = cx + (clamp(roll, -Math.PI / 2, Math.PI / 2) / (Math.PI / 2)) * (width / 2 - 24);
  context.moveTo(pointer, y + 14);
  context.lineTo(pointer - 5, y + 22);
  context.lineTo(pointer + 5, y + 22);
  context.closePath();
  context.fill();

  // The fixed aircraft marker.
  context.strokeStyle = PALETTE.amber;
  context.lineWidth = 2.5;
  context.beginPath();
  context.moveTo(cx - 34, y + height / 2);
  context.lineTo(cx - 10, y + height / 2);
  context.lineTo(cx - 4, y + height / 2 + 6);
  context.moveTo(cx + 34, y + height / 2);
  context.lineTo(cx + 10, y + height / 2);
  context.lineTo(cx + 4, y + height / 2 + 6);
  context.stroke();
}

/** A labelled bar: throttle, fuel, stress. */
function bar(context, x, y, width, value, color, name, suffix = '%') {
  label(context, name, x, y - 10, PALETTE.inkDim, FONT.label);
  roundedRect(context, x, y, width, 12, 4);
  context.fillStyle = 'rgba(255,255,255,0.09)';
  context.fill();
  roundedRect(context, x, y, Math.max(2, width * clamp(value, 0, 1)), 12, 4);
  context.fillStyle = color;
  context.fill();
  roundedRect(context, x, y, width, 12, 4);
  context.strokeStyle = 'rgba(255,255,255,0.16)';
  context.stroke();
  label(context, `${Math.round(value * 100)}${suffix}`, x + width, y - 10, color, FONT.label, 'right');
}

/** The round scope: the course, the beacon and the strip, turned to the aircraft's heading. */
function radar(context, aircraft, world, x, y, radius) {
  const plane = aircraft.state;
  panel(context, x - radius, y - radius, radius * 2, radius * 2, radius);
  context.save();
  context.beginPath();
  context.arc(x, y, radius - 3, 0, Math.PI * 2);
  context.clip();
  context.strokeStyle = 'rgba(127,216,232,0.16)';
  context.lineWidth = 1;
  for (const ring of [0.4, 0.7, 1]) {
    context.beginPath();
    context.arc(x, y, (radius - 6) * ring, 0, Math.PI * 2);
    context.stroke();
  }
  const range = 3200;
  const plot = (wx, wz, color, size, shape = 'dot') => {
    const dx = wx - plane.position.x;
    const dz = wz - plane.position.z;
    const cos = Math.cos(-plane.yaw);
    const sin = Math.sin(-plane.yaw);
    const rx = (dx * cos - dz * sin) / range * (radius - 8);
    const ry = (dx * sin + dz * cos) / range * (radius - 8);
    if (Math.hypot(rx, ry) > radius - 8) return;
    context.fillStyle = color;
    if (shape === 'bar') {
      context.fillRect(x + rx - 6, y + ry - 1.5, 12, 3);
    } else {
      context.beginPath();
      context.arc(x + rx, y + ry, size, 0, Math.PI * 2);
      context.fill();
    }
  };
  plot(world.runway.x, world.runway.z, '#e8e4d8', 0, 'bar');
  for (let i = 0; i < world.state.rings.length; i += 1) {
    if (world.state.rings[i].passed) continue;
    plot(world.state.rings[i].x, world.state.rings[i].z, i === world.state.nextRing ? PALETTE.ringAhead : 'rgba(255,209,102,0.45)', i === world.state.nextRing ? 3.5 : 2);
  }
  if (world.state.beacon.active) plot(world.state.beacon.x, world.state.beacon.z, PALETTE.beacon, 3.5);
  context.restore();
  // The aircraft at the centre, always pointing up.
  context.fillStyle = PALETTE.ink;
  context.beginPath();
  context.moveTo(x, y - 6);
  context.lineTo(x - 5, y + 5);
  context.lineTo(x, y + 2);
  context.lineTo(x + 5, y + 5);
  context.closePath();
  context.fill();
}

/** A diamond on the next thing to fly to, with its distance, kept on screen when it is not. */
function marker(context, camera, point, text, color) {
  const projected = camera.project(point);
  let x;
  let y;
  let edge = false;
  if (projected === null) return;
  if (projected.x < 40 || projected.x > W - 40 || projected.y < 80 || projected.y > H - 120) {
    x = clamp(projected.x, 40, W - 40);
    y = clamp(projected.y, 80, H - 120);
    edge = true;
  } else {
    x = projected.x;
    y = projected.y;
  }
  context.save();
  context.strokeStyle = color;
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(x, y - 9);
  context.lineTo(x + 9, y);
  context.lineTo(x, y + 9);
  context.lineTo(x - 9, y);
  context.closePath();
  context.stroke();
  if (edge) {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(x, y - 18);
    context.lineTo(x - 5, y - 26);
    context.lineTo(x + 5, y - 26);
    context.closePath();
    context.fill();
  }
  context.restore();
  label(context, text, x + 16, y, color, FONT.hud);
}

/** The objective line and its progress, bottom right. */
function missionPanel(context, world, aircraft) {
  const x = W - 360;
  const y = H - 118;
  panel(context, x, y, 330, 88, 10);
  const state = world.state;
  let objective = 'TAKE OFF AND FLY THE COURSE';
  if (state.phase === PHASE_RINGS) objective = `FLY THE MARKERS  ${state.nextRing}/${state.rings.length}`;
  else if (state.phase === PHASE_DROP) objective = `DROP THE CRATE ON THE BEACON (${state.crates})`;
  else if (state.phase === PHASE_RETURN) objective = 'RETURN TO THE STRIP AND LAND';
  else if (state.phase === PHASE_COMPLETE) objective = 'SORTIE COMPLETE - PRESS SPACE';
  label(context, objective, x + 14, y + 18, PALETTE.amber, FONT.label);
  const target = state.phase === PHASE_DROP ? state.beacon : state.phase === PHASE_RETURN ? world.runway : state.rings[state.nextRing] ?? world.runway;
  const dx = target.x - aircraft.state.position.x;
  const dz = target.z - aircraft.state.position.z;
  const distance = Math.hypot(dx, dz);
  label(context, `${(distance / 1000).toFixed(2)} km`, x + 14, y + 44, PALETTE.ink, FONT.box);
  // A bearing arrow, clockwise from up, relative to the aircraft's nose.
  const bearing = wrapAngle(Math.atan2(dx, dz) - aircraft.state.yaw);
  context.save();
  context.translate(x + 240, y + 46);
  context.rotate(bearing);
  context.fillStyle = PALETTE.cyan;
  context.beginPath();
  context.moveTo(0, -16);
  context.lineTo(-9, 10);
  context.lineTo(0, 4);
  context.lineTo(9, 10);
  context.closePath();
  context.fill();
  context.restore();
  label(context, `SORTIE ${state.sortie + 1}`, x + 260, y + 20, PALETTE.inkDim, FONT.label, 'right');
  label(context, `CRATES ${state.crates}`, x + 260, y + 44, PALETTE.inkDim, FONT.label, 'right');
  if (state.phase === PHASE_RETURN) {
    // The landing gate, in the numbers that decide it: sink rate and speed on the numbers.
    const sink = Math.abs(aircraft.state.verticalSpeed);
    const speed = metresToKnots(aircraft.state.speed);
    const good = sink < 3.2 && speed < 66;
    label(
      context,
      good ? 'ON THE NUMBERS - LAND HER' : `SINK ${sink.toFixed(1)} MAX 3.2  SPEED ${Math.round(speed)} MAX 66`,
      x + 14,
      y + 68,
      good ? PALETTE.green : PALETTE.red,
      FONT.label,
    );
  } else {
    label(context, `FUEL ${Math.round(state.fuel)}%`, x + 150, y + 68, state.fuel < 25 ? PALETTE.red : PALETTE.inkDim, FONT.label, 'right');
  }
  label(context, `HULL ${Math.round(aircraft.state.stress)}%`, x + 316, y + 68, aircraft.state.stress > 60 ? PALETTE.red : PALETTE.inkDim, FONT.label, 'right');
}

function messages(context, world, time) {
  const state = world.state;
  if (state.crashed) return;
  if (state.briefing && time < state.briefingUntil) {
    const width = Math.min(880, state.briefing.length * 8.4 + 40);
    panel(context, W / 2 - width / 2, 96, width, 44, 8);
    label(context, state.briefing, W / 2, 118, PALETTE.ink, FONT.hud, 'center');
  }
  if (state.message && time < state.messageUntil) {
    const width = Math.min(760, state.message.length * 9 + 40);
    panel(context, W / 2 - width / 2, H - 190, width, 40, 8);
    label(context, state.message, W / 2, H - 170, PALETTE.amber, FONT.hud, 'center');
  }
}

export function createHud() {
  /** The flying HUD, over the world. */
  function draw(context, camera, aircraft, world, time) {
    const plane = aircraft.state;
    const heading = headingDegrees(plane.yaw);
    const knots = metresToKnots(plane.speed);
    const feet = metresToFeet(plane.position.y);

    headingTape(context, heading);
    verticalTape(context, 44, 196, 300, knots, {
      perPixel: 0.72,
      major: 20,
      minor: 5,
      label: 'AIRSPEED',
      unit: 'KT',
      color: PALETTE.cyan,
      format: (v) => String(Math.round(v)),
    });
    verticalTape(context, W - 118, 196, 300, feet, {
      perPixel: 2.6,
      major: 200,
      minor: 50,
      label: 'ALTITUDE',
      unit: 'FT',
      color: PALETTE.cyan,
      format: (v) => String(Math.round(v)),
    });

    // In the cockpit the world itself is the attitude: the panel there holds the gauges.
    if (camera.state.mode !== CAMERA_COCKPIT) attitude(context, plane.roll, plane.pitch, W / 2 - 210, H - 168, 420, 118);

    // Engine stack, bottom left.
    panel(context, 34, H - 118, 300, 88, 10);
    bar(context, 50, H - 76, 120, plane.throttle, PALETTE.amber, 'THROTTLE');
    bar(context, 50, H - 44, 120, world.state.fuel / 100, world.state.fuel < 25 ? PALETTE.red : PALETTE.green, 'FUEL');
    bar(context, 200, H - 44, 118, plane.stress / 100, plane.stress > 60 ? PALETTE.red : PALETTE.cyan, 'STRESS');
    label(context, `${plane.gLoad.toFixed(1)} G`, 200, H - 76, PALETTE.ink, FONT.hud);
    label(context, `${Math.round(plane.position.y - 0)} m MSL`, 268, H - 76, PALETTE.inkDim, FONT.label, 'right');

    radar(context, aircraft, world, W - 84, 116, 62);
    missionPanel(context, world, aircraft);

    // Score and the clock, top left.
    panel(context, 24, 24, 216, 62, 10);
    label(context, 'SCORE', 38, 42, PALETTE.inkDim, FONT.label);
    label(context, String(world.state.score).padStart(5, '0'), 38, 66, PALETTE.ink, FONT.box);
    label(context, `${Math.floor(world.state.time / 60)}:${String(Math.floor(world.state.time % 60)).padStart(2, '0')}`, 224, 66, PALETTE.inkDim, FONT.hud, 'right');

    // The next ring, or the beacon, marked in the world.
    if (world.state.phase === PHASE_RINGS && world.state.rings[world.state.nextRing]) {
      const ring = world.state.rings[world.state.nextRing];
      const distance = Math.hypot(ring.x - plane.position.x, ring.y - plane.position.y, ring.z - plane.position.z);
      marker(context, camera, { x: ring.x, y: ring.y, z: ring.z }, `${Math.round(distance)} m`, PALETTE.ringAhead);
    } else if (world.state.phase === PHASE_DROP && world.state.beacon.active) {
      const beacon = world.state.beacon;
      const distance = Math.hypot(beacon.x - plane.position.x, beacon.z - plane.position.z);
      marker(context, camera, { x: beacon.x, y: beacon.y + 12, z: beacon.z }, `${Math.round(distance)} m`, PALETTE.beacon);
    } else if (world.state.phase === PHASE_RETURN) {
      const runway = world.runway;
      const distance = Math.hypot(runway.x - plane.position.x, runway.z - plane.position.z);
      marker(context, camera, { x: runway.x, y: runway.y + 6, z: runway.z }, `${Math.round(distance)} m`, PALETTE.ink);
    }

    if (plane.stalled) {
      const flash = Math.floor(time * 4) % 2 === 0;
      label(context, 'STALL', W / 2, 150, flash ? PALETTE.red : 'rgba(255,123,107,0.35)', FONT.box, 'center');
    }
    if (!world.state.engine) label(context, 'ENGINE OUT', W / 2, 178, PALETTE.red, FONT.hud, 'center');
    messages(context, world, time);
  }

  /** The title screen, over the parked aircraft. */
  function drawTitle(context, best) {
    context.fillStyle = 'rgba(8,14,20,0.38)';
    context.fillRect(0, 0, W, H);
    label(context, 'TIDEWING', W / 2, 112, PALETTE.ink, FONT.title, 'center');
    label(context, 'coastal courier', W / 2, 154, PALETTE.sand, FONT.subtitle, 'center');
    label(context, 'Fly the markers, drop the crate, bring her home.', W / 2, 196, PALETTE.sand, FONT.subtitle, 'center');
    panel(context, W / 2 - 300, 432, 600, 174, 14);
    const lines = [
      'W / S   pitch        A / D   roll        Q / E   rudder',
      'Shift / Ctrl   throttle        Wheel   throttle',
      'Space   drop the crate        C   cockpit view        P   pause',
      'Hold the right mouse button to steer with the mouse.',
    ];
    lines.forEach((line, index) => label(context, line, W / 2, 466 + index * 30, PALETTE.inkDim, FONT.hud, 'center'));
    label(context, best > 0 ? `BEST ${best}` : '', W / 2, 586, PALETTE.inkDim, FONT.hud, 'center');
    const flash = Math.floor(performance.now() / 500) % 2 === 0;
    label(context, 'PRESS SPACE TO FLY', W / 2, 662, flash ? PALETTE.amber : 'rgba(255,196,107,0.35)', FONT.prompt, 'center');
  }

  function drawPaused(context) {
    context.fillStyle = 'rgba(8,14,20,0.55)';
    context.fillRect(0, 0, W, H);
    label(context, 'PAUSED', W / 2, H / 2 - 10, PALETTE.ink, FONT.title, 'center');
    label(context, 'P or Escape to fly on', W / 2, H / 2 + 46, PALETTE.inkDim, FONT.hud, 'center');
  }

  function drawSortieEnd(context, world) {
    panel(context, W / 2 - 260, H / 2 - 110, 520, 200, 14);
    label(context, 'SORTIE COMPLETE', W / 2, H / 2 - 66, PALETTE.green, FONT.box, 'center');
    const landing = world.state.lastLanding;
    if (landing) {
      label(context, `Touchdown ${Math.round(metresToKnots(landing.speed))} kt, ${Math.round(landing.sink)} m/s sink`, W / 2, H / 2 - 18, PALETTE.ink, FONT.hud, 'center');
      label(context, landing.quality > 0.65 ? 'A greaser.' : 'Firm, but down.', W / 2, H / 2 + 12, PALETTE.inkDim, FONT.hud, 'center');
    }
    label(context, `SCORE ${world.state.score}`, W / 2, H / 2 + 54, PALETTE.amber, FONT.box, 'center');
    label(context, 'SPACE for the next sortie', W / 2, H / 2 + 100, PALETTE.inkDim, FONT.label, 'center');
  }

  function drawCrash(context, world, best) {
    context.fillStyle = 'rgba(30,10,8,0.5)';
    context.fillRect(0, 0, W, H);
    panel(context, W / 2 - 260, H / 2 - 120, 520, 240, 14);
    label(context, 'CRASHED', W / 2, H / 2 - 76, PALETTE.red, FONT.box, 'center');
    label(context, world.state.crashReason.toUpperCase(), W / 2, H / 2 - 34, PALETTE.ink, FONT.hud, 'center');
    label(context, `SCORE ${world.state.score}`, W / 2, H / 2 + 14, PALETTE.amber, FONT.box, 'center');
    label(context, `BEST ${Math.max(best, world.state.score)}`, W / 2, H / 2 + 52, PALETTE.inkDim, FONT.hud, 'center');
    label(context, 'SPACE to fly again', W / 2, H / 2 + 92, PALETTE.inkDim, FONT.label, 'center');
  }

  return { draw, drawTitle, drawPaused, drawSortieEnd, drawCrash };
}



