// The coast: one heightfield built once from the seed, then sampled by everything else. The
// airstrip sits on a flattened plateau near the shore; hills rise behind it, the sea spreads in
// front. Nothing here draws: the renderer asks for heights, normals and colours a cell at a time.

import { TERRAIN } from './config.js';
import { clamp, smoothstep } from './geo.js';
import { fbm, ridge } from './random.js';

/** The landscape's raw height in metres before the airstrip is levelled in. Positive is land. */
function rawHeight(x, z) {
  const nx = x / 3400;
  const nz = z / 3400;
  // Land to the north (negative z), sea to the south, with a wandering coastline.
  let land = -nz * 1.05 + Math.sin(nx * 2.2 + 0.6) * 0.32 + Math.sin(nx * 5.1 - 1.3) * 0.12;
  land += 0.5 * ridge(nx * 1.7, nz * 1.7, 4, 3);
  land += 0.22 * (fbm(nx * 4.2 + 11, nz * 4.2 - 7, 4, 9) - 0.5);
  // The headland the airstrip is on: a broad island bump that keeps the runway on dry ground.
  land += 0.85 * Math.exp(-((x * x + z * z) / (2 * 1500 * 1500)));

  if (land > 0.08) {
    const rise = smoothstep(0.08, 0.9, land);
    const hills = 0.35 + 0.65 * fbm(nx * 2.6 + 5, nz * 2.6 - 3, 5, 21);
    return 1.5 + rise * rise * 340 * hills;
  }
  // The seabed falls away fast past the shore, so the shallows read as a thin bright band.
  return -3 + land * 34;
}

/** rawHeight with the airstrip's plateau blended in: flat inside, raw again by its rim. */
function shapedHeight(x, z) {
  const height = rawHeight(x, z);
  const strip = TERRAIN.airstrip;
  const dx = Math.abs(x - strip.x) - strip.halfLength;
  const dz = Math.abs(z - strip.z) - strip.halfWidth;
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
  const blend = 1 - smoothstep(0, 170, outside);
  return height + (strip.y - height) * blend;
}

export function createTerrain(seed = 1) {
  const { samples, size, seaLevel } = TERRAIN;
  const spacing = size / (samples - 1);
  const origin = -size / 2;
  const heights = new Float32Array(samples * samples);

  for (let j = 0; j < samples; j += 1) {
    for (let i = 0; i < samples; i += 1) {
      const x = origin + i * spacing;
      const z = origin + j * spacing;
      heights[j * samples + i] = shapedHeight(x + seed * 13.7, z - seed * 7.3);
    }
  }

  /** Bilinear height of the field at a world point; outside the field, the edge value. */
  function heightAt(x, z) {
    const fx = clamp((x - origin) / spacing, 0, samples - 1.001);
    const fz = clamp((z - origin) / spacing, 0, samples - 1.001);
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const h00 = heights[j * samples + i];
    const h10 = heights[j * samples + i + 1];
    const h01 = heights[(j + 1) * samples + i];
    const h11 = heights[(j + 1) * samples + i + 1];
    return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
  }

  /** The unit surface normal at a world point, from the field's slopes. */
  function normalAt(x, z) {
    const d = spacing;
    const left = heightAt(x - d, z);
    const right = heightAt(x + d, z);
    const back = heightAt(x, z - d);
    const front = heightAt(x, z + d);
    const nx = left - right;
    const nz = back - front;
    const ny = 2 * d;
    const len = Math.hypot(nx, ny, nz) || 1;
    return { x: nx / len, y: ny / len, z: nz / len };
  }

  // Colours by height and slope, lit by the sun and quantised into a small table, so a frame
  // chooses strings instead of building them.
  const HEIGHT_BANDS = [0, 1, 3, 6, 12, 24, 45, 75, 110, 160, 220, 280];
  const LIGHT_BANDS = 6;
  const ramp = [
    [104, 176, 182], // shallow water over the shelf
    [214, 226, 214], // foam and wet sand
    [232, 214, 168], // beach
    [190, 195, 130], // dune grass
    [132, 158, 84], // meadow
    [96, 128, 66], // hillside
    [64, 100, 60], // forest
    [110, 106, 94], // rock
    [146, 138, 126], // high rock
    [186, 176, 158], // bare summit
  ];
  // The haze the distance fades into, as the scene's fog colour (232,189,140), quantised.
  const FOG_STEPS = 4;
  const FOG_RGB = [205, 220, 216];
  const table = [];
  for (let h = 0; h < HEIGHT_BANDS.length; h += 1) {
    for (let s = 0; s < 2; s += 1) {
      for (let f = 0; f < FOG_STEPS; f += 1) {
        const band = [];
        const fog = (f / (FOG_STEPS - 1)) * 0.88;
        for (let l = 0; l < LIGHT_BANDS; l += 1) {
          const base = ramp[Math.min(ramp.length - 1, Math.max(0, h - 1))];
          const rock = s === 1 ? [118, 111, 100] : base;
          const mix = s === 1 ? 0.55 : 0.0;
          const light = 0.42 + (l / (LIGHT_BANDS - 1)) * 0.78;
          const shade = (channel, index) => Math.round(
            (base[index] * (1 - mix) + rock[index] * mix) * light * (1 - fog) + FOG_RGB[channel] * fog,
          );
          band.push(`rgb(${Math.min(255, shade(0, 0))},${Math.min(255, shade(1, 1))},${Math.min(255, shade(2, 2))})`);
        }
        table.push(band);
      }
    }
  }

  /**
   * The drawn colour of a surface of this height, steepness (0 flat, 1 cliff), light (0..1) and
   * haze (0 near, 1 at the horizon).
   */
  function colorFor(height, steepness, light, fog = 0) {
    let band = 0;
    while (band < HEIGHT_BANDS.length - 1 && height > HEIGHT_BANDS[band + 1]) band += 1;
    const slope = steepness > 0.62 ? 1 : 0;
    const fogBand = Math.max(0, Math.min(FOG_STEPS - 1, Math.round(fog * (FOG_STEPS - 1))));
    const shade = Math.max(0, Math.min(LIGHT_BANDS - 1, Math.round(light * (LIGHT_BANDS - 1))));
    return table[(band * 2 + slope) * FOG_STEPS + fogBand][shade];
  }

  /** True when a point is under water. */
  function isWater(x, z) {
    return heightAt(x, z) < seaLevel;
  }

  /** The height a point rests on, never below the sea's surface. */
  function groundAt(x, z) {
    return Math.max(seaLevel, heightAt(x, z));
  }

  return { heightAt, normalAt, colorFor, isWater, groundAt, seaLevel, origin, spacing, samples };
}


