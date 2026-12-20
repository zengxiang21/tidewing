// The camera: where the eye is and how world points land on the 1280x720 view. A chase camera
// hangs behind and above the aircraft, easing after it and tilting partly with its bank; the
// cockpit camera sits behind the windscreen and takes the aircraft's full attitude. Projection
// is a plain pinhole with a near plane, and polygon edges crossing it are clipped, so no cell
// under the aircraft's nose is ever dropped whole.

import { CAMERA, FOV_Y, NEAR, VIEW } from '../config.js';
import { add, approachAngle, cameraBasis, damp, normalize, scale, sub, vec } from '../geo.js';

export const CAMERA_CHASE = 'chase';
export const CAMERA_COCKPIT = 'cockpit';

const FOCAL = VIEW.height / 2 / Math.tan(FOV_Y / 2);

export function createCamera() {
  const state = {
    position: vec(0, 40, -40),
    yaw: 0,
    pitch: 0,
    roll: 0,
    mode: CAMERA_CHASE,
    basis: cameraBasis(0, 0, 0),
  };

  /** Snap straight to the aircraft (on start and after a crash). */
  function snap(aircraft) {
    const plane = aircraft.state;
    const flat = { x: Math.sin(plane.yaw), y: 0, z: Math.cos(plane.yaw) };
    state.position = add(plane.position, add(scale(flat, -CAMERA.chaseBack), vec(0, CAMERA.chaseUp, 0)));
    state.yaw = plane.yaw;
    state.pitch = plane.pitch * 0.5 - CAMERA.chasePitch;
    state.roll = 0;
  }

  /** Follow the aircraft for one frame. `terrain` keeps the eye out of the hills. */
  function update(aircraft, dt, terrain) {
    const plane = aircraft.state;
    const forward = aircraft.forward();
    if (state.mode === CAMERA_COCKPIT) {
      state.position = add(plane.position, add(scale(forward, CAMERA.cockpitForward), vec(0, CAMERA.cockpitUp, 0)));
      state.yaw = plane.yaw;
      state.pitch = plane.pitch;
      state.roll = plane.roll;
    } else {
      const flat = normalize({ x: forward.x, y: 0, z: forward.z });
      const wanted = add(plane.position, add(scale(flat, -CAMERA.chaseBack), vec(0, CAMERA.chaseUp, 0)));
      state.position = {
        x: damp(state.position.x, wanted.x, CAMERA.chaseLag, dt),
        y: damp(state.position.y, wanted.y, CAMERA.chaseLag, dt),
        z: damp(state.position.z, wanted.z, CAMERA.chaseLag, dt),
      };
      // The eye follows the aircraft's heading and part of its pitch, looking a little down, so
      // the aircraft sits in the lower third of the frame with the sky and the course above it.
      state.yaw = approachAngle(state.yaw, plane.yaw, 1 - Math.exp(-CAMERA.chaseLag * dt));
      state.pitch = damp(state.pitch, plane.pitch * 0.5 - CAMERA.chasePitch, CAMERA.chaseLag, dt);
      state.roll = damp(state.roll, plane.roll * CAMERA.rollShare, 6, dt);
      const floor = terrain.groundAt(state.position.x, state.position.z) + 3;
      if (state.position.y < floor) state.position.y = floor;
    }
    state.basis = cameraBasis(state.yaw, state.pitch, state.roll);
  }

  /** A world point in camera space: x right, y up, z forward (negative is behind the eye). */
  function toCamera(point) {
    const d = sub(point, state.position);
    const { forward, right, up } = state.basis;
    return {
      x: d.x * right.x + d.y * right.y + d.z * right.z,
      y: d.x * up.x + d.y * up.y + d.z * up.z,
      z: d.x * forward.x + d.y * forward.y + d.z * forward.z,
    };
  }

  /** A camera-space point on the screen, or null when it is behind the near plane. */
  function projectCamera(point) {
    if (point.z < NEAR) return null;
    return {
      x: VIEW.width / 2 + (point.x / point.z) * FOCAL,
      y: VIEW.height / 2 - (point.y / point.z) * FOCAL,
      depth: point.z,
    };
  }

  /** A world point on the screen, or null when it is behind the near plane. */
  function project(point) {
    return projectCamera(toCamera(point));
  }

  /** Clip a camera-space polygon to the near plane (Sutherland-Hodgman against z = NEAR). */
  function clipNear(points) {
    const out = [];
    for (let i = 0; i < points.length; i += 1) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const aIn = a.z >= NEAR;
      const bIn = b.z >= NEAR;
      if (aIn) out.push(a);
      if (aIn !== bIn) {
        const t = (NEAR - a.z) / (b.z - a.z);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: NEAR });
      }
    }
    return out;
  }

  /** The screen polygon of a world-space convex polygon, or null when it is all behind or off view. */
  function projectPolygon(worldPoints) {
    const cameraPoints = worldPoints.map(toCamera);
    const clipped = clipNear(cameraPoints);
    if (clipped.length < 3) return null;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const screen = [];
    for (const point of clipped) {
      const p = projectCamera(point);
      if (p === null) return null;
      screen.push(p);
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    if (maxX < -8 || minX > VIEW.width + 8 || maxY < -8 || minY > VIEW.height + 8) return null;
    return screen;
  }

  /** The depth of a world point, for sorting (Infinity behind the eye). */
  function depthOf(point) {
    const c = toCamera(point);
    return c.z;
  }

  return {
    state,
    snap,
    update,
    project,
    projectPolygon,
    depthOf,
    focal: FOCAL,
    setMode(mode) {
      state.mode = mode;
    },
    toggleMode() {
      state.mode = state.mode === CAMERA_CHASE ? CAMERA_COCKPIT : CAMERA_CHASE;
      return state.mode;
    },
  };
}


