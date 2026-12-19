// aircraft.js — flight model for the Kestrel K-9 harbour plane.
// Arcade-honest physics: lift, stall, energy exchange, ground handling,
// fuel burn and damage. Controls answer at every speed; the numbers below
// are the whole tuning table, named so the outline reads like a spec sheet.

import { terrainHeight, onRunway, RUNWAY } from './terrain.js';

export const KESTREL = {
  stallSpeed: 27,        // m/s, clean wing
  stallSpeedFlaps: 21,   // m/s with flaps down
  rotateSpeed: 34,       // m/s to lift off comfortably
  maxSpeed: 118,         // m/s in a dive before the airframe complains
  cruiseSpeed: 68,
  engineThrust: 15.5,    // m/s^2 at full throttle, sea level
  dragBase: 0.00155,
  dragFlaps: 0.0011,
  dragGear: 0.0007,
  maxPitchRate: 0.85,    // rad/s at full elevator and healthy speed
  maxRollRate: 1.9,      // rad/s
  maxBank: 1.25,         // rad, beyond this the nose drops hard
  fuelCapacity: 100,     // percent units; a sortie is a fuel decision
  fuelBurnFull: 0.62,    // percent per second at full throttle
  gearHeight: 2.6,
};

export function newAircraft() {
  return {
    x: RUNWAY.x, y: RUNWAY.elevation + KESTREL.gearHeight, z: RUNWAY.zFar - 90,
    yaw: 0, pitch: 0, roll: 0,
    speed: 0, throttle: 0, rpm: 0.12,
    verticalSpeed: 0, gForce: 1,
    gearDown: true, flaps: 0, brakes: false,
    fuel: KESTREL.fuelCapacity, damage: 0,
    onGround: true, stalled: false, propAngle: 0,
    elevator: 0, aileron: 0, rudder: 0,
    touchdown: null, // { sink, speed, centre } of the last landing
  };
}

export function placeAircraft(plane, spot) {
  Object.assign(plane, newAircraft(), spot);
  return plane;
}

export function forwardVector(plane) {
  const cp = Math.cos(plane.pitch);
  return {
    x: Math.sin(plane.yaw) * cp,
    y: Math.sin(plane.pitch),
    z: -Math.cos(plane.yaw) * cp,
  };
}

