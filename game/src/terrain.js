// terrain.js — the island of Lantern Skies: heightfield, runway, town, landmarks.
// One deterministic height function drives rendering, collision and the minimap,
// so what the pilot sees is exactly what the aircraft can hit.

export const SEA_LEVEL = 0;
export const RUNWAY = {
  x: 0, zNear: 640, zFar: 1420, halfWidth: 26, elevation: 7,
  heading: 0, // runway 36: take off and land toward the north (-z)
};
export const WORLD_RADIUS = 4200;

// Smooth deterministic value noise from layered sines (no tables, no assets).
function swell(x, z) {
  return (
    Math.sin(x * 0.0016 + z * 0.0009) * 34 +
    Math.sin(x * 0.0041 - z * 0.0027 + 1.7) * 15 +
    Math.sin((x + z) * 0.0091 + 4.2) * 5.5 +
    Math.sin(x * 0.021 - z * 0.016 + 0.6) * 1.8
  );
}

// Gaussian peaks that give the island its named high ground.
const PEAKS = [
  { x: -1150, z: -950, h: 300, r: 1050 },  // Mount Cinder
  { x: 950, z: -1250, h: 235, r: 900 },   // Gullspire
  { x: -1500, z: 500, h: 185, r: 850 },   // West Lantern ridge
  { x: 1350, z: 250, h: 150, r: 780 },    // Tern Hills
  { x: -350, z: -2100, h: 215, r: 950 },  // North cape
  { x: 500, z: 1900, h: 110, r: 800 },    // South pasture rise
];

function peakHeight(x, z) {
  let h = 0;
  for (const p of PEAKS) {
    const dx = x - p.x, dz = z - p.z;
    h += p.h * Math.exp(-(dx * dx + dz * dz) / (p.r * p.r));
  }
  return h;
}

// The harbour shelf: a broad low apron around the airfield and town.
function shelf(x, z) {
  const dx = (x - 260) / 1250, dz = (z - 1050) / 1050;
  return Math.exp(-(dx * dx + dz * dz));
}

export function terrainHeight(x, z) {
  const dist = Math.hypot(x, z + 200);
  const bearing = Math.atan2(z + 200, x);
  const coast = WORLD_RADIUS * (1 + 0.15 * Math.sin(bearing * 3 + 1.3) + 0.09 * Math.sin(bearing * 5 + 0.4));
  const island = Math.max(0, 1 - Math.pow(dist / coast, 2.4));
  let h = (peakHeight(x, z) + 36 + swell(x, z)) * island - 26 * (1 - island);
  // Flatten toward the harbour shelf so the field sits in a believable bowl.
  const s = shelf(x, z);
  h = h * (1 - s * 0.82) + 9 * s * 0.82;
  // Carve the runway strip and its apron dead flat.
  const rx = Math.abs(x - RUNWAY.x);
  const rz = z < RUNWAY.zNear ? RUNWAY.zNear - z : z > RUNWAY.zFar ? z - RUNWAY.zFar : 0;
  const rd = Math.hypot(Math.max(0, rx - RUNWAY.halfWidth - 46), rz);
  const flat = Math.max(0, 1 - rd / 260);
  const blend = flat * flat * (3 - 2 * flat);
  return h * (1 - blend) + RUNWAY.elevation * blend;
}

export function onRunway(x, z, margin = 0) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.halfWidth + margin &&
    z >= RUNWAY.zNear - margin && z <= RUNWAY.zFar + margin;
}

// Colour ramp: deep water, shallows, sand, pasture, forest, rock, snow.
export function terrainColour(h, slope, checker) {
  if (h < -14) return [16, 74, 104];
  if (h < -3) return [24, 102, 128];
  if (h < 1.5) return [64, 158, 160];
  if (h < 5) return [222, 198, 142];
  if (slope > 0.82) return h > 262 ? [228, 233, 238] : [122, 114, 104];
  if (h > 276) return [236, 240, 244];
  if (h > 186) return [134, 129, 113];
  if (h > 120) return checker ? [72, 114, 65] : [69, 110, 62];
  if (h > 42) return checker ? [90, 140, 69] : [86, 135, 66];
  return checker ? [112, 162, 80] : [108, 157, 77];
}

// Deterministic scatter so trees, houses and clouds are identical every run.
export function scatterSeed(n) {
  let s = (n * 2654435761) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildTrees(count = 900) {
  const rnd = scatterSeed(7101);
  const trees = [];
  let guard = 0;
  while (trees.length < count && guard++ < count * 30) {
    const x = (rnd() * 2 - 1) * 3300;
    const z = (rnd() * 2 - 1) * 3300 - 200;
    const h = terrainHeight(x, z);
    if (h < 6 || h > 190 || onRunway(x, z, 90)) continue;
    if (Math.hypot(x - 620, z - 980) < 330) continue; // keep the town clear
    trees.push({ x, z, h, size: 9 + rnd() * 9, tone: rnd() });
  }
  return trees;
}

export function buildTown() {
  const rnd = scatterSeed(4242);
  const houses = [];
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 9; col++) {
      if (rnd() < 0.22) continue;
      const x = 430 + col * 52 + (rnd() - 0.5) * 16;
      const z = 820 + row * 58 + (rnd() - 0.5) * 18;
      houses.push({
        x, z, w: 26 + rnd() * 14, d: 24 + rnd() * 12,
        h: 13 + rnd() * 20, hue: rnd(),
      });
    }
  }
  // Harbour warehouses and the two hangars beside the runway.
  houses.push({ x: 210, z: 1180, w: 64, d: 40, h: 18, hue: 0.08, hangar: true });
  houses.push({ x: 215, z: 1280, w: 64, d: 40, h: 18, hue: 0.55, hangar: true });
  houses.push({ x: -190, z: 900, w: 46, d: 34, h: 15, hue: 0.3, hangar: true });
  houses.push({ x: 880, z: 1330, w: 90, d: 44, h: 20, hue: 0.75 });
  houses.push({ x: 960, z: 1240, w: 70, d: 40, h: 16, hue: 0.2 });
  return houses;
}

export const LANDMARKS = [
  { name: 'Mount Cinder', x: -1150, z: -950 },
  { name: 'Gullspire', x: 950, z: -1250 },
  { name: 'Lantern Light', x: -1680, z: -260 },
  { name: 'Harbour Town', x: 640, z: 990 },
  { name: 'Tern Hills', x: 1350, z: 250 },
];

export const LIGHTHOUSE = { x: -1680, z: -260 };
export const TURBINES = [
  { x: -1420, z: 320 }, { x: -1280, z: 470 }, { x: -1150, z: 620 },
  { x: 1240, z: 60 }, { x: 1380, z: 210 },
];

export function buildClouds(count = 70) {
  const rnd = scatterSeed(9917);
  const clouds = [];
  for (let i = 0; i < count; i++) {
    clouds.push({
      x: (rnd() * 2 - 1) * 5200,
      z: (rnd() * 2 - 1) * 5200,
      y: 660 + rnd() * 380,
      r: 120 + rnd() * 190,
      puff: 3 + Math.floor(rnd() * 4),
      seed: rnd() * 10,
    });
  }
  return clouds;
}
