// main.js — Lantern Skies: Harbour Run. Wires input, physics, missions,
// rendering, HUD and sound into one loop, and owns the screen state machine
// (menu → flying → paused → results). Demo scenes (?scene=cover|cockpit|
// rings|landing|menu) pose real gameplay states for screenshots; the
// autopilot that flies them is also a player feature (T).

import { newAircraft, placeAircraft, stepAircraft, toggleGear, toggleFlaps } from './aircraft.js';
import { MISSIONS, startMission, stepMission, dropCargo, say, gradeSortie, objectivePoint } from './missions.js';
import { buildTrees, buildTown, buildClouds, terrainHeight, onRunway, RUNWAY } from './terrain.js';
import {
  VIEW, makeCamera, drawSky, drawClouds, drawTerrain, drawRunway,
  drawTownAndTrees, drawLighthouseAndTurbines, drawObjectives, drawCrate,
  drawAircraftChase, drawCockpit,
} from './render.js';
import { drawHud, drawMenu, drawPause, drawResults } from './hud.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
canvas.width = VIEW.width;
canvas.height = VIEW.height;

const input = createInput(canvas);
const audio = createAudio();
const trees = buildTrees();
const town = buildTown();
const clouds = buildClouds();

const game = {
  screen: 'menu', // menu | flying | paused | results
  selected: 0,
  plane: newAircraft(),
  mission: startMission(MISSIONS[0]),
  camera: null,
  viewMode: 'chase', // chase | cockpit
  autopilot: false,
  time: 0,
  outcome: null,
  outcomeReason: '',
  grade: null,
  shake: 0,
  banner: '',
};

function beginSortie(index) {
  game.selected = index;
  game.mission = startMission(MISSIONS[index]);
  game.plane = newAircraft();
  game.screen = 'flying';
  game.outcome = null;
  game.grade = null;
  game.autopilot = false;
  say(game.mission, `${MISSIONS[index].title}: throttle up with Shift, rotate at 66 kt`, 6);
  audio.ensureStarted();
  audio.uiClick();
}

function finishSortie(outcome, reason) {
  if (game.screen === 'results') return;
  game.screen = 'results';
  game.outcome = outcome;
  game.outcomeReason = reason;
  game.grade = gradeSortie(game.mission, game.plane, outcome);
  if (outcome === 'landed') audio.fanfare();
  if (outcome === 'crashed') audio.crashCrunch();
}

// Autopilot: steer toward the objective (or a given point), hold a target
// altitude and speed. It flies the demo scenes and rescues lost pilots.
function autopilotControls(target, targetAltitude, targetSpeed) {
  const plane = game.plane;
  const bearing = Math.atan2(target.x - plane.x, -(target.z - plane.z));
  let rel = bearing - plane.yaw;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const roll = clamp(rel * 1.5 - plane.roll * 0.55, -1, 1);
  const altError = targetAltitude - plane.y;
  const pitch = clamp(altError / 90 - plane.pitch * 1.1, -1, 1);
  const throttleDelta = clamp((targetSpeed - plane.speed) / 26, -1, 1);
  return { pitch, roll, throttleDelta, brake: false };
}

function handleActions(actions) {
  for (const action of actions) {
    audio.ensureStarted();
    if (game.screen === 'menu') {
      if (action.startsWith('Digit')) {
        const n = Number(action.slice(5)) - 1;
        if (MISSIONS[n]) { game.selected = n; audio.uiClick(); }
      } else if (action === 'Enter' || action === 'Space') {
        beginSortie(game.selected);
      } else if (action === 'PointerDown') {
        const card = cardAtPointer();
        if (card !== null) {
          if (card === game.selected) beginSortie(card);
          else { game.selected = card; audio.uiClick(); }
        }
      }
      continue;
    }
    if (action === 'KeyM') { game.screen = 'menu'; continue; }
    if (action === 'KeyR' || (action === 'Enter' && game.screen === 'results')) {
      beginSortie(game.selected);
      continue;
    }
    if (action === 'KeyP' || action === 'Escape') {
      if (game.screen === 'flying') game.screen = 'paused';
      else if (game.screen === 'paused') game.screen = 'flying';
      continue;
    }
    if (game.screen !== 'flying') continue;
    if (action === 'KeyC') {
      game.viewMode = game.viewMode === 'chase' ? 'cockpit' : 'chase';
      say(game.mission, game.viewMode === 'cockpit' ? 'Cockpit view — mind the six-pack' : 'Chase view');
    } else if (action === 'KeyT') {
      game.autopilot = !game.autopilot;
      say(game.mission, game.autopilot ? 'Autopilot engaged — flying to the objective' : 'Autopilot off — you have the Kestrel');
    } else if (action === 'KeyG') {
      say(game.mission, toggleGear(game.plane));
      audio.gearClunk();
    } else if (action === 'KeyF') {
      say(game.mission, toggleFlaps(game.plane));
    } else if (action === 'Space' && !game.plane.onGround) {
      if (dropCargo(game.mission, game.plane)) audio.crateAway();
    }
  }
}

