// Painting the world: sky and sun, clouds, the sea, the coast's cells far to near, the airstrip,
// the mission's rings and beacon, and the aircraft's shadow. Everything is drawn from the
// camera's projection in the logical 1280x720 view; nothing here reads input or moves anything.

import { PALETTE, SCENE, TERRAIN, VIEW } from '../config.js';
import { clamp, dot, normalize, vec } from '../geo.js';

/** The fixed sun: low over the sea to the south-west, so the coast is lit from the front. */
const SUN = normalize(vec(-0.55, 0.28, 0.78));

function hexToRgb(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgba(color, alpha) {
  return `rgba(${color.r},${color.g},${color.b},${alpha})`;
}

const FOG_RGB = hexToRgb(PALETTE.fog);

export function createScene(canvas) {
  const context = canvas.getContext('2d');
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;

  function resize(windowWidth, windowHeight, ratio) {
    canvas.width = Math.round(windowWidth * ratio);
    canvas.height = Math.round(windowHeight * ratio);
    scale = Math.min(canvas.width / VIEW.width, canvas.height / VIEW.height);
    offsetX = (canvas.width - VIEW.width * scale) / 2;
    offsetY = (canvas.height - VIEW.height * scale) / 2;
  }

  /** Begin a frame in view coordinates: the letterbox filled, then the logical view scaled in. */
  function begin() {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(scale, 0, 0, scale, offsetX, offsetY);
    context.save();
    context.beginPath();
    context.rect(0, 0, VIEW.width, VIEW.height);
    context.clip();
  }

  function end() {
    context.restore();
  }

  /** The screen row where a level line at the camera's eye meets infinity: the horizon. */
  function horizonY(camera) {
    const forward = camera.state.basis.forward;
    const eye = camera.state.position;
    const farPoint = { x: eye.x + forward.x * 60000, y: eye.y, z: eye.z + forward.z * 60000 };
    const projected = camera.project(farPoint);
    return projected === null ? VIEW.height / 2 : projected.y;
  }

  function drawSky(camera) {
    const horizon = horizonY(camera);
    const gradient = context.createLinearGradient(0, horizon - VIEW.height * 1.1, 0, horizon);
    gradient.addColorStop(0, PALETTE.skyTop);
    gradient.addColorStop(0.62, PALETTE.skyMid);
    gradient.addColorStop(1, PALETTE.skyHorizon);
    context.fillStyle = gradient;
    context.fillRect(0, 0, VIEW.width, VIEW.height);
  }

  function drawSun(camera) {
    const eye = camera.state.position;
    const point = { x: eye.x + SUN.x * 50000, y: eye.y + SUN.y * 50000, z: eye.z + SUN.z * 50000 };
    const projected = camera.project(point);
    if (projected === null) return;
    const { x, y } = projected;
    const glow = context.createRadialGradient(x, y, 0, x, y, 380);
    glow.addColorStop(0, 'rgba(255,244,214,0.98)');
    glow.addColorStop(0.12, 'rgba(255,226,166,0.72)');
    glow.addColorStop(0.4, 'rgba(255,198,126,0.24)');
    glow.addColorStop(1, 'rgba(255,190,120,0)');
    context.fillStyle = glow;
    context.fillRect(x - 380, y - 380, 760, 760);
    const disc = context.createRadialGradient(x, y, 0, x, y, 34);
    disc.addColorStop(0, '#fffdf4');
    disc.addColorStop(0.6, PALETTE.sun);
    disc.addColorStop(1, 'rgba(255,214,150,0.6)');
    context.fillStyle = disc;
    context.beginPath();
    context.arc(x, y, 34, 0, Math.PI * 2);
    context.fill();
  }

  /** Long soft cloud banks, fixed in the world, bright on the sun's side. */
  function drawClouds(camera, clouds) {
    for (const cloud of clouds) {
      const projected = camera.project(cloud.position);
      if (projected === null) continue;
      const size = (cloud.size * camera.focal) / projected.depth;
      if (size < 4 || size > 900) continue;
      const alpha = clamp(1 - projected.depth / 6000, 0.08, 0.85) * cloud.alpha;
      for (const puff of cloud.puffs) {
        const x = projected.x + puff.dx * size;
        const y = projected.y + puff.dy * size * 0.45;
        const r = puff.r * size;
        const gradient = context.createRadialGradient(x - r * 0.25, y - r * 0.3, r * 0.05, x, y, r);
        gradient.addColorStop(0, `rgba(255,246,230,${alpha})`);
        gradient.addColorStop(0.55, `rgba(244,214,186,${alpha * 0.7})`);
        gradient.addColorStop(1, 'rgba(220,186,160,0)');
        context.fillStyle = gradient;
        context.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
  }

  function drawSea(camera) {
    const eye = camera.state.position;
    const far = 40000;
    const corners = [
      { x: eye.x - far, y: 0, z: eye.z - far },
      { x: eye.x + far, y: 0, z: eye.z - far },
      { x: eye.x + far, y: 0, z: eye.z + far },
      { x: eye.x - far, y: 0, z: eye.z + far },
    ];
    const polygon = camera.projectPolygon(corners);
    if (polygon === null) return;
    const horizon = horizonY(camera);
    const gradient = context.createLinearGradient(0, horizon, 0, VIEW.height);
    gradient.addColorStop(0, PALETTE.seaShallow);
    gradient.addColorStop(0.25, PALETTE.seaDeep);
    gradient.addColorStop(1, '#0b2b38');
    context.fillStyle = gradient;
    tracePolygon(polygon);
    context.fill();

    // The sun's path on the water: a warm streak under it, made of soft dashes.
    const sunPoint = camera.project({ x: eye.x + SUN.x * 5000, y: 0, z: eye.z + SUN.z * 5000 });
    if (sunPoint !== null) {
      for (let i = 0; i < 26; i += 1) {
        const t = i / 26;
        const y = horizon + 6 + t * (VIEW.height - horizon) * 0.9;
        const spread = 8 + t * 90;
        const alpha = (1 - t) * 0.28;
        context.fillStyle = `rgba(255,224,170,${alpha})`;
        context.beginPath();
        context.ellipse(sunPoint.x, y, spread, 1.6 + t * 2.4, 0, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  function tracePolygon(points) {
    context.beginPath();
    context.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i += 1) context.lineTo(points[i].x, points[i].y);
    context.closePath();
  }

  /** Every terrain cell in view, far first, with its colour chosen by height, slope and haze. */
  function drawTerrain(camera, terrain) {
    const cell = SCENE.cell;
    const radius = SCENE.radius;
    const eye = camera.state.position;
    const baseX = Math.round(eye.x / cell) * cell;
    const baseZ = Math.round(eye.z / cell) * cell;
    const reach = radius * radius;
    const cells = [];
    for (let i = -radius; i <= radius; i += 1) {
      for (let j = -radius; j <= radius; j += 1) {
        if (i * i + j * j > reach) continue;
        const x = baseX + i * cell;
        const z = baseZ + j * cell;
        const h00 = terrain.heightAt(x, z);
        const h10 = terrain.heightAt(x + cell, z);
        const h01 = terrain.heightAt(x, z + cell);
        const h11 = terrain.heightAt(x + cell, z + cell);
        const highest = Math.max(h00, h10, h01, h11);
        if (highest < -1.5) continue;
        const centre = { x: x + cell / 2, y: (h00 + h11) / 2, z: z + cell / 2 };
        const depth = camera.depthOf(centre);
        if (depth < -cell * 2) continue;
        cells.push({ x, z, ix: i, jz: j, h00, h10, h01, h11, depth, distance: Math.hypot(centre.x - eye.x, centre.z - eye.z) });
      }
    }
    cells.sort((a, b) => b.depth - a.depth);

    for (const c of cells) {
      const polygon = camera.projectPolygon([
        { x: c.x, y: c.h00, z: c.z },
        { x: c.x + cell, y: c.h10, z: c.z },
        { x: c.x + cell, y: c.h11, z: c.z + cell },
        { x: c.x, y: c.h01, z: c.z + cell },
      ]);
      if (polygon === null) continue;
      const average = (c.h00 + c.h10 + c.h01 + c.h11) / 4;
      const nx = (c.h00 + c.h01) / 2 - (c.h10 + c.h11) / 2;
      const nz = (c.h00 + c.h10) / 2 - (c.h01 + c.h11) / 2;
      const normal = normalize({ x: nx, y: cell, z: nz });
      const steepness = 1 - normal.y;
      // A stable per-cell grain keeps a flat meadow from reading as one painted slab.
      const grain = ((Math.imul(c.ix * 73856093 ^ c.jz * 19349663, 0x27d4eb2d) >>> 0) % 1000) / 1000;
      const light = clamp(dot(normal, SUN) * 0.7 + 0.46 + (grain - 0.5) * 0.16, 0, 1);
      const fog = clamp((c.distance - SCENE.fogStart) / (SCENE.fogEnd - SCENE.fogStart), 0, 1);
      context.fillStyle = terrain.colorFor(average, steepness, light, fog);
      tracePolygon(polygon);
      context.fill();
      // The same colour on the edge closes the hairline seams antialiasing leaves between cells.
      context.strokeStyle = context.fillStyle;
      context.lineWidth = 1;
      context.stroke();
      const onStrip = Math.abs(c.x - TERRAIN.airstrip.x) < TERRAIN.airstrip.halfLength + 24
        && Math.abs(c.z - TERRAIN.airstrip.z) < TERRAIN.airstrip.halfWidth + 24;
      if (c.distance < 620 && average > 3 && steepness < 0.45 && fog < 0.5 && !onStrip) {
        drawTrees(camera, c.x, c.z, cell, average, grain);
      }
    }
  }

  /** A few pines standing on a cell of land, drawn as flat dark triangles at their real scale. */
  function drawTrees(camera, x, z, cell, ground, grain) {
    const count = 2 + Math.round(grain * 3);
    for (let k = 0; k < count; k += 1) {
      const fx = ((grain * 97 + k * 0.37) % 1);
      const fz = ((grain * 53 + k * 0.61) % 1);
      const tx = x + fx * cell;
      const tz = z + fz * cell;
      const height = 9 + ((grain * 31 + k * 7) % 6);
      const top = camera.project({ x: tx, y: ground + height, z: tz });
      const base = camera.project({ x: tx, y: ground, z: tz });
      if (top === null || base === null) continue;
      const spread = Math.max(1.2, (base.y - top.y) * 0.32);
      context.fillStyle = 'rgba(36,58,34,0.85)';
      context.beginPath();
      context.moveTo(top.x, top.y);
      context.lineTo(top.x - spread, base.y);
      context.lineTo(top.x + spread, base.y);
      context.closePath();
      context.fill();
    }
  }

  /** The runway, its markings and the few buildings of the airstrip, on the plateau. */
  function drawAirstrip(camera, world) {
    const strip = world.runway;
    const along = { x: Math.sin(strip.heading), z: Math.cos(strip.heading) };
    const across = { x: -along.z, z: along.x };
    const y = strip.y + 0.08;
    const half = strip.length / 2;
    const halfWidth = strip.width / 2;

    const quad = (cx, cz, w, l, color) => {
      const points = [
        { x: cx - across.x * w + along.x * l, y, z: cz - across.z * w + along.z * l },
        { x: cx + across.x * w + along.x * l, y, z: cz + across.z * w + along.z * l },
        { x: cx + across.x * w - along.x * l, y, z: cz + across.z * w - along.z * l },
        { x: cx - across.x * w - along.x * l, y, z: cz - across.z * w - along.z * l },
      ];
      const polygon = camera.projectPolygon(points);
      if (polygon === null) return;
      context.fillStyle = color;
      tracePolygon(polygon);
      context.fill();
    };

    quad(strip.x, strip.z, halfWidth, half, PALETTE.runway);
    // Centreline dashes and the bars across each threshold.
    for (let t = -half + 12; t < half - 12; t += 14) {
      quad(strip.x + along.x * t, strip.z + along.z * t, 0.7, 4, PALETTE.runwayLine);
    }
    for (const end of [-1, 1]) {
      const t = end * (half - 6);
      for (let k = -2; k <= 2; k += 1) {
        quad(strip.x + along.x * t + across.x * k * 3.4, strip.z + along.z * t + across.z * k * 3.4, 0.8, 3.5, PALETTE.runwayLine);
      }
    }

    const base = strip.y;
    for (const building of world.buildings) {
      drawBox(camera, building.x, base, building.z, building.width, building.height, building.depth, building.color, building.roof);
    }
    // The windsock: a pole and a cone that leans with the wind.
    const sock = world.windsock;
    const poleTop = camera.project({ x: sock.x, y: base + 8, z: sock.z });
    const poleFoot = camera.project({ x: sock.x, y: base, z: sock.z });
    if (poleTop !== null && poleFoot !== null) {
      context.strokeStyle = 'rgba(240,236,226,0.85)';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(poleFoot.x, poleFoot.y);
      context.lineTo(poleTop.x, poleTop.y);
      context.stroke();
      const tip = camera.project({ x: sock.x + sock.dx * 9, y: base + 7.4, z: sock.z + sock.dz * 9 });
      if (tip !== null) {
        const gradient = context.createLinearGradient(poleTop.x, poleTop.y, tip.x, tip.y);
        gradient.addColorStop(0, '#f2f0e8');
        gradient.addColorStop(0.5, '#e2703a');
        gradient.addColorStop(1, '#f2f0e8');
        context.fillStyle = gradient;
        context.beginPath();
        context.moveTo(poleTop.x, poleTop.y - 3);
        context.lineTo(poleTop.x, poleTop.y + 3);
        context.lineTo(tip.x, tip.y + 5);
        context.lineTo(tip.x, tip.y - 5);
        context.closePath();
        context.fill();
      }
    }
  }

  /** A box in the world, its visible faces filled: enough for hangars, towers and beacons. */
  function drawBox(camera, x, y, z, width, height, depth, color, roofColor) {
    const hw = width / 2;
    const hd = depth / 2;
    const corners = {
      a: { x: x - hw, y, z: z - hd },
      b: { x: x + hw, y, z: z - hd },
      c: { x: x + hw, y, z: z + hd },
      d: { x: x - hw, y, z: z + hd },
    };
    const tops = {
      a: { x: corners.a.x, y: y + height, z: corners.a.z },
      b: { x: corners.b.x, y: y + height, z: corners.b.z },
      c: { x: corners.c.x, y: y + height, z: corners.c.z },
      d: { x: corners.d.x, y: y + height, z: corners.d.z },
    };
    const faces = [
      [corners.a, corners.b, tops.b, tops.a],
      [corners.b, corners.c, tops.c, tops.b],
      [corners.c, corners.d, tops.d, tops.c],
      [corners.d, corners.a, tops.a, tops.d],
      [tops.a, tops.b, tops.c, tops.d],
    ];
    faces.forEach((face, index) => {
      const polygon = camera.projectPolygon(face);
      if (polygon === null) return;
      context.fillStyle = index === 4 ? roofColor : color;
      tracePolygon(polygon);
      context.fill();
      // Each face takes its own slice of light, so a box reads as a building and not a slab.
      const shade = [0.22, 0.06, 0.3, 0.14, 0][index];
      if (shade > 0) {
        context.fillStyle = `rgba(12,16,20,${shade})`;
        tracePolygon(polygon);
        context.fill();
      }
    });
  }

  /** A ring of the mission course: a circle in the air, the next one bright and the rest dim. */
  function drawRing(camera, ring, isNext) {
    const points = [];
    const segments = 30;
    for (let i = 0; i < segments; i += 1) {
      const angle = (i / segments) * Math.PI * 2;
      const cos = Math.cos(angle) * ring.radius;
      const sin = Math.sin(angle) * ring.radius;
      points.push({
        x: ring.x + ring.side.x * cos,
        y: ring.y + sin,
        z: ring.z + ring.side.z * cos,
      });
    }
    const projected = points.map((p) => camera.project(p));
    if (projected.some((p) => p === null)) return;
    const depth = camera.depthOf({ x: ring.x, y: ring.y, z: ring.z });
    if (depth < 2) return;
    const width = clamp((ring.radius * 2 * camera.focal) / depth * 0.42, 1.5, 26);
    const color = isNext ? PALETTE.ringAhead : PALETTE.ring;
    context.save();
    context.lineJoin = 'round';
    context.shadowColor = color;
    context.shadowBlur = isNext ? 22 : 8;
    context.strokeStyle = color;
    context.globalAlpha = isNext ? 0.95 : 0.45;
    context.lineWidth = width;
    context.beginPath();
    context.moveTo(projected[0].x, projected[0].y);
    for (let i = 1; i < projected.length; i += 1) context.lineTo(projected[i].x, projected[i].y);
    context.closePath();
    context.stroke();
    context.restore();
  }

  /** A marker ring on the ground and a mast with a lamp: the supply drop's target. */
  function drawBeacon(camera, beacon, time) {
    const ground = beacon.y;
    const circle = [];
    for (let i = 0; i < 28; i += 1) {
      const angle = (i / 28) * Math.PI * 2;
      circle.push(camera.project({
        x: beacon.x + Math.cos(angle) * beacon.radius,
        y: ground + 0.3,
        z: beacon.z + Math.sin(angle) * beacon.radius,
      }));
    }
    if (!circle.some((p) => p === null)) {
      context.save();
      context.strokeStyle = 'rgba(255,170,120,0.75)';
      context.lineWidth = 3;
      context.setLineDash([10, 8]);
      context.beginPath();
      context.moveTo(circle[0].x, circle[0].y);
      for (let i = 1; i < circle.length; i += 1) context.lineTo(circle[i].x, circle[i].y);
      context.closePath();
      context.stroke();
      context.restore();
    }
    drawBox(camera, beacon.x, ground, beacon.z, 1.2, 11, 1.2, '#3d3a34', '#565049');
    const lamp = camera.project({ x: beacon.x, y: ground + 11.6, z: beacon.z });
    if (lamp !== null) {
      const blink = 0.45 + 0.55 * Math.abs(Math.sin(time * 2.4));
      const radius = clamp((6 * camera.focal) / lamp.depth, 3, 26);
      const glow = context.createRadialGradient(lamp.x, lamp.y, 0, lamp.x, lamp.y, radius);
      glow.addColorStop(0, `rgba(255,120,96,${blink})`);
      glow.addColorStop(1, 'rgba(255,120,96,0)');
      context.fillStyle = glow;
      context.fillRect(lamp.x - radius, lamp.y - radius, radius * 2, radius * 2);
      context.fillStyle = PALETTE.beacon;
      context.beginPath();
      context.arc(lamp.x, lamp.y, Math.max(1.4, radius * 0.14), 0, Math.PI * 2);
      context.fill();
    }
  }

  /** The aircraft's shadow on the ground below it, bigger and fainter the higher it flies. */
  function drawShadow(camera, aircraft, terrain) {
    const plane = aircraft.state;
    const ground = terrain.groundAt(plane.position.x, plane.position.z);
    const height = Math.max(0, plane.position.y - ground);
    const alpha = clamp(0.42 - height / 900, 0.04, 0.42);
    const spread = 6 + height * 0.06;
    const points = [
      { x: plane.position.x - spread, y: ground + 0.25, z: plane.position.z - spread * 0.5 },
      { x: plane.position.x + spread, y: ground + 0.25, z: plane.position.z - spread * 0.5 },
      { x: plane.position.x + spread, y: ground + 0.25, z: plane.position.z + spread * 0.5 },
      { x: plane.position.x - spread, y: ground + 0.25, z: plane.position.z + spread * 0.5 },
    ];
    const polygon = camera.projectPolygon(points);
    if (polygon === null) return;
    context.fillStyle = `rgba(20,36,28,${alpha})`;
    tracePolygon(polygon);
    context.fill();
  }

  /** The haze that sits on the horizon, over everything drawn so far. */
  function drawHaze(camera) {
    const horizon = horizonY(camera);
    const gradient = context.createLinearGradient(0, horizon - 130, 0, horizon + 150);
    gradient.addColorStop(0, rgba(FOG_RGB, 0));
    gradient.addColorStop(0.5, rgba(FOG_RGB, 0.38));
    gradient.addColorStop(1, rgba(FOG_RGB, 0));
    context.fillStyle = gradient;
    context.fillRect(0, horizon - 130, VIEW.width, 280);
  }

  function drawWorld(camera, terrain, world, aircraft, time) {
    drawSky(camera);
    drawSun(camera);
    drawClouds(camera, world.clouds);
    drawSea(camera);
    drawTerrain(camera, terrain);
    drawHaze(camera);
    drawAirstrip(camera, world);
    const run = world.state;
    for (let i = 0; i < run.rings.length; i += 1) {
      if (run.rings[i].passed) continue;
      drawRing(camera, run.rings[i], i === run.nextRing);
    }
    if (run.beacon.active) drawBeacon(camera, run.beacon, time);
    drawShadow(camera, aircraft, terrain);
  }

  return { resize, begin, end, drawWorld, horizonY, context };
}


