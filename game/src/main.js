// Boot and the one loop. The world (terrain, aircraft, run) is built from a seed, input is read
// once a frame, the simulation advances in fixed 1/60 s steps, and then the scene, the aircraft
// and the HUD paint what is there. The game moves between the title, flying, paused, the sortie's
// end and the crash screen.
//
// ?seed=N fixes the coast and the course. ?shot=title|course|cockpit|approach stages one frame
// for a screenshot instead of running the loop (see shots.js).

import { BEST_KEY, MAX_FRAME, STEP } from './config.js';
import { clamp } from './geo.js';
import { createAircraft } from './physics.js';
import { createAudio } from './audio.js';
import { createInput, ACTION_CAMERA, ACTION_CONFIRM, ACTION_DROP, ACTION_PAUSE } from './input.js';
import { createCamera, CAMERA_COCKPIT } from './render/camera.js';
import { createScene } from './render/scene.js';
import { drawAircraft, drawCockpit, drawCrash } from './render/aircraft.js';
import { createHud } from './render/hud.js';
import { createTerrain } from './terrain.js';
import { createWorld, PHASE_COMPLETE, PHASE_DROP } from './world.js';
import { stageShot } from './shots.js';

const SCREEN_TITLE = 'title';
const SCREEN_PLAY = 'play';
const SCREEN_PAUSED = 'paused';
const SCREEN_OVER = 'over';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const terrain = createTerrain(seed);
const aircraft = createAircraft(terrain);
const world = createWorld(terrain, seed);
const camera = createCamera();
const scene = createScene(canvas);
const hud = createHud();
const input = createInput(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

let best = readBest();
let screen = SCREEN_TITLE;
let dropPending = false;
let accumulator = 0;
let last = performance.now();
let visualTime = 0;
let crashTime = 0;

function resize() {
  const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
  scene.resize(window.innerWidth, window.innerHeight, ratio);
}

function announce(text) {
  status.textContent = text;
}

function paint() {
  const time = screen === SCREEN_PLAY || screen === SCREEN_PAUSED ? world.state.time : visualTime;
  scene.begin();
  scene.drawWorld(camera, terrain, world, aircraft, time);
  if (world.state.crashed) drawCrash(scene.context, camera, aircraft.state.position, visualTime - crashTime);
  else if (camera.state.mode === CAMERA_COCKPIT) drawCockpit(scene.context, camera, aircraft, time, world.state.fuel / 100);
  else drawAircraft(scene.context, camera, aircraft, time);
  if (screen === SCREEN_TITLE) hud.drawTitle(scene.context, best);
  else if (screen === SCREEN_PAUSED) hud.drawPaused(scene.context);
  else {
    hud.draw(scene.context, camera, aircraft, world, time);
    if (screen === SCREEN_OVER) hud.drawCrash(scene.context, world, best);
    else if (world.state.phase === PHASE_COMPLETE) hud.drawSortieEnd(scene.context, world);
  }
  scene.end();
}

function startRun() {
  audio.start();
  world.resetRun(aircraft);
  camera.snap(aircraft);
  accumulator = 0;
  screen = SCREEN_PLAY;
  announce('Tidewing. Fly the markers, drop the crate, land on the strip.');
}

function finishRun() {
  if (world.state.score > best) {
    best = world.state.score;
    saveBest(best);
  }
  screen = SCREEN_OVER;
  crashTime = visualTime;
  audio.crash();
  announce(`Crashed: ${world.state.crashReason}. Score ${world.state.score}.`);
}

function handleActions(actions) {
  if (screen === SCREEN_TITLE && actions & ACTION_CONFIRM) startRun();
  else if (screen === SCREEN_OVER && actions & ACTION_CONFIRM) startRun();
  else if (screen === SCREEN_PLAY) {
    if (actions & ACTION_PAUSE) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & ACTION_CAMERA) {
      camera.toggleMode();
    } else if (actions & ACTION_CONFIRM && world.state.phase === PHASE_COMPLETE) {
      world.nextSortie(aircraft);
      announce(world.state.briefing);
    } else if (actions & ACTION_DROP) {
      dropPending = true;
    }
  } else if (screen === SCREEN_PAUSED && actions & (ACTION_PAUSE | ACTION_CONFIRM)) {
    screen = SCREEN_PLAY;
    announce('Flying.');
  }
}

function stepGame(dt) {
  const stick = input.stick();
  const throttle = world.state.engine ? clamp(aircraft.state.throttle, 0, 1) : 0;
  aircraft.step(dt, { pitch: stick.pitch, roll: stick.roll, rudder: input.rudder(), throttle });
  const result = world.update(dt, aircraft, { drop: dropPending && world.state.phase === PHASE_DROP });
  dropPending = false;
  if (result.ring) audio.ring();
  if (result.dropped) audio.crate();
  if (result.landed) {
    audio.touchdown();
    announce(`Sortie complete. Score ${world.state.score}.`);
  }
  if (result.crashed) finishRun();
}

function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = Math.min((now - last) / 1000, MAX_FRAME);
  last = now;
  visualTime += elapsed;

  const actions = input.takeActions();
  handleActions(actions);
  aircraft.state.throttle = clamp(aircraft.state.throttle + input.takeThrottle(), 0, 1);

  if (screen === SCREEN_PLAY) {
    accumulator += elapsed;
    while (accumulator >= STEP) {
      stepGame(STEP);
      accumulator -= STEP;
      if (screen !== SCREEN_PLAY) break;
    }
  } else {
    accumulator = 0;
  }

  camera.update(aircraft, elapsed, terrain);
  audio.update(aircraft.state.throttle, aircraft.state.speed, world.state.engine, aircraft.state.stalled);
  paint();
}

function runShot(name) {
  const staged = stageShot(name, { aircraft, world, camera, terrain });
  screen = staged === 'title' ? SCREEN_TITLE : SCREEN_PLAY;
  let painted = 0;
  function paintShot() {
    paint();
    painted += 1;
    if (painted < 2) requestAnimationFrame(paintShot);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paintShot);
  // Setting a canvas's width clears it: a resize after the frame was painted repaints it.
  window.addEventListener('resize', () => {
    if (window.__shotReady) paint();
  });
}

resize();
window.addEventListener('resize', resize);
// A handle on the running world for the browser's console (and the screenshot tool).
window.__tidewing = { aircraft, world, camera, terrain, input };

if (shot) {
  runShot(shot);
} else {
  world.resetRun(aircraft);
  camera.snap(aircraft);
  announce('Tidewing. Press Space to fly.');
  requestAnimationFrame(frame);
}