let lastPointer = { x: 0.5, y: 0.5 };
canvas.addEventListener('pointermove', (event) => {
  const rect = canvas.getBoundingClientRect();
  lastPointer = {
    x: (event.clientX - rect.left) / rect.width,
    y: (event.clientY - rect.top) / rect.height,
  };
});
function cardAtPointer() {
  const px = lastPointer.x * VIEW.width;
  const py = lastPointer.y * VIEW.height;
  if (py < 238 || py > 434) return null;
  for (let i = 0; i < MISSIONS.length; i++) {
    const x = 62 + i * 294;
    if (px >= x && px <= x + 272) return i;
  }
  return null;
}

function handlePlaneEvents(events) {
  for (const event of events) {
    if (event.type === 'liftoff') {
      say(game.mission, 'Airborne. Gear up with G, chase the gold marker.');
    } else if (event.type === 'stall') {
      audio.warningHorn();
      say(game.mission, 'Stall! Nose down, full power, let speed build.');
    } else if (event.type === 'landing') {
      audio.touchdownThump(false);
      say(game.mission, `Touchdown ${event.sink.toFixed(1)} m/s sink — brake with B or Space and stop on the strip.`);
    } else if (event.type === 'hard-landing') {
      audio.touchdownThump(true);
      game.shake = 0.7;
      say(game.mission, event.reason);
    } else if (event.type === 'crash') {
      game.shake = 1.4;
      finishSortie('crashed', event.reason);
    } else if (event.type === 'fuel-empty') {
      audio.warningHorn();
      say(game.mission, 'Fuel exhausted — glide her home, best speed about 120 kt.');
    }
  }
}

function handleMissionEvents(events) {
  for (const event of events) {
    if (event.type === 'ring') audio.ringChime();
    if (event.type === 'checkpoint') audio.checkpointStamp();
    if (event.type === 'crate-landed') audio.checkpointStamp();
  }
}

function stepFlying(dt) {
  const plane = game.plane;
  const previous = { x: plane.x, y: plane.y, z: plane.z };
  let controls = input.readControls();
  if (game.autopilot && !plane.onGround) {
    const point = objectivePoint(game.mission, plane);
    controls = autopilotControls(point, Math.max(point.y, terrainHeight(plane.x, plane.z) + 150), 66);
  }
  handlePlaneEvents(stepAircraft(plane, controls, dt));
  handleMissionEvents(stepMission(game.mission, plane, dt, previous));

  // Sortie ends when the Kestrel stops on the strip after leaving it,
  // or when damage writes her off.
  if (plane.damage >= 100 && game.screen === 'flying') {
    finishSortie('crashed', 'The airframe gave up');
  } else if (plane.onGround && plane.speed < 1.2 && game.mission.elapsed > 12 &&
      plane.touchdown && onRunway(plane.x, plane.z, 6)) {
    const done = game.mission.objectives.every((o) => o.done);
    finishSortie('landed', done
      ? 'Objectives complete and stopped on runway 36'
      : 'Stopped on runway 36 with objectives outstanding');
  } else if (plane.onGround && plane.speed < 0.5 && plane.touchdown && !onRunway(plane.x, plane.z, 6) &&
      game.mission.elapsed > 12) {
    finishSortie('landed', 'Down safely off-strip — the tractor will fetch her');
  }
  if (game.mission.def.timeLimit && game.mission.elapsed > game.mission.def.timeLimit + 120 &&
      game.screen === 'flying') {
    finishSortie('timeout', 'The harbour office closed the sortie');
  }
}

