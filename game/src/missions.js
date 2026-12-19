// missions.js — four sorties over Lantern Island, each with a different goal:
// thread the rings, drop the cargo, beat the clock, or just go flying.
// A mission owns its objectives; main.js asks it what to show and when it ends.

import { terrainHeight, RUNWAY } from './terrain.js';

const ring = (x, y, z, r = 34) => ({ kind: 'ring', x, y, z, r, done: false });
const gate = (name, x, y, z) => ({ kind: 'checkpoint', name, x, y, z, r: 150, done: false });

export const MISSIONS = [
  {
    id: 'rings',
    title: 'Ring Slalom',
    brief: 'Thread 8 lantern rings over the island, in order, then land on runway 36.',
    detail: 'Gold ring is next. Bank hard, mind the stall, keep fuel for the landing.',
    timeLimit: 420,
    build: () => [
      ring(0, 150, 150),
      ring(-420, 210, -420),
      ring(-980, 330, -980),
      ring(-350, 260, -1650),
      ring(520, 300, -1500),
      ring(1080, 260, -760),
      ring(760, 180, 60),
      ring(180, 130, 430),
    ],
    finish: 'land',
  },
  {
    id: 'cargo',
    title: 'Harbour Cargo Drop',
    brief: 'Carry the crate to the beacon circle by Lantern Light, drop it with SPACE, then land.',
    detail: 'The crate drifts with your speed — release early, low and slow wins.',
    timeLimit: 480,
    build: () => [
      { kind: 'dropzone', name: 'Lantern Light drop circle', x: -1560, z: -120, r: 95, done: false },
    ],
    finish: 'land',
    cargo: true,
  },
  {
    id: 'dash',
    title: 'Checkpoint Dash',
    brief: 'Beat the clock through 5 checkpoints around the peaks, then stop on the runway.',
    detail: 'Full throttle burns fuel fast. The clock and the tank argue; you decide.',
    timeLimit: 300,
    build: () => [
      gate('Harbour Town', 640, 190, 990),
      gate('Tern Hills', 1350, 320, 250),
      gate('Gullspire', 950, 430, -1250),
      gate('Mount Cinder', -1150, 540, -950),
      gate('Lantern Light', -1680, 240, -260),
    ],
    finish: 'land',
  },
  {
    id: 'free',
    title: 'Free Flight',
    brief: 'No clock, no gates. Explore the island and land when you are ready.',
    detail: 'Press M for the menu. A clean landing still earns a grade.',
    timeLimit: 0,
    build: () => [],
    finish: 'land',
  },
];

export function startMission(definition) {
  return {
    def: definition,
    objectives: definition.build(),
    index: 0,
    elapsed: 0,
    score: 0,
    cargoState: definition.cargo ? 'aboard' : 'none', // aboard | falling | landed
    crate: null,
    dropGrade: null,
    message: definition.brief,
    messageUntil: 6,
    finished: false,
  };
}

export function currentObjective(mission) {
  return mission.objectives[mission.index] || null;
}

export function objectivePoint(mission, plane) {
  const obj = currentObjective(mission);
  if (obj) {
    return { x: obj.x, y: obj.y ?? terrainHeight(obj.x, obj.z) + 60, z: obj.z, label: objectiveLabel(mission) };
  }
  return {
    x: RUNWAY.x, y: RUNWAY.elevation + 40, z: (RUNWAY.zNear + RUNWAY.zFar) / 2,
    label: mission.def.id === 'free' ? 'Runway 36 — land when ready' : 'Land on runway 36',
  };
}

export function objectiveLabel(mission) {
  const obj = currentObjective(mission);
  if (!obj) return 'Land on runway 36';
  if (obj.kind === 'ring') return `Ring ${mission.index + 1} of ${mission.objectives.length}`;
  if (obj.kind === 'checkpoint') return `Checkpoint: ${obj.name}`;
  return obj.name;
}

