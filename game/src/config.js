// Every tuning number and colour of Tidewing in one place. The view is a fixed 1280x720
// logical area the renderer scales to the window, the simulation runs on a fixed 1/60 s step,
// and the flight model is arcade first: the aircraft goes where its nose points, and speed,
// bank and throttle decide how well it can hold that.

/** The logical view: every screen coordinate in the renderer is in these units. */
export const VIEW = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds. */
export const STEP = 1 / 60;

/** The longest frame the loop catches up on; a longer stall is dropped, not replayed. */
export const MAX_FRAME = 0.25;

/** Vertical field of view and the near plane (metres) the projection clips at. */
export const FOV_Y = (62 * Math.PI) / 180;
export const NEAR = 0.7;

/** The aircraft: a single-engine floatplane, the Sandpiper. Speeds are m/s, rates rad/s. */
export const PLANE = {
  stallSpeed: 24,
  cruiseSpeed: 52,
  maxSpeed: 96,
  thrust: 13.5,
  drag: 0.00152,
  inducedDrag: 0.0000125,
  pitchRate: 1.05,
  rollRate: 2.35,
  yawRate: 0.55,
  turnFactor: 1.95,
  gravity: 9.81,
  /** How hard the nose drops once the wing is below its stall speed. */
  stallDrop: 0.9,
  /** Hull stress, in percent a second at 6 g and beyond. */
  stressLimit: 6,
  stressRate: 2.2,
  /** Below this speed a touchdown is a landing, above it a crash. */
  landingSpeed: 34,
  landingSink: 3.2,
};

/** Fuel and the gauges. A full tank lasts about eight minutes at full throttle. */
export const FUEL = {
  capacity: 100,
  idleBurn: 0.16,
  throttleBurn: 0.22,
  refuel: 55,
};

/** The terrain: an 8 km coastal square sampled once into a heightfield. */
export const TERRAIN = {
  size: 8192,
  samples: 320,
  seaLevel: 0,
  /** The airstrip's plateau, flattened around the runway. */
  airstrip: { x: 0, z: 950, y: 7, halfLength: 150, halfWidth: 190 },
  runway: { length: 170, width: 18, heading: 0 },
};

/** How the terrain is drawn: cells of this many metres, out to this radius. */
export const SCENE = {
  cell: 42,
  radius: 30,
  fogStart: 700,
  fogEnd: 2400,
};

/** The camera: a chase view behind the aircraft, or the cockpit. */
export const CAMERA = {
  chaseBack: 15,
  chaseUp: 4.4,
  chasePitch: 0.15,
  chaseLag: 9,
  cockpitUp: 1.05,
  cockpitForward: 1.9,
  rollShare: 0.4,
};

/** The golden-hour palette: warm haze, a teal sea, sunlit greens. */
export const PALETTE = {
  backdrop: '#0d1620',
  skyTop: '#1d4a73',
  skyMid: '#7fa9c6',
  skyHorizon: '#ffd7a1',
  sun: '#ffe8b8',
  sunGlow: 'rgba(255,206,130,0.55)',
  fog: '#cddcd8',
  seaDeep: '#17505f',
  seaShallow: '#3f9aa0',
  seaFoam: '#cfe6df',
  sand: '#e3cfa0',
  grass: '#7d9450',
  grassDark: '#4c6b3c',
  forest: '#3a5936',
  rock: '#8b8378',
  rockLight: '#b3a894',
  runway: '#3a3d42',
  runwayLine: '#e8e4d8',
  panel: 'rgba(14,22,30,0.72)',
  panelEdge: 'rgba(255,232,184,0.28)',
  ink: '#f4ead6',
  inkDim: '#a9b4b8',
  amber: '#ffc46b',
  green: '#8fe08a',
  red: '#ff7b6b',
  cyan: '#7fd8e8',
  ring: '#ffd166',
  ringAhead: '#7fe8a8',
  beacon: '#ff6b5a',
};

export const FONT = {
  hud: '600 15px "Consolas", "Menlo", "DejaVu Sans Mono", monospace',
  label: '600 12px "Consolas", "Menlo", "DejaVu Sans Mono", monospace',
  box: '700 26px "Consolas", "Menlo", "DejaVu Sans Mono", monospace',
  title: '700 64px "Georgia", "Palatino", serif',
  subtitle: '400 22px "Georgia", "Palatino", serif',
  prompt: '600 20px "Consolas", "Menlo", monospace',
};

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'tidewing.best';