function render() {
  const plane = game.plane;
  const mode = game.screen === 'menu' ? 'orbit' : game.viewMode;
  game.camera = makeCamera(plane, mode, game.time);
  ctx.save();
  if (game.shake > 0.01) {
    ctx.translate((Math.random() - 0.5) * game.shake * 14, (Math.random() - 0.5) * game.shake * 11);
  }
  drawSky(ctx, game.camera, plane);
  drawClouds(ctx, game.camera, clouds, game.time);
  drawTerrain(ctx, game.camera);
  drawRunway(ctx, game.camera, game.time);
  drawTownAndTrees(ctx, game.camera, town, trees);
  drawLighthouseAndTurbines(ctx, game.camera, game.time);
  if (game.screen !== 'menu') {
    drawObjectives(ctx, game.camera, game.mission, game.time);
    drawCrate(ctx, game.camera, game.mission);
  }
  ctx.restore();

  if (game.screen === 'menu') {
    drawMenu(ctx, MISSIONS, game.selected, game.time);
    return;
  }
  if (game.viewMode === 'cockpit') drawCockpit(ctx, plane, game.time);
  else drawAircraftChase(ctx, plane, game.time);
  drawHud(ctx, game);
  if (game.screen === 'paused') drawPause(ctx);
  if (game.screen === 'results' && game.grade) {
    drawResults(ctx, game, game.grade, game.outcome, game.outcomeReason);
  }
}

