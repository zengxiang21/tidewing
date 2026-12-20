// Small vector and angle helpers, with no game state in them: everything else builds on these.
// Vectors are plain {x, y, z} objects (y is up) and are never mutated by a function here.

export function vec(x = 0, y = 0, z = 0) {
  return { x, y, z };
}

export function add(a, b) {
  return vec(a.x + b.x, a.y + b.y, a.z + b.z);
}

export function sub(a, b) {
  return vec(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function scale(a, k) {
  return vec(a.x * k, a.y * k, a.z * k);
}

export function dot(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross(a, b) {
  return vec(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}

export function length(a) {
  return Math.hypot(a.x, a.y, a.z);
}

export function normalize(a) {
  const len = length(a);
  return len > 1e-9 ? scale(a, 1 / len) : vec(0, 0, 1);
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function lerpVec(a, b, t) {
  return vec(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
}

export function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

export function smoothstep(edge0, edge1, value) {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Wrap an angle into (-PI, PI]. */
export function wrapAngle(a) {
  let angle = a;
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle <= -Math.PI) angle += Math.PI * 2;
  return angle;
}

/** Ease `a` toward `b` by `t` (0..1) the short way round the circle. */
export function approachAngle(a, b, t) {
  return a + wrapAngle(b - a) * t;
}

/** Ease `a` toward `b` at a rate that does not depend on the frame: `perSecond` is its fraction per second. */
export function damp(a, b, perSecond, dt) {
  return lerp(a, b, 1 - Math.exp(-perSecond * dt));
}

/** The unit forward vector of a heading and pitch (roll does not move the nose). */
export function forwardVector(yaw, pitch) {
  const horizontal = Math.cos(pitch);
  return vec(Math.sin(yaw) * horizontal, Math.sin(pitch), Math.cos(yaw) * horizontal);
}

/** The unit right vector of a heading (level, no roll). */
export function rightVector(yaw) {
  return vec(Math.cos(yaw), 0, -Math.sin(yaw));
}

/** A basis for a camera: forward, right and up, from a heading, a pitch and a roll. */
export function cameraBasis(yaw, pitch, roll) {
  const forward = forwardVector(yaw, pitch);
  const levelRight = rightVector(yaw);
  const up0 = cross(levelRight, forward);
  const right = normalize(add(scale(levelRight, Math.cos(roll)), scale(up0, Math.sin(roll))));
  const up = normalize(cross(forward, right));
  return { forward, right, up };
}

/** Compass bearing of a heading in degrees, 0 = north (+z), 90 = east (+x). */
export function headingDegrees(yaw) {
  const degrees = (yaw * 180) / Math.PI;
  return ((degrees % 360) + 360) % 360;
}

/** Metres to feet, for the altitude tape. */
export function metresToFeet(metres) {
  return metres * 3.28084;
}

/** Metres a second to knots, for the airspeed tape. */
export function metresToKnots(metresPerSecond) {
  return metresPerSecond * 1.94384;
}
