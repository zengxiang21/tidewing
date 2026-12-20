// The Sandpiper herself: drawn from behind for the chase view (wings, tail, floats, the prop
// disc, the navigation lights), and as the windscreen, cowling and panel for the cockpit view.
// Screen space work only: the camera says where she lands on the screen and how big.

import { PALETTE, VIEW } from '../config.js';
import { clamp } from '../geo.js';

/** The aircraft's screen anchor, size and bank, shared by both views. */
function anchor(camera, aircraft) {
  const plane = aircraft.state;
  const point = camera.project({ x: plane.position.x, y: plane.position.y + 0.9, z: plane.position.z });
  if (point === null) return null;
  const size = clamp((camera.focal / Math.max(point.depth, 6)) * 1.05, 2, 60);
  return { x: point.x, y: point.y, size, roll: plane.roll, pitch: plane.pitch, depth: point.depth };
}

/** A strobe: on for a moment every second and a bit, offset by `phase`. */
function blink(time, phase, rate = 1.35) {
  return (time * rate + phase) % 1 < 0.12;
}

export function drawAircraft(context, camera, aircraft, time) {
  const at = anchor(camera, aircraft);
  if (at === null) return;
  const s = at.size;
  context.save();
  context.translate(at.x, at.y);
  context.rotate(at.roll);
  const squash = 1 - clamp(Math.abs(at.pitch) * 0.3, 0, 0.25);
  context.scale(s, s * squash);

  // The floats below, with their struts.
  context.fillStyle = '#2b2f33';
  context.beginPath();
  context.ellipse(-0.62, 0.62, 0.16, 0.34, 0, 0, Math.PI * 2);
  context.ellipse(0.62, 0.62, 0.16, 0.34, 0, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = '#d9d3c4';
  context.beginPath();
  context.ellipse(-0.62, 0.56, 0.13, 0.3, 0, 0, Math.PI * 2);
  context.ellipse(0.62, 0.56, 0.13, 0.3, 0, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = 'rgba(40,44,48,0.9)';
  context.lineWidth = 0.035;
  for (const side of [-1, 1]) {
    context.beginPath();
    context.moveTo(side * 0.58, 0.44);
    context.lineTo(side * 0.2, 0.12);
    context.moveTo(side * 0.66, 0.44);
    context.lineTo(side * 0.3, 0.12);
    context.stroke();
  }

  // The wing: one long tapered surface with dihedral, cream with a red band at the tips.
  const wing = context.createLinearGradient(0, -0.25, 0, 0.3);
  wing.addColorStop(0, '#f4ecdc');
  wing.addColorStop(1, '#c9c0ac');
  context.fillStyle = wing;
  context.beginPath();
  context.moveTo(-2.55, -0.06);
  context.lineTo(-0.5, -0.3);
  context.lineTo(0.5, -0.3);
  context.lineTo(2.55, -0.06);
  context.lineTo(2.35, 0.12);
  context.lineTo(0.4, 0.08);
  context.lineTo(-0.4, 0.08);
  context.lineTo(-2.35, 0.12);
  context.closePath();
  context.fill();
  context.fillStyle = '#c2453a';
  for (const side of [-1, 1]) {
    context.beginPath();
    context.moveTo(side * 2.55, -0.06);
    context.lineTo(side * 2.2, -0.12);
    context.lineTo(side * 2.05, 0.1);
    context.lineTo(side * 2.35, 0.12);
    context.closePath();
    context.fill();
  }

  // The fuselage, seen from behind: a rounded teardrop narrowing to the tail.
  const body = context.createLinearGradient(-0.4, 0, 0.4, 0);
  body.addColorStop(0, '#e7dfcd');
  body.addColorStop(0.45, '#fbf5e7');
  body.addColorStop(1, '#cdc4b0');
  context.fillStyle = body;
  context.beginPath();
  context.moveTo(-0.36, -0.16);
  context.bezierCurveTo(-0.46, 0.1, -0.3, 0.42, 0, 0.44);
  context.bezierCurveTo(0.3, 0.42, 0.46, 0.1, 0.36, -0.16);
  context.bezierCurveTo(0.2, -0.34, -0.2, -0.34, -0.36, -0.16);
  context.closePath();
  context.fill();
  context.strokeStyle = '#c2453a';
  context.lineWidth = 0.05;
  context.beginPath();
  context.moveTo(-0.32, 0.02);
  context.quadraticCurveTo(-0.28, 0.26, 0, 0.3);
  context.quadraticCurveTo(0.28, 0.26, 0.32, 0.02);
  context.stroke();

  // The canopy: dark glass catching the sky.
  const glass = context.createLinearGradient(0, -0.42, 0, -0.12);
  glass.addColorStop(0, '#9fd6e0');
  glass.addColorStop(1, '#1c3644');
  context.fillStyle = glass;
  context.beginPath();
  context.ellipse(0, -0.24, 0.22, 0.13, 0, 0, Math.PI * 2);
  context.fill();

  // The tail: fin above, stabiliser across.
  context.fillStyle = '#efe7d6';
  context.beginPath();
  context.moveTo(-0.1, -0.36);
  context.lineTo(0.1, -0.36);
  context.lineTo(0.16, -0.92);
  context.lineTo(-0.02, -0.95);
  context.closePath();
  context.fill();
  context.fillStyle = '#c2453a';
  context.beginPath();
  context.moveTo(-0.06, -0.62);
  context.lineTo(0.11, -0.62);
  context.lineTo(0.13, -0.78);
  context.lineTo(-0.04, -0.8);
  context.closePath();
  context.fill();
  context.fillStyle = '#e3dac7';
  context.beginPath();
  context.moveTo(-0.95, -0.28);
  context.lineTo(-0.12, -0.36);
  context.lineTo(0.12, -0.36);
  context.lineTo(0.95, -0.28);
  context.lineTo(0.9, -0.2);
  context.lineTo(0.1, -0.26);
  context.lineTo(-0.1, -0.26);
  context.lineTo(-0.9, -0.2);
  context.closePath();
  context.fill();

  // The prop disc, translucent and turning: arcs whose sweep follows the throttle.
  const spin = 0.35 + aircraft.state.throttle * 0.65;
  context.save();
  context.translate(0, -0.06);
  for (let i = 0; i < 2; i += 1) {
    const turn = time * 26 + i * Math.PI;
    context.strokeStyle = `rgba(232,232,224,${0.1 + spin * 0.12})`;
    context.lineWidth = 0.05;
    context.beginPath();
    context.ellipse(0, 0, 0.78, 0.075, 0, turn, turn + Math.PI * 0.7);
    context.stroke();
  }
  context.restore();

  // Navigation lights: red to port, green to starboard, a white strobe on the fin.
  context.fillStyle = blink(time, 0) ? '#ff5544' : 'rgba(255,85,68,0.25)';
  context.beginPath();
  context.arc(-2.5, -0.06, 0.07, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = blink(time, 0.5) ? '#5cff88' : 'rgba(92,255,136,0.25)';
  context.beginPath();
  context.arc(2.5, -0.06, 0.07, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = blink(time, 0.25, 1.1) ? '#ffffff' : 'rgba(255,255,255,0.2)';
  context.beginPath();
  context.arc(0.07, -0.94, 0.05, 0, Math.PI * 2);
  context.fill();

  context.restore();
}

/** One round gauge: its face, a ring of ticks and a needle. */
function gauge(context, x, y, radius, label, fraction, color) {
  context.fillStyle = '#0b1115';
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = 'rgba(232,224,206,0.35)';
  context.lineWidth = 1.5;
  context.stroke();
  for (let i = 0; i <= 10; i += 1) {
    const angle = -Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    const inner = i % 5 === 0 ? radius * 0.62 : radius * 0.74;
    context.strokeStyle = i % 5 === 0 ? 'rgba(244,234,214,0.85)' : 'rgba(244,234,214,0.35)';
    context.beginPath();
    context.moveTo(x + Math.cos(angle) * inner, y + Math.sin(angle) * inner);
    context.lineTo(x + Math.cos(angle) * radius * 0.88, y + Math.sin(angle) * radius * 0.88);
    context.stroke();
  }
  const angle = -Math.PI * 0.75 + clamp(fraction, 0, 1) * Math.PI * 1.5;
  context.strokeStyle = color;
  context.lineWidth = 2.5;
  context.beginPath();
  context.moveTo(x, y);
  context.lineTo(x + Math.cos(angle) * radius * 0.66, y + Math.sin(angle) * radius * 0.66);
  context.stroke();
  context.fillStyle = color;
  context.beginPath();
  context.arc(x, y, 3, 0, Math.PI * 2);
  context.fill();
  context.font = '600 9px "Consolas", monospace';
  context.fillStyle = 'rgba(244,234,214,0.6)';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(label, x, y + radius * 0.55);
}

/** The cockpit: windscreen frame, the cowling and prop ahead, the wing roots, and the panel. */
export function drawCockpit(context, camera, aircraft, time, fuel) {
  const { width, height } = VIEW;
  const plane = aircraft.state;
  const panelTop = height * 0.78;

  // The cowling peeking over the panel, with the prop disc over it.
  const cowl = context.createLinearGradient(0, panelTop - 120, 0, panelTop + 20);
  cowl.addColorStop(0, '#fbf6ea');
  cowl.addColorStop(0.7, '#e2d8c4');
  cowl.addColorStop(1, '#a89f8c');
  context.fillStyle = cowl;
  context.beginPath();
  context.moveTo(width * 0.28, panelTop + 10);
  context.quadraticCurveTo(width * 0.5, panelTop - 150, width * 0.72, panelTop + 10);
  context.closePath();
  context.fill();
  context.save();
  context.clip();
  context.fillStyle = 'rgba(194,69,58,0.9)';
  context.fillRect(width * 0.2, panelTop - 54, width * 0.6, 11);
  context.restore();
  context.save();
  context.translate(width / 2, panelTop - 62);
  for (let i = 0; i < 3; i += 1) {
    const turn = time * 22 + i * 2.1;
    context.strokeStyle = `rgba(240,240,232,${0.08 + plane.throttle * 0.1})`;
    context.lineWidth = 6;
    context.beginPath();
    context.ellipse(0, 0, width * 0.2, 30, 0, turn, turn + 2.2);
    context.stroke();
  }
  context.restore();

  // The wing roots, running off each side: wide bands of wing seen from above.
  for (const side of [-1, 1]) {
    const gradient = context.createLinearGradient(0, height * 0.68, 0, height * 0.9);
    gradient.addColorStop(0, '#f6efe0');
    gradient.addColorStop(1, '#c9c0ac');
    context.fillStyle = gradient;
    context.beginPath();
    context.moveTo(width / 2 + side * width * 0.06, panelTop + 20);
    context.lineTo(width / 2 + side * width * 0.52, panelTop - 62);
    context.lineTo(width / 2 + side * width * 0.7, height);
    context.lineTo(width / 2 + side * width * 0.05, height);
    context.closePath();
    context.fill();
    context.fillStyle = '#c2453a';
    context.beginPath();
    context.moveTo(width / 2 + side * width * 0.06, panelTop + 20);
    context.lineTo(width / 2 + side * width * 0.1, panelTop + 4);
    context.lineTo(width / 2 + side * width * 0.1, height);
    context.lineTo(width / 2 + side * width * 0.05, height);
    context.closePath();
    context.fill();
  }

  // The panel: a dark dashboard with its gauges.
  const panel = context.createLinearGradient(0, panelTop, 0, height);
  panel.addColorStop(0, '#232a30');
  panel.addColorStop(0.25, '#171d22');
  panel.addColorStop(1, '#0a0e11');
  context.fillStyle = panel;
  context.beginPath();
  context.moveTo(0, panelTop + 10);
  context.quadraticCurveTo(width * 0.5, panelTop - 22, width, panelTop + 10);
  context.lineTo(width, height);
  context.lineTo(0, height);
  context.closePath();
  context.fill();
  const gaugeY = panelTop + 62;
  gauge(context, width * 0.38, gaugeY, 34, 'KTS', plane.speed / 100, PALETTE.cyan);
  gauge(context, width * 0.47, gaugeY, 34, 'ALT', (plane.position.y % 1000) / 1000, PALETTE.cyan);
  gauge(context, width * 0.56, gaugeY, 34, 'HDG', (plane.yaw / (Math.PI * 2) + 1) % 1, PALETTE.amber);
  gauge(context, width * 0.65, gaugeY, 34, 'FUEL', fuel, PALETTE.green);

  // The windscreen's frame: a dark rim and the corner posts.
  context.strokeStyle = '#1b2126';
  context.lineWidth = 16;
  context.strokeRect(-8, -8, width + 16, height + 16);
  context.lineWidth = 9;
  context.beginPath();
  context.moveTo(0, height * 0.72);
  context.lineTo(width * 0.13, height * 0.86);
  context.moveTo(width, height * 0.72);
  context.lineTo(width * 0.87, height * 0.86);
  context.stroke();
}


/** The wreck: a fireball at the impact point and a column of smoke climbing from it. */
export function drawCrash(context, camera, position, age) {
  const at = camera.project(position);
  if (at === null) return;
  const scale = clamp(camera.focal / Math.max(at.depth, 10), 1, 40);
  const t = clamp(age / 2.2, 0, 1);
  for (let i = 0; i < 7; i += 1) {
    const rise = (i / 7) * (1 - t) * 0 + i * 9 * scale * (0.4 + t);
    const drift = Math.sin(i * 2.1 + age * 1.4) * 6 * scale * t;
    const radius = (6 + i * 3.4) * scale * (0.5 + t * 1.1);
    const alpha = (1 - t) * (0.5 - i * 0.05);
    if (alpha <= 0) continue;
    const gradient = context.createRadialGradient(at.x + drift, at.y - rise, 0, at.x + drift, at.y - rise, radius);
    gradient.addColorStop(0, `rgba(52,46,42,${alpha})`);
    gradient.addColorStop(1, 'rgba(52,46,42,0)');
    context.fillStyle = gradient;
    context.fillRect(at.x + drift - radius, at.y - rise - radius, radius * 2, radius * 2);
  }
  const fire = (1 - t) * (0.9 - 0.4 * t);
  if (fire > 0) {
    const radius = (16 + t * 10) * scale;
    const gradient = context.createRadialGradient(at.x, at.y - 4, 0, at.x, at.y - 4, radius);
    gradient.addColorStop(0, `rgba(255,246,200,${fire})`);
    gradient.addColorStop(0.35, `rgba(255,168,64,${fire * 0.9})`);
    gradient.addColorStop(1, 'rgba(255,96,32,0)');
    context.fillStyle = gradient;
    context.fillRect(at.x - radius, at.y - 4 - radius, radius * 2, radius * 2);
  }
}

export { PALETTE };