export function headingDegrees(plane) {
  const deg = (plane.yaw * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

export function altitudeAgl(plane) {
  return plane.y - terrainHeight(plane.x, plane.z);
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const approach = (v, target, rate, dt) =>
  v + clamp(target - v, -rate * dt, rate * dt);

// One physics step. `controls` is { pitch, roll, throttleDelta, brake } in
// -1..1 units from input.js; events are returned for sound and scoring.
export function stepAircraft(plane, controls, dt) {
  const events = [];
  const K = KESTREL;
  plane.throttle = clamp(plane.throttle + controls.throttleDelta * dt * 0.55, 0, 1);
  if (plane.fuel <= 0) plane.throttle = 0;
  plane.rpm = approach(plane.rpm, 0.12 + plane.throttle * 0.88, 1.6, dt);
  plane.propAngle += dt * (6 + plane.rpm * 90);
  plane.brakes = !!controls.brake;

  const stallAt = plane.flaps ? K.stallSpeedFlaps : K.stallSpeed;
  const authority = clamp(plane.speed / 46, 0.18, 1); // controls bite with airflow
  plane.elevator = approach(plane.elevator, controls.pitch, 5.5, dt);
  plane.aileron = approach(plane.aileron, controls.roll, 6.5, dt);

  if (plane.onGround) {
    // Ground roll: steering fades in with speed, brakes and drag slow us.
    plane.roll = approach(plane.roll, 0, 3, dt);
    plane.yaw += plane.aileron * dt * clamp(plane.speed / 30, 0, 0.5);
    const thrust = plane.throttle * K.engineThrust * (plane.fuel > 0 ? 1 : 0);
    let accel = thrust - 0.0018 * plane.speed * plane.speed - 0.35;
    if (plane.brakes) accel -= 7.5;
    plane.speed = Math.max(0, plane.speed + accel * dt);
    plane.pitch = approach(plane.pitch, plane.speed > K.rotateSpeed && plane.elevator > 0.25 ? 0.16 : 0, 1.4, dt);
    const f = forwardVector(plane);
    plane.x += Math.sin(plane.yaw) * plane.speed * dt;
    plane.z += -Math.cos(plane.yaw) * plane.speed * dt;
    plane.y = terrainHeight(plane.x, plane.z) + K.gearHeight;
    plane.verticalSpeed = 0;
    plane.gForce = 1;
    plane.stalled = false;
    if (plane.speed >= K.rotateSpeed && plane.elevator > 0.2) {
      plane.onGround = false;
      plane.y += 1.2;
      events.push({ type: 'liftoff', speed: plane.speed });
    } else if (!onRunway(plane.x, plane.z, 4) && plane.speed > 22) {
      plane.damage += dt * 6; // rough ground shakes the airframe apart
      if (plane.damage > 55) events.push({ type: 'crash', reason: 'Ran off the strip at speed' });
    }
  } else {
    // Airborne: bank turns the nose, pitch trades speed for height.
    plane.roll = clamp(plane.roll + plane.aileron * K.maxRollRate * authority * dt, -K.maxBank, K.maxBank);
    if (Math.abs(controls.roll) < 0.05) plane.roll = approach(plane.roll, 0, 0.55 * dt + Math.abs(plane.roll) * 0.35 * dt, dt);
    const turnRate = (9.81 * Math.tan(clamp(plane.roll, -1.1, 1.1))) / Math.max(plane.speed, 24);
    plane.yaw += turnRate * dt;
    plane.rudder = clamp(turnRate * 1.4, -1, 1);

    const wasStalled = plane.stalled;
    plane.stalled = plane.speed < stallAt;
    if (plane.stalled && !wasStalled) events.push({ type: 'stall' });

    const pitchTarget = plane.stalled
      ? -0.42 // the nose drops whether the pilot likes it or not
      : clamp(plane.pitch + plane.elevator * K.maxPitchRate * authority * dt, -0.85, 0.72);
    plane.pitch = plane.stalled ? approach(plane.pitch, pitchTarget, 1.1, dt) : pitchTarget;

    const dragK = K.dragBase + (plane.flaps ? K.dragFlaps : 0) + (plane.gearDown ? K.dragGear : 0)
      + Math.abs(Math.sin(plane.roll)) * 0.0009;
    const thrust = plane.throttle * K.engineThrust * (plane.fuel > 0 ? 1 : 0);
    const gravityAlongPath = -9.81 * Math.sin(plane.pitch);
    plane.speed += (thrust - dragK * plane.speed * plane.speed + gravityAlongPath) * dt;
    plane.speed = clamp(plane.speed, 6, K.maxSpeed + 26);
    if (plane.speed > K.maxSpeed) plane.damage += dt * 2.2; // overspeed shudder

    const f = forwardVector(plane);
    const sink = plane.stalled ? 9.5 : Math.max(0, (stallAt + 6 - plane.speed)) * 0.22;
    plane.verticalSpeed = f.y * plane.speed - sink;
    plane.x += f.x * plane.speed * dt;
    plane.z += f.z * plane.speed * dt;
    plane.y += plane.verticalSpeed * dt;
    plane.gForce = 1 / Math.max(0.35, Math.cos(plane.roll)) + plane.elevator * authority * 0.7;
    if (plane.gForce > 4.6) plane.damage += dt * 5;

    const ground = terrainHeight(plane.x, plane.z);
    const belly = plane.gearDown ? K.gearHeight : 1.1;
    if (plane.y <= ground + belly) {
      plane.y = ground + belly;
      events.push(landOrCrash(plane, ground));
    }
  }

  // Fuel: full throttle is a decision, cruise is the default.
  if (plane.fuel > 0 && plane.rpm > 0.2) {
    plane.fuel = Math.max(0, plane.fuel - dt * K.fuelBurnFull * Math.pow(plane.throttle, 1.6) - dt * 0.012);
    if (plane.fuel === 0) events.push({ type: 'fuel-empty' });
  }
  plane.damage = clamp(plane.damage, 0, 100);
  return events;
}

// Decide whether a ground contact is a landing, a hard arrival or a crash.
function landOrCrash(plane, ground) {
  const sink = -plane.verticalSpeed;
  const bank = Math.abs(plane.roll);
  const onStrip = onRunway(plane.x, plane.z, 2);
  const water = ground < 1.5;
  plane.touchdown = { sink, speed: plane.speed, centre: Math.abs(plane.x), onStrip };
  if (water) return { type: 'crash', reason: 'Ditched in the harbour' };
  if (!plane.gearDown) {
    plane.damage += 34;
    plane.onGround = true;
    plane.speed *= 0.55;
    return plane.damage >= 100
      ? { type: 'crash', reason: 'Belly landing tore the Kestrel apart' }
      : { type: 'hard-landing', reason: 'Gear-up belly landing' };
  }
  if (sink > 9 || bank > 0.55 || plane.speed > 86) {
    plane.damage = 100;
    return { type: 'crash', reason: sink > 9 ? 'Flew it into the ground' : 'Touched down out of shape' };
  }
  if (sink > 4.6 || !onStrip) {
    plane.damage += onStrip ? 14 : 22;
    plane.onGround = true;
    plane.pitch = 0;
    return { type: 'hard-landing', reason: onStrip ? 'Hard arrival — check the gear' : 'Off-strip landing on rough ground' };
  }
  plane.onGround = true;
  plane.pitch = 0;
  plane.roll = 0;
  return { type: 'landing', sink, speed: plane.speed, centre: Math.abs(plane.x) };
}

export function toggleGear(plane) {
  if (plane.onGround) return 'Gear stays down on the ground';
  plane.gearDown = !plane.gearDown;
  return plane.gearDown ? 'Gear down — three greens' : 'Gear up';
}

export function toggleFlaps(plane) {
  plane.flaps = plane.flaps ? 0 : 1;
  return plane.flaps ? 'Flaps down — slower, draggier' : 'Flaps up';
}