function distance3(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

// Advance objectives; returns events (ring, checkpoint, crate-landed...).
export function stepMission(mission, plane, dt, previousPlane) {
  const events = [];
  if (mission.finished) return events;
  mission.elapsed += dt;
  const obj = currentObjective(mission);

  if (obj && obj.kind === 'ring') {
    // Passed when the segment flown this frame crosses the ring's disc.
    const before = distance3(previousPlane, obj);
    const after = distance3(plane, obj);
    if (after < obj.r || (before > obj.r && after < obj.r * 1.5 && crossedDisc(previousPlane, plane, obj))) {
      obj.done = true;
      mission.index++;
      mission.score += 250;
      events.push({ type: 'ring', index: mission.index, total: mission.objectives.length });
      say(mission, mission.index >= mission.objectives.length
        ? 'All rings threaded — bring her home to runway 36'
        : `Ring ${mission.index} clean. Next ring is gold.`);
    }
  } else if (obj && obj.kind === 'checkpoint') {
    if (distance3(plane, obj) < obj.r) {
      obj.done = true;
      mission.index++;
      const bonus = Math.max(60, 300 - Math.floor(mission.elapsed));
      mission.score += bonus;
      events.push({ type: 'checkpoint', name: obj.name, bonus });
      say(mission, mission.index >= mission.objectives.length
        ? 'All checkpoints — land and stop on runway 36'
        : `${obj.name} stamped. Next: ${objectiveLabel(mission)}`);
    }
  }

  if (mission.cargoState === 'falling' && mission.crate) {
    const crate = mission.crate;
    crate.vy -= 9.81 * dt * 0.55; // parachute drag
    crate.vy = Math.max(crate.vy, -7.5);
    crate.x += crate.vx * dt;
    crate.z += crate.vz * dt;
    crate.y += crate.vy * dt;
    crate.vx *= 1 - dt * 0.7;
    crate.vz *= 1 - dt * 0.7;
    const ground = terrainHeight(crate.x, crate.z);
    if (crate.y <= ground + 2) {
      crate.y = ground + 2;
      mission.cargoState = 'landed';
      const zone = mission.objectives[0];
      const miss = Math.hypot(crate.x - zone.x, crate.z - zone.z);
      mission.dropGrade = miss <= zone.r ? 'in the circle' : miss <= zone.r * 2 ? 'close — the boat crew can fetch it' : 'lost to the hillside';
      mission.score += miss <= zone.r ? 600 : miss <= zone.r * 2 ? 250 : 40;
      zone.done = true;
      mission.index = 1;
      events.push({ type: 'crate-landed', miss: Math.round(miss), grade: mission.dropGrade });
      say(mission, `Crate down ${Math.round(miss)} m from the beacon — ${mission.dropGrade}. Land on runway 36.`);
    }
  }
  return events;
}

function crossedDisc(a, b, ringObj) {
  // Ring planes face the course; a close pass either side counts as threading.
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
  return distance3(mid, ringObj) < ringObj.r;
}

export function dropCargo(mission, plane) {
  if (mission.cargoState !== 'aboard') return null;
  mission.cargoState = 'falling';
  mission.crate = {
    x: plane.x, y: plane.y - 3, z: plane.z,
    vx: Math.sin(plane.yaw) * plane.speed * 0.92,
    vz: -Math.cos(plane.yaw) * plane.speed * 0.92,
    vy: plane.verticalSpeed,
  };
  say(mission, 'Crate away — watch the parachute');
  return mission.crate;
}

export function say(mission, text, seconds = 4.5) {
  mission.message = text;
  mission.messageUntil = mission.elapsed + seconds;
}

// Final grade once the aircraft has stopped on the strip (or failed to).
export function gradeSortie(mission, plane, outcome) {
  const timeLeft = mission.def.timeLimit ? Math.max(0, mission.def.timeLimit - mission.elapsed) : 0;
  const fuelBonus = Math.round(plane.fuel * 4);
  const damagePenalty = Math.round(plane.damage * 6);
  const landingBonus = plane.touchdown
    ? Math.max(0, 400 - Math.round(plane.touchdown.sink * 55) - Math.round(plane.touchdown.centre * 4))
    : 0;
  const total = Math.max(0, mission.score + Math.round(timeLeft * 2) + fuelBonus + landingBonus - damagePenalty);
  const objectivesDone = mission.objectives.filter((o) => o.done).length;
  const complete = objectivesDone === mission.objectives.length;
  let grade = '—';
  if (outcome === 'landed' && complete) {
    grade = total >= 2400 ? 'S — Harbour Ace' : total >= 1800 ? 'A — Lantern Pilot'
      : total >= 1200 ? 'B — Steady Hand' : total >= 700 ? 'C — Safe Arrival' : 'D — Bent but Home';
  } else if (outcome === 'landed') grade = 'Incomplete sortie';
  return { total, fuelBonus, damagePenalty, landingBonus, timeLeft: Math.round(timeLeft), grade, complete, objectivesDone };
}