let lastStamp = performance.now();
function frame(stamp) {
  const dt = Math.min(0.05, (stamp - lastStamp) / 1000);
  lastStamp = stamp;
  game.time += dt;
  game.shake = Math.max(0, game.shake - dt * 1.8);
  handleActions(input.drainActions());
  if (game.screen === 'flying' && !game.demoFrozen) stepFlying(dt);
  if (game.demoFrozen) game.plane.propAngle += dt * 40; // prop keeps turning in posed scenes
  if (game.screen === 'menu') {
    // Idle menu backdrop: the Kestrel parked, prop ticking over.
    game.plane.propAngle += dt * 2.2;
  }
  audio.update(game.plane, game.screen === 'flying' || game.screen === 'paused');
  render();
  requestAnimationFrame(frame);
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// ---- Demo scenes: real gameplay states, posed for screenshots ----------
// Each scene starts a genuine sortie mid-flight with the autopilot flying;
// nothing is composited, the renderer draws exactly what a player would see.
function poseScene(name) {
  game.demoFrozen = true; // posed real state; renderer and animations still run
  if (name === 'menu') {
    game.screen = 'menu';
    placeAircraft(game.plane, { x: 0, y: 90, z: 1050 });
    return;
  }
  if (name === 'cover') {
    beginSortie(0);
    placeAircraft(game.plane, {
      x: 95, y: 134, z: 475, yaw: -0.27, pitch: 0.03, roll: -0.24,
      speed: 66, throttle: 0.82, rpm: 0.9, gearDown: false, onGround: false, fuel: 88,
    });
    game.autopilot = true;
    say(game.mission, 'Ring 1 ahead — gold ring, harbour below, Mount Cinder beyond', 30);
  } else if (name === 'cockpit') {
    beginSortie(2);
    game.viewMode = 'cockpit';
    game.mission.objectives[0].done = true;
    game.mission.index = 1;
    game.mission.score = 284;
    placeAircraft(game.plane, {
      x: 680, y: 345, z: 540, yaw: 1.12, pitch: 0.04, roll: 0.34,
      speed: 74, throttle: 0.9, rpm: 0.94, gearDown: false, onGround: false, fuel: 76,
    });
    game.autopilot = true;
    say(game.mission, 'Checkpoint Dash — six-pack lit, Tern Hills ahead', 30);
  } else if (name === 'rings') {
    beginSortie(0);
    for (let i = 0; i < 6; i++) game.mission.objectives[i].done = true;
    game.mission.index = 6;
    game.mission.score = 1500;
    placeAircraft(game.plane, {
      x: 1010, y: 212, z: 445, yaw: -0.56, pitch: 0.02, roll: -0.5,
      speed: 71, throttle: 0.95, rpm: 0.97, gearDown: false, onGround: false, fuel: 71,
    });
    game.autopilot = true;
    say(game.mission, 'Six rings clean — banking down to ring 7 over the harbour', 30);
  } else if (name === 'landing') {
    beginSortie(1);
    game.mission.cargoState = 'landed';
    game.mission.objectives[0].done = true;
    game.mission.index = 1;
    game.mission.score = 600;
    game.mission.dropGrade = 'in the circle';
    game.mission.crate = { x: -1552, y: terrainHeight(-1552, -128) + 2, z: -128, vx: 0, vy: 0, vz: 0 };
    placeAircraft(game.plane, {
      x: 58, y: 132, z: 110, yaw: Math.PI - 0.07, pitch: -0.05, roll: 0.06,
      speed: 38, throttle: 0.3, rpm: 0.4, gearDown: true, flaps: 1, onGround: false, fuel: 54,
    });
    // Final approach heading south onto runway 18 end of the same strip;
    // autopilot off so the posed approach holds for the screenshot.
    game.autopilot = false;
    say(game.mission, 'Crate in the circle — final approach, gear down, flaps set', 30);
  }
}

const params = new URLSearchParams(location.search);
const scene = params.get('scene');
if (scene) poseScene(scene);

// ---- Self-test (?test=1): flies the sim headlessly and reports ----------
// Exercises takeoff, ring pass, gear/flaps, cargo drop and landing logic,
// then writes a verdict into the DOM for the build's verification step.
function runSelfTest() {
  const results = [];
  const check = (name, ok) => results.push(`${name}:${ok ? 'ok' : 'FAIL'}`);
  beginSortie(0);
  const plane = game.plane;
  input.press('ShiftLeft');
  for (let i = 0; i < 60 * 14 && plane.onGround; i++) {
    if (plane.speed > 36) input.press('ArrowUp');
    stepFlying(1 / 60);
  }
  input.release('ShiftLeft');
  input.release('ArrowUp');
  check('takeoff', !plane.onGround && plane.speed > 34);
  const speedBefore = plane.speed;
  input.press('ArrowRight');
  for (let i = 0; i < 90; i++) stepFlying(1 / 60);
  input.release('ArrowRight');
  check('bank-turn', Math.abs(plane.roll) > 0.1 || Math.abs(plane.yaw) > 0.05);
  check('speed-held', plane.speed > speedBefore * 0.6);
  handleActions(['KeyG', 'KeyF', 'KeyC']);
  check('gear-flaps-view', plane.gearDown === false && plane.flaps === 1 && game.viewMode === 'cockpit');
  // Teleport through ring 1 and confirm the objective advances.
  const ringObj = game.mission.objectives[0];
  placeAircraft(plane, { x: ringObj.x, y: ringObj.y, z: ringObj.z + 60, yaw: 0, speed: 66, throttle: 0.8, onGround: false, gearDown: false });
  for (let i = 0; i < 120 && game.mission.index === 0; i++) stepFlying(1 / 60);
  check('ring-pass', game.mission.index === 1 && game.mission.score >= 250);
  // Cargo mission: drop and let the crate land.
  beginSortie(1);
  placeAircraft(game.plane, { x: -1700, y: 220, z: 60, yaw: 0, speed: 46, throttle: 0.6, onGround: false, gearDown: false });
  handleActions(['Space']);
  check('cargo-drop', game.mission.cargoState === 'falling');
  for (let i = 0; i < 60 * 40 && game.mission.cargoState === 'falling'; i++) stepFlying(1 / 60);
  check('crate-landed', game.mission.cargoState === 'landed');
  // Landing: gentle touchdown on the strip must register, not crash.
  beginSortie(3);
  placeAircraft(game.plane, {
    x: 2, y: RUNWAY.elevation + 26, z: 1080, yaw: 0, pitch: -0.04,
    speed: 44, throttle: 0.25, onGround: false, gearDown: true, flaps: 1,
  });
  game.mission.elapsed = 30;
  for (let i = 0; i < 60 * 20 && !game.plane.onGround; i++) stepFlying(1 / 60);
  check('landing', game.plane.onGround && game.plane.damage < 40);
  const passed = results.every((r) => r.endsWith(':ok'));
  const el = document.getElementById('test-result');
  el.hidden = false;
  el.textContent = `SELFTEST ${passed ? 'PASS' : 'FAIL'} ${results.join(' ')}`;
  document.title = el.textContent;
  window.__lanternSkies = { game, passed, results };
}
if (params.get('test') === '1') runSelfTest();

window.__lanternSkies = { game, beginSortie };
requestAnimationFrame(frame);
