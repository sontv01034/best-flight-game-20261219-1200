// render.js — paints Lantern Island and the Kestrel with plain Canvas 2D.
// A software projector turns the heightfield, town, rings and runway into
// painter-sorted polygons; the aircraft is drawn as a built-looking vector
// model in chase view and as a lit instrument panel in cockpit view.

import {
  terrainHeight, terrainColour, RUNWAY, LIGHTHOUSE, TURBINES, onRunway,
} from './terrain.js';
import { forwardVector } from './aircraft.js';

export const VIEW = { width: 1280, height: 800 };
const SUN = normalize({ x: -0.55, y: 0.62, z: -0.45 });

function normalize(v) {
  const m = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / m, y: v.y / m, z: v.z / m };
}
function cross(a, b) {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}
function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }

// Camera basis from the aircraft's attitude; chase view softens roll/pitch
// so the horizon stays readable while the aircraft banks inside the frame.
export function makeCamera(plane, mode, time) {
  const roll = mode === 'cockpit' ? plane.roll : plane.roll * 0.72;
  const pitch = mode === 'cockpit' ? plane.pitch : plane.pitch * 0.78;
  const fwd = normalize({
    x: Math.sin(plane.yaw) * Math.cos(pitch),
    y: Math.sin(pitch),
    z: -Math.cos(plane.yaw) * Math.cos(pitch),
  });
  const right0 = normalize({ x: Math.cos(plane.yaw), y: 0, z: Math.sin(plane.yaw) });
  const up0 = cross(right0, fwd);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const right = {
    x: right0.x * cr + up0.x * sr,
    y: right0.y * cr + up0.y * sr,
    z: right0.z * cr + up0.z * sr,
  };
  const up = {
    x: -right0.x * sr + up0.x * cr,
    y: -right0.y * sr + up0.y * cr,
    z: -right0.z * sr + up0.z * cr,
  };
  let pos;
  if (mode === 'cockpit') {
    pos = { x: plane.x, y: plane.y + 1.7, z: plane.z };
  } else if (mode === 'orbit') {
    const a = time * 0.05;
    pos = { x: plane.x + Math.sin(a) * 1500, y: 620, z: plane.z + Math.cos(a) * 1500 };
    const look = normalize({ x: plane.x - pos.x, y: 60 - pos.y, z: plane.z - pos.z });
    const r0 = normalize(cross(look, { x: 0, y: 1, z: 0 }));
    return { pos, fwd: look, right: r0, up: cross(r0, look), focal: VIEW.height * 1.05 };
  } else {
    const back = 40, lift = 13.5;
    pos = {
      x: plane.x - fwd.x * back + up.x * lift,
      y: plane.y - fwd.y * back + up.y * lift,
      z: plane.z - fwd.z * back + up.z * lift,
    };
    const ground = terrainHeight(pos.x, pos.z) + 4;
    if (pos.y < ground) pos.y = ground;
  }
  return { pos, fwd, right, up, focal: VIEW.height * 1.12 };
}

export function project(camera, p) {
  const d = { x: p.x - camera.pos.x, y: p.y - camera.pos.y, z: p.z - camera.pos.z };
  const cz = dot(d, camera.fwd);
  if (cz < 2.5) return null;
  const cx = dot(d, camera.right);
  const cy = dot(d, camera.up);
  return {
    x: VIEW.width / 2 + (cx / cz) * camera.focal,
    y: VIEW.height / 2 - (cy / cz) * camera.focal,
    depth: cz,
    scale: camera.focal / cz,
  };
}

function poly(ctx, points, fill) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function shade(rgb, factor) {
  const r = Math.min(255, Math.round(rgb[0] * factor));
  const g = Math.min(255, Math.round(rgb[1] * factor));
  const b = Math.min(255, Math.round(rgb[2] * factor));
  return `rgb(${r},${g},${b})`;
}

// Sky gradient, sun disc and a hazy horizon sea so the island sits in a world.
export function drawSky(ctx, camera, plane) {
  const horizonY = VIEW.height / 2 + Math.sin(plane.pitch) * VIEW.height * 0.9;
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  grad.addColorStop(0, '#2e6db4');
  grad.addColorStop(0.42, '#79b4dd');
  grad.addColorStop(0.62, '#cfe8f2');
  grad.addColorStop(0.72, '#e8f0e9');
  grad.addColorStop(1, '#9fc6c9');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  // Sun, placed by projecting a far point along the sun direction.
  const sunPoint = project(camera, {
    x: camera.pos.x + SUN.x * 9000,
    y: camera.pos.y + SUN.y * 9000,
    z: camera.pos.z + SUN.z * 9000,
  });
  if (sunPoint) {
    const glow = ctx.createRadialGradient(sunPoint.x, sunPoint.y, 4, sunPoint.x, sunPoint.y, 190);
    glow.addColorStop(0, 'rgba(255,246,200,0.95)');
    glow.addColorStop(0.18, 'rgba(255,238,170,0.55)');
    glow.addColorStop(1, 'rgba(255,238,170,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunPoint.x - 200, sunPoint.y - 200, 400, 400);
    ctx.fillStyle = '#fff7d6';
    ctx.beginPath();
    ctx.arc(sunPoint.x, sunPoint.y, 30, 0, Math.PI * 2);
    ctx.fill();
  }
  return horizonY;
}

export function drawClouds(ctx, camera, clouds, time) {
  const drawn = [];
  for (const cloud of clouds) {
    // Clouds drift slowly and wrap around the camera so the sky never empties.
    let x = cloud.x + time * 7;
    let z = cloud.z;
    x = camera.pos.x + wrapDelta(x - camera.pos.x, 10400);
    z = camera.pos.z + wrapDelta(z - camera.pos.z, 10400);
    const p = project(camera, { x, y: cloud.y, z });
    if (!p || p.depth > 9000) continue;
    drawn.push({ p, cloud });
  }
  drawn.sort((a, b) => b.p.depth - a.p.depth);
  for (const { p, cloud } of drawn) {
    const r = cloud.r * p.scale;
    if (r < 6 || r > 330) continue;
    ctx.fillStyle = 'rgba(214,232,244,0.55)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + r * 0.14, r * 0.58, r * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < cloud.puff; i++) {
      const ox = Math.sin(cloud.seed + i * 2.1) * r * 0.42;
      const oy = Math.cos(cloud.seed * 1.3 + i * 1.7) * r * 0.1 - r * 0.05;
      ctx.beginPath();
      ctx.ellipse(p.x + ox, p.y + oy, r * (0.34 - i * 0.025), r * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function wrapDelta(d, span) {
  return ((d + span / 2) % span + span) % span - span / 2;
}

// The heightfield: a snapped grid around the camera, far quads first,
// each shaded by height, slope and sun angle. Water gets a sparkle pass.
export function drawTerrain(ctx, camera) {
  const cell = 74;
  const half = 26;
  const cx = Math.round(camera.pos.x / cell) * cell;
  const cz = Math.round(camera.pos.z / cell) * cell;
  const heights = [];
  for (let j = 0; j <= half * 2; j++) {
    heights.push([]);
    for (let i = 0; i <= half * 2; i++) {
      const x = cx + (i - half) * cell;
      const z = cz + (j - half) * cell;
      heights[j].push(terrainHeight(x, z));
    }
  }
  const quads = [];
  for (let j = 0; j < half * 2; j++) {
    for (let i = 0; i < half * 2; i++) {
      const x0 = cx + (i - half) * cell;
      const z0 = cz + (j - half) * cell;
      const corners = [
        { x: x0, y: heights[j][i], z: z0 },
        { x: x0 + cell, y: heights[j][i + 1], z: z0 },
        { x: x0 + cell, y: heights[j + 1][i + 1], z: z0 + cell },
        { x: x0, y: heights[j + 1][i], z: z0 + cell },
      ];
      const mid = {
        x: x0 + cell / 2,
        y: (corners[0].y + corners[2].y) / 2,
        z: z0 + cell / 2,
      };
      const depth = dot(
        { x: mid.x - camera.pos.x, y: mid.y - camera.pos.y, z: mid.z - camera.pos.z },
        camera.fwd,
      );
      if (depth < -cell) continue;
      quads.push({ corners, mid, depth, i, j });
    }
  }
  quads.sort((a, b) => b.depth - a.depth);
  for (const quad of quads) {
    const pts = quad.corners.map((c) => project(camera, { x: c.x, y: Math.max(c.y, -2), z: c.z }));
    if (pts.some((p) => !p)) continue;
    if (pts.every((p) => p.x < -80 || p.x > VIEW.width + 80 || p.y < -80 || p.y > VIEW.height + 80)) continue;
    const h = quad.mid.y;
    const slope = Math.abs(quad.corners[0].y - quad.corners[2].y) / cell;
    const normal = normalize({
      x: (quad.corners[0].y - quad.corners[1].y) / cell,
      y: 1,
      z: (quad.corners[0].y - quad.corners[3].y) / cell,
    });
    const light = 0.72 + 0.5 * Math.max(0, dot(normal, SUN));
    const fog = Math.min(0.55, Math.max(0, (quad.depth - 1400) / 5200));
    const base = terrainColour(h, slope, (quad.i + quad.j) % 2 === 0);
    const mixed = base.map((v, k) => v * light * (1 - fog) + [196, 222, 236][k] * fog);
    poly(ctx, pts, shade(mixed, 1));
  }
}

// Runway strip with threshold bars, centreline, numbers, edge + PAPI lights.
export function drawRunway(ctx, camera, time) {
  const { x, zNear, zFar, halfWidth, elevation } = RUNWAY;
  const y = elevation + 0.35;
  const quadAt = (x0, z0, x1, z1, fill) => {
    const pts = [
      { x: x0, y, z: z0 }, { x: x1, y, z: z0 },
      { x: x1, y, z: z1 }, { x: x0, y, z: z1 },
    ].map((p) => project(camera, p));
    if (pts.every(Boolean)) poly(ctx, pts, fill);
  };
  quadAt(x - halfWidth - 7, zNear - 16, x + halfWidth + 7, zFar + 16, '#8d9291'); // apron shoulder
  quadAt(x - halfWidth, zNear, x + halfWidth, zFar, '#3c4147');                  // asphalt
  quadAt(x - halfWidth, zNear, x - halfWidth + 1.6, zFar, '#e8e6da');            // edge lines
  quadAt(x + halfWidth - 1.6, zNear, x + halfWidth, zFar, '#e8e6da');
  for (let z = zNear + 60; z < zFar - 40; z += 72) {
    quadAt(x - 1.1, z, x + 1.1, z + 34, '#f4f1e2');                              // centreline dashes
  }
  for (let i = 0; i < 6; i++) {                                                  // threshold piano keys
    const kx = x - halfWidth + 4 + i * ((halfWidth * 2 - 8) / 6);
    quadAt(kx, zNear + 8, kx + 4.6, zNear + 52, '#f4f1e2');
    quadAt(kx, zFar - 52, kx + 4.6, zFar - 8, '#f4f1e2');
  }
  // Edge lights blink in sequence; PAPI shows red/white beside the threshold.
  for (let z = zNear; z <= zFar; z += 78) {
    for (const side of [-1, 1]) {
      const p = project(camera, { x: x + side * (halfWidth + 4), y: y + 1.2, z });
      if (!p) continue;
      const on = Math.sin(time * 3 - z * 0.02) > 0.2;
      ctx.fillStyle = on ? '#ffe9a3' : '#b8a86a';
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.4, 1.1 * p.scale), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (let i = 0; i < 4; i++) {
    const p = project(camera, { x: x - halfWidth - 12 - i * 5, y: y + 1.4, z: zNear + 120 });
    if (!p) continue;
    ctx.fillStyle = i < 2 ? '#ff5a4e' : '#fff6e0';
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1.6, 1.3 * p.scale), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBox(ctx, camera, box, palette) {
  const ground = terrainHeight(box.x, box.z);
  const x0 = box.x - box.w / 2, x1 = box.x + box.w / 2;
  const z0 = box.z - box.d / 2, z1 = box.z + box.d / 2;
  const y0 = ground - 2, y1 = ground + box.h;
  const faces = [
    { pts: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], fill: palette.roof },
    { pts: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], fill: palette.wall },
    { pts: [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], fill: palette.side },
    { pts: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], fill: palette.side },
    { pts: [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], fill: palette.wall },
  ];
  const centre = project(camera, { x: box.x, y: y1, z: box.z });
  if (!centre) return;
  for (const face of faces) {
    const pts = face.pts.map(([x, y, z]) => project(camera, { x, y, z }));
    if (pts.every(Boolean)) poly(ctx, pts, face.fill);
  }
  // Lit windows on the town houses sell the harbour at a glance.
  if (centre.scale > 0.35 && !box.hangar) {
    ctx.fillStyle = 'rgba(255,214,120,0.9)';
    const s = Math.max(1.2, centre.scale * 2.4);
    for (let i = 0; i < 5; i++) {
      const wx = centre.x + Math.sin(box.x * 7 + i * 2.4) * box.w * centre.scale * 0.32;
      const wy = centre.y + (i % 3) * s * 2.2 + s;
      ctx.fillRect(wx, wy, s, s * 1.3);
    }
  }
}

function housePalette(hue, hangar) {
  if (hangar) return { roof: '#5d707c', wall: '#93a5ad', side: '#778b94' };
  const roofs = ['#a8503c', '#7d4a56', '#476b7a', '#b07a3e', '#5d6e46'];
  const walls = ['#e8dcc4', '#dfd3b8', '#e6e2d4', '#d9c9a8', '#e2d8c8'];
  const i = Math.floor(hue * roofs.length) % roofs.length;
  return { roof: roofs[i], wall: walls[i], side: walls[(i + 2) % walls.length] };
}

export function drawTownAndTrees(ctx, camera, town, trees) {
  const items = [];
  for (const tree of trees) {
    const d = Math.hypot(tree.x - camera.pos.x, tree.z - camera.pos.z);
    if (d < 2400) items.push({ kind: 'tree', d, tree });
  }
  for (const house of town) {
    const d = Math.hypot(house.x - camera.pos.x, house.z - camera.pos.z);
    if (d < 3400) items.push({ kind: 'house', d, house });
  }
  items.sort((a, b) => b.d - a.d);
  for (const item of items) {
    if (item.kind === 'house') {
      drawBox(ctx, camera, item.house, housePalette(item.house.hue, item.house.hangar));
    } else {
      const t = item.tree;
      const base = project(camera, { x: t.x, y: t.h, z: t.z });
      const top = project(camera, { x: t.x, y: t.h + t.size, z: t.z });
      if (!base || !top) continue;
      const w = t.size * 0.34 * base.scale;
      if (w < 0.7) continue;
      ctx.fillStyle = t.tone > 0.5 ? '#2e5d33' : '#38693a';
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(base.x - w, base.y);
      ctx.lineTo(base.x + w, base.y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#4a3826';
      ctx.fillRect(base.x - Math.max(0.6, w * 0.12), base.y - w * 0.5, Math.max(1.2, w * 0.24), w * 0.5);
    }
  }
}

export function drawLighthouseAndTurbines(ctx, camera, time) {
  const lh = LIGHTHOUSE;
  const baseH = terrainHeight(lh.x, lh.z);
  const base = project(camera, { x: lh.x, y: baseH, z: lh.z });
  const top = project(camera, { x: lh.x, y: baseH + 62, z: lh.z });
  if (base && top) {
    const w = Math.max(2, 7 * base.scale);
    for (let i = 0; i < 5; i++) {
      const y0 = base.y + (top.y - base.y) * (i / 5);
      const y1 = base.y + (top.y - base.y) * ((i + 1) / 5);
      ctx.fillStyle = i % 2 ? '#c8433a' : '#f2ede0';
      ctx.fillRect(base.x - w * (1 - i * 0.09), y1, w * 2 * (1 - i * 0.09), y0 - y1 + 1);
    }
    ctx.fillStyle = '#2c3540';
    ctx.fillRect(top.x - w * 0.8, top.y - w * 1.1, w * 1.6, w * 1.1);
    const beam = Math.sin(time * 0.7) * 0.9;
    const glow = ctx.createRadialGradient(top.x, top.y - w * 0.5, 1, top.x, top.y - w * 0.5, 90 * base.scale + 12);
    glow.addColorStop(0, 'rgba(255,240,170,0.85)');
    glow.addColorStop(1, 'rgba(255,240,170,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(top.x + Math.sin(beam) * 30 * base.scale, top.y - w * 0.5, 90 * base.scale + 12, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const turbine of TURBINES) {
    const h = terrainHeight(turbine.x, turbine.z);
    const foot = project(camera, { x: turbine.x, y: h, z: turbine.z });
    const hub = project(camera, { x: turbine.x, y: h + 74, z: turbine.z });
    if (!foot || !hub) continue;
    ctx.strokeStyle = '#e8ecec';
    ctx.lineWidth = Math.max(1, 2.2 * foot.scale);
    ctx.beginPath();
    ctx.moveTo(foot.x, foot.y);
    ctx.lineTo(hub.x, hub.y);
    ctx.stroke();
    ctx.lineWidth = Math.max(1, 1.6 * foot.scale);
    for (let i = 0; i < 3; i++) {
      const a = time * 1.7 + i * (Math.PI * 2 / 3) + turbine.x;
      const len = 34 * hub.scale;
      ctx.beginPath();
      ctx.moveTo(hub.x, hub.y);
      ctx.lineTo(hub.x + Math.cos(a) * len, hub.y + Math.sin(a) * len);
      ctx.stroke();
    }
  }
}

// Rings and checkpoints: gold pulsing ring is next, teal rings queue behind.
export function drawObjectives(ctx, camera, mission, time) {
  mission.objectives.forEach((obj, i) => {
    if (obj.kind === 'dropzone') {
      drawDropZone(ctx, camera, obj, time, i === mission.index);
      return;
    }
    const centre = { x: obj.x, y: obj.y, z: obj.z };
    const p = project(camera, centre);
    if (!p) return;
    const next = i === mission.index;
    const radius = (obj.kind === 'checkpoint' ? 58 : obj.r) * p.scale;
    if (radius < 3) {
      ctx.fillStyle = next ? '#ffd34d' : 'rgba(120,220,210,0.8)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    const pulse = next ? 1 + Math.sin(time * 4) * 0.045 : 1;
    ctx.save();
    ctx.globalAlpha = obj.done ? 0.35 : 1;
    ctx.strokeStyle = obj.done ? '#7dd87d' : next ? '#ffd34d' : 'rgba(94,216,204,0.85)';
    ctx.lineWidth = Math.max(2, radius * 0.075);
    ctx.shadowColor = next ? 'rgba(255,190,40,0.9)' : 'rgba(60,200,190,0.6)';
    ctx.shadowBlur = next ? 18 : 8;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
    // Lantern bulbs around the ring — the island's signature.
    const bulbs = 10;
    for (let b = 0; b < bulbs; b++) {
      const a = (b / bulbs) * Math.PI * 2 + time * (next ? 0.7 : 0.25);
      const bx = p.x + Math.cos(a) * radius * pulse;
      const by = p.y + Math.sin(a) * radius * pulse;
      ctx.fillStyle = next ? '#fff0b0' : '#c8fff4';
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(1.6, radius * 0.045), 0, Math.PI * 2);
      ctx.fill();
    }
    if (next) {
      ctx.fillStyle = 'rgba(255,211,77,0.95)';
      ctx.font = `bold ${Math.max(13, Math.min(26, radius * 0.34))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(obj.kind === 'ring' ? `${i + 1}` : obj.name, p.x, p.y - radius * pulse - 12);
    }
    ctx.restore();
  });
}

function drawDropZone(ctx, camera, zone, time, active) {
  const y = terrainHeight(zone.x, zone.z) + 1;
  const pts = [];
  for (let i = 0; i <= 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const p = project(camera, { x: zone.x + Math.cos(a) * zone.r, y, z: zone.z + Math.sin(a) * zone.r });
    if (p) pts.push(p);
  }
  if (pts.length > 8) {
    ctx.strokeStyle = active ? '#ffd34d' : 'rgba(255,211,77,0.5)';
    ctx.lineWidth = 4;
    ctx.setLineDash([14, 10]);
    ctx.lineDashOffset = -time * 30;
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Beacon pillar so the circle reads from altitude.
  const base = project(camera, { x: zone.x, y, z: zone.z });
  const top = project(camera, { x: zone.x, y: y + 260, z: zone.z });
  if (base && top) {
    const grad = ctx.createLinearGradient(0, top.y, 0, base.y);
    grad.addColorStop(0, 'rgba(255,211,77,0)');
    grad.addColorStop(1, 'rgba(255,211,77,0.4)');
    ctx.fillStyle = grad;
    const w = Math.max(3, zone.r * 0.32 * base.scale);
    ctx.fillRect(base.x - w, top.y, w * 2, base.y - top.y);
  }
}

export function drawCrate(ctx, camera, mission) {
  if (!mission.crate) return;
  const crate = mission.crate;
  const p = project(camera, crate);
  if (!p) return;
  const s = Math.max(3, 4.5 * p.scale);
  if (mission.cargoState === 'falling') {
    ctx.fillStyle = '#e2703a';
    ctx.beginPath();
    ctx.arc(p.x, p.y - s * 2.6, s * 2.1, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,30,20,0.7)';
    ctx.lineWidth = 1;
    for (const side of [-1, 0, 1]) {
      ctx.beginPath();
      ctx.moveTo(p.x + side * s * 1.9, p.y - s * 2.6);
      ctx.lineTo(p.x, p.y - s * 0.4);
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#9a6b3f';
  ctx.fillRect(p.x - s, p.y - s, s * 2, s * 2);
  ctx.strokeStyle = '#6e4a28';
  ctx.strokeRect(p.x - s, p.y - s, s * 2, s * 2);
  ctx.beginPath();
  ctx.moveTo(p.x - s, p.y - s);
  ctx.lineTo(p.x + s, p.y + s);
  ctx.moveTo(p.x + s, p.y - s);
  ctx.lineTo(p.x - s, p.y + s);
  ctx.stroke();
}

// The Kestrel from behind-above: tapered fuselage, striped wings that flex
// with aileron, tail feathers, canopy glass, spinning prop blur, nav lights.
export function drawAircraftChase(ctx, plane, time) {
  const cx = VIEW.width / 2;
  const cy = VIEW.height * 0.585 - plane.pitch * 90;
  const bank = plane.roll * 0.55;
  const scale = 1.55;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(bank);
  ctx.scale(scale, scale);

  // Soft shadow blob under the aircraft when low (reads as height cue).
  ctx.fillStyle = 'rgba(10,30,40,0.18)';
  ctx.beginPath();
  ctx.ellipse(0, 64, 92, 13, 0, 0, Math.PI * 2);
  ctx.fill();

  const wingY = 6 + plane.aileron * 4;
  // Main wings with cream/red livery and aileron deflection.
  for (const side of [-1, 1]) {
    const tipY = wingY - 16 + side * plane.aileron * 13;
    const grad = ctx.createLinearGradient(0, 0, side * 150, 0);
    grad.addColorStop(0, '#f3ead2');
    grad.addColorStop(0.72, '#e8d9b4');
    grad.addColorStop(0.74, '#c8433a');
    grad.addColorStop(1, '#a8342e');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(side * 16, wingY - 15);
    ctx.lineTo(side * 148, tipY - 7);
    ctx.quadraticCurveTo(side * 158, tipY, side * 148, tipY + 9);
    ctx.lineTo(side * 18, wingY + 17);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,60,30,0.35)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // Panel lines + roundel.
    ctx.strokeStyle = 'rgba(120,90,50,0.4)';
    for (const fx of [52, 88, 118]) {
      ctx.beginPath();
      ctx.moveTo(side * fx, wingY - 12 + (fx / 150) * (tipY - wingY));
      ctx.lineTo(side * fx, wingY + 14 + (fx / 150) * (tipY - wingY));
      ctx.stroke();
    }
    ctx.fillStyle = '#2e6db4';
    ctx.beginPath();
    ctx.arc(side * 104, wingY + (tipY - wingY) * 0.68, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath();
    ctx.arc(side * 104, wingY + (tipY - wingY) * 0.68, 5, 0, Math.PI * 2);
    ctx.fill();
    // Nav light: red port, green starboard, strobing.
    const strobe = Math.sin(time * 7) > 0.86;
    ctx.fillStyle = side < 0 ? '#ff4a3d' : '#37e08b';
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = strobe ? 16 : 6;
    ctx.beginPath();
    ctx.arc(side * 150, tipY + 1, strobe ? 4.4 : 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  // Tailplane and fin.
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#e8d9b4';
    ctx.beginPath();
    ctx.moveTo(side * 8, 58);
    ctx.lineTo(side * 58, 48 + side * plane.aileron * 4);
    ctx.lineTo(side * 60, 60 + side * plane.aileron * 4);
    ctx.lineTo(side * 9, 70);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#c8433a';
    ctx.fillRect(side > 0 ? 44 : -60, 50 + side * plane.aileron * 4, 16, 9);
  }
  ctx.fillStyle = '#c8433a';
  ctx.beginPath();
  ctx.moveTo(-3, 44);
  ctx.quadraticCurveTo(0, 6, 5, 40);
  ctx.lineTo(7, 72);
  ctx.lineTo(-6, 72);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffd34d';
  ctx.beginPath();
  ctx.arc(0, 46, 6, 0, Math.PI * 2);
  ctx.fill();

  // Fuselage: shaded teardrop from prop hub to tail cone.
  const body = ctx.createLinearGradient(-24, 0, 24, 0);
  body.addColorStop(0, '#cbb98f');
  body.addColorStop(0.32, '#f6eed6');
  body.addColorStop(0.55, '#fff8e2');
  body.addColorStop(1, '#bfa87c');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -86);
  ctx.quadraticCurveTo(25, -62, 24, -8);
  ctx.quadraticCurveTo(22, 44, 8, 74);
  ctx.lineTo(-8, 74);
  ctx.quadraticCurveTo(-22, 44, -24, -8);
  ctx.quadraticCurveTo(-25, -62, 0, -86);
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,60,30,0.4)';
  ctx.stroke();
  // Cheatline stripe.
  ctx.fillStyle = '#2e6db4';
  ctx.beginPath();
  ctx.moveTo(-23, 2);
  ctx.quadraticCurveTo(0, 10, 23, 2);
  ctx.lineTo(21, 13);
  ctx.quadraticCurveTo(0, 20, -21, 13);
  ctx.closePath();
  ctx.fill();

  // Canopy glass with a sky reflection streak.
  const glass = ctx.createLinearGradient(0, -58, 0, -6);
  glass.addColorStop(0, '#bfe6f7');
  glass.addColorStop(0.5, '#4d84a8');
  glass.addColorStop(1, '#274b63');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(0, -60);
  ctx.quadraticCurveTo(16, -44, 15, -16);
  ctx.quadraticCurveTo(13, 2, 0, 4);
  ctx.quadraticCurveTo(-13, 2, -15, -16);
  ctx.quadraticCurveTo(-16, -44, 0, -60);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-6, -38, 4, 15, 0.25, 0, Math.PI * 2);
  ctx.fill();
  // Pilot helmet dot inside the glass.
  ctx.fillStyle = '#e8e2d2';
  ctx.beginPath();
  ctx.arc(0, -22, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c8433a';
  ctx.fillRect(-6.5, -26, 13, 3.4);

  // Engine cowling, exhausts and the prop blur disc ahead of the nose.
  ctx.fillStyle = '#3c4147';
  ctx.beginPath();
  ctx.ellipse(0, -80, 15, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(0, -88);
  ctx.fillStyle = 'rgba(30,34,40,0.20)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 62, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,34,40,0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 62, 13, 0, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 3; i++) {
    const a = plane.propAngle + i * (Math.PI * 2 / 3);
    ctx.strokeStyle = 'rgba(24,26,30,0.75)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * 58, Math.sin(a) * 12);
    ctx.stroke();
  }
  ctx.fillStyle = '#c8433a';
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Landing gear legs and wheels when down; flaps hint at the wing roots.
  if (plane.gearDown) {
    for (const side of [-1, 1]) {
      ctx.strokeStyle = '#4a4f55';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(side * 20, 22);
      ctx.lineTo(side * 30, 46);
      ctx.stroke();
      ctx.fillStyle = '#22262b';
      ctx.beginPath();
      ctx.ellipse(side * 31, 52, 7, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9aa2a8';
      ctx.beginPath();
      ctx.arc(side * 31, 52, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (plane.flaps) {
    ctx.fillStyle = 'rgba(120,90,50,0.55)';
    ctx.fillRect(-52, wingY + 13, 34, 6);
    ctx.fillRect(18, wingY + 13, 34, 6);
  }
  ctx.restore();
}

// Cockpit: glareshield, six-pack gauges, yoke and the nose over the panel.
export function drawCockpit(ctx, plane, time) {
  const W = VIEW.width, H = VIEW.height;
  // Nose and prop arc above the panel.
  ctx.save();
  ctx.translate(W / 2, H * 0.62);
  ctx.fillStyle = 'rgba(30,34,40,0.16)';
  ctx.beginPath();
  ctx.ellipse(0, -128, 215, 40, 0, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 3; i++) {
    const a = plane.propAngle + i * (Math.PI * 2 / 3);
    ctx.strokeStyle = 'rgba(24,26,30,0.55)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(0, -128);
    ctx.lineTo(Math.cos(a) * 205, -128 + Math.sin(a) * 38);
    ctx.stroke();
  }
  const nose = ctx.createLinearGradient(-70, 0, 70, 0);
  nose.addColorStop(0, '#cbb98f');
  nose.addColorStop(0.5, '#fff8e2');
  nose.addColorStop(1, '#bfa87c');
  ctx.fillStyle = nose;
  ctx.beginPath();
  ctx.moveTo(-64, 30);
  ctx.quadraticCurveTo(-40, -118, 0, -128);
  ctx.quadraticCurveTo(40, -118, 64, 30);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c8433a';
  ctx.beginPath();
  ctx.arc(0, -128, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Windscreen pillars.
  ctx.fillStyle = '#232a31';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(96, 0); ctx.lineTo(210, H * 0.66); ctx.lineTo(0, H * 0.72);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W, 0); ctx.lineTo(W - 96, 0); ctx.lineTo(W - 210, H * 0.66); ctx.lineTo(W, H * 0.72);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, W, 34);

  // Panel with a leather glareshield lip.
  const panelY = H * 0.645;
  const panel = ctx.createLinearGradient(0, panelY, 0, H);
  panel.addColorStop(0, '#39424c');
  panel.addColorStop(0.12, '#2b333c');
  panel.addColorStop(1, '#171d24');
  ctx.fillStyle = panel;
  ctx.beginPath();
  ctx.moveTo(60, H);
  ctx.lineTo(120, panelY + 26);
  ctx.quadraticCurveTo(W / 2, panelY - 34, W - 120, panelY + 26);
  ctx.lineTo(W - 60, H);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#10151b';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#4a3626';
  ctx.beginPath();
  ctx.ellipse(W / 2, panelY + 8, W * 0.36, 17, 0, 0, Math.PI);
  ctx.fill();

  drawGaugeCluster(ctx, plane, time);
  drawYoke(ctx, plane);
  drawThrottleQuadrant(ctx, plane);
}

function gaugeFace(ctx, x, y, r, label) {
  ctx.fillStyle = '#0d1116';
  ctx.beginPath();
  ctx.arc(x, y, r + 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#5a6672';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = '#f4ecd8';
  ctx.font = `bold ${Math.max(10, r * 0.24)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(label, x, y + r * 0.52);
}

function gaugeNeedle(ctx, x, y, r, angle, colour = '#ffd34d') {
  ctx.strokeStyle = colour;
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(angle) * r * 0.18, y - Math.sin(angle) * r * 0.18);
  ctx.lineTo(x + Math.cos(angle) * r * 0.8, y + Math.sin(angle) * r * 0.8);
  ctx.stroke();
  ctx.fillStyle = '#e8e2d2';
  ctx.beginPath();
  ctx.arc(x, y, 4.5, 0, Math.PI * 2);
  ctx.fill();
}

function gaugeTicks(ctx, x, y, r, count, from, to) {
  ctx.strokeStyle = '#cfd8dc';
  for (let i = 0; i <= count; i++) {
    const a = from + (to - from) * (i / count);
    ctx.lineWidth = i % 2 ? 1.4 : 2.6;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78);
    ctx.lineTo(x + Math.cos(a) * r * 0.94, y + Math.sin(a) * r * 0.94);
    ctx.stroke();
  }
}

// Six-pack: airspeed, attitude, altimeter / turn, heading, vertical speed.
function drawGaugeCluster(ctx, plane, time) {
  const cy = VIEW.height * 0.79;
  const r = 62;
  const xs = [VIEW.width / 2 - 300, VIEW.width / 2 - 150, VIEW.width / 2, VIEW.width / 2 + 150, VIEW.width / 2 + 300];
  const knots = plane.speed * 1.944;
  const feet = plane.y * 3.281;

  // Airspeed with green/yellow/red arcs.
  gaugeFace(ctx, xs[0], cy, r, 'KNOTS');
  const arc = (from, to, colour) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(xs[0], cy, r * 0.86, from, to);
    ctx.stroke();
  };
  const speedAngle = (kt) => Math.PI * 0.75 + (kt / 240) * Math.PI * 1.5;
  arc(speedAngle(52), speedAngle(165), '#37b06b');
  arc(speedAngle(165), speedAngle(205), '#e8c33c');
  arc(speedAngle(205), speedAngle(240), '#d84a3d');
  gaugeTicks(ctx, xs[0], cy, r, 12, Math.PI * 0.75, Math.PI * 2.25);
  gaugeNeedle(ctx, xs[0], cy, r, speedAngle(Math.min(240, knots)));
  ctx.fillStyle = '#9fe8ff';
  ctx.font = 'bold 19px ui-monospace, monospace';
  ctx.fillText(`${Math.round(knots)}`, xs[0], cy + 56);

  // Attitude indicator: sky/ground ball that rolls and pitches with the plane.
  gaugeFace(ctx, xs[1], cy, r, 'ATTITUDE');
  ctx.save();
  ctx.beginPath();
  ctx.arc(xs[1], cy, r * 0.94, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(xs[1], cy);
  ctx.rotate(-plane.roll);
  const pitchPx = plane.pitch * r * 1.5;
  ctx.fillStyle = '#3d7ab5';
  ctx.fillRect(-r, -r + pitchPx, r * 2, r - pitchPx);
  ctx.fillStyle = '#8a6a44';
  ctx.fillRect(-r, pitchPx, r * 2, r);
  ctx.strokeStyle = '#fff8e2';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-r, pitchPx);
  ctx.lineTo(r, pitchPx);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#ffd34d';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(xs[1] - 34, cy);
  ctx.lineTo(xs[1] - 10, cy);
  ctx.lineTo(xs[1], cy + 7);
  ctx.lineTo(xs[1] + 10, cy);
  ctx.lineTo(xs[1] + 34, cy);
  ctx.stroke();

  // Altimeter: long needle hundreds, short needle thousands.
  gaugeFace(ctx, xs[2], cy, r, 'ALT FT');
  gaugeTicks(ctx, xs[2], cy, r, 10, -Math.PI / 2, Math.PI * 1.5);
  gaugeNeedle(ctx, xs[2], cy, r * 0.62, -Math.PI / 2 + (feet / 10000) * Math.PI * 2, '#e8e2d2');
  gaugeNeedle(ctx, xs[2], cy, r, -Math.PI / 2 + ((feet % 1000) / 1000) * Math.PI * 2);
  ctx.fillStyle = '#9fe8ff';
  ctx.font = 'bold 17px ui-monospace, monospace';
  ctx.fillText(`${Math.round(feet)}`, xs[2], cy + 56);

  // Heading gyro with cardinal letters.
  gaugeFace(ctx, xs[3], cy, r, 'HEADING');
  const heading = ((plane.yaw * 180) / Math.PI % 360 + 360) % 360;
  ctx.save();
  ctx.translate(xs[3], cy);
  ctx.rotate(-plane.yaw);
  ctx.fillStyle = '#f4ecd8';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const [letter, deg] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]]) {
    const a = (deg * Math.PI) / 180 - Math.PI / 2;
    ctx.fillText(letter, Math.cos(a) * r * 0.66, Math.sin(a) * r * 0.66 + 6);
  }
  gaugeTicks(ctx, 0, 0, r, 12, 0, Math.PI * 2);
  ctx.restore();
  ctx.fillStyle = '#ffd34d';
  ctx.beginPath();
  ctx.moveTo(xs[3], cy - r * 0.94);
  ctx.lineTo(xs[3] - 7, cy - r * 0.76);
  ctx.lineTo(xs[3] + 7, cy - r * 0.76);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#9fe8ff';
  ctx.font = 'bold 17px ui-monospace, monospace';
  ctx.fillText(`${String(Math.round(heading)).padStart(3, '0')}°`, xs[3], cy + 56);

  // Vertical speed + RPM/fuel mini gauges stacked at the right.
  gaugeFace(ctx, xs[4], cy, r, 'V/S FPM');
  gaugeTicks(ctx, xs[4], cy, r, 8, Math.PI * 0.75, Math.PI * 2.25);
  const fpm = plane.verticalSpeed * 196.85;
  const vsAngle = Math.PI * 1.5 + Math.max(-1, Math.min(1, fpm / 2000)) * Math.PI * 0.75;
  gaugeNeedle(ctx, xs[4], cy, r, vsAngle, fpm < -900 ? '#ff7a5c' : '#ffd34d');
  ctx.fillStyle = '#9fe8ff';
  ctx.font = 'bold 15px ui-monospace, monospace';
  ctx.fillText(`${Math.round(fpm)}`, xs[4], cy + 56);

  // Warning lamps row above the cluster.
  const lamps = [
    ['STALL', plane.stalled, '#ff4a3d'],
    ['GEAR', plane.gearDown, '#37e08b'],
    ['FLAP', !!plane.flaps, '#ffd34d'],
    ['FUEL', plane.fuel < 22, '#ff9a3d'],
  ];
  lamps.forEach(([label, on, colour], i) => {
    const lx = VIEW.width / 2 - 210 + i * 140;
    const ly = VIEW.height * 0.655;
    ctx.fillStyle = on ? colour : '#20262e';
    ctx.shadowColor = colour;
    ctx.shadowBlur = on ? 12 : 0;
    roundRect(ctx, lx - 52, ly - 14, 104, 28, 6);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = on ? '#14181d' : '#5a6672';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, lx, ly + 5);
  });
}

function drawYoke(ctx, plane) {
  const x = VIEW.width / 2 - 430;
  const y = VIEW.height * 0.9 + plane.elevator * 16;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(plane.aileron * 0.7);
  ctx.strokeStyle = '#14181d';
  ctx.lineWidth = 15;
  ctx.beginPath();
  ctx.arc(0, 0, 58, Math.PI * 0.15, Math.PI * 0.85, true);
  ctx.stroke();
  ctx.strokeStyle = '#2b333c';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(0, 0, 58, Math.PI * 0.15, Math.PI * 0.85, true);
  ctx.stroke();
  ctx.fillStyle = '#39424c';
  roundRect(ctx, -17, -16, 34, 30, 7);
  ctx.fill();
  ctx.fillStyle = '#ffd34d';
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawThrottleQuadrant(ctx, plane) {
  const x = VIEW.width / 2 + 448;
  const y = VIEW.height * 0.86;
  ctx.fillStyle = '#10151b';
  roundRect(ctx, x - 44, y - 84, 88, 168, 10);
  ctx.fill();
  ctx.strokeStyle = '#5a6672';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Throttle lever (black), prop lever (blue), mixture (red).
  const levers = [
    { dx: -26, value: plane.throttle, colour: '#e8e2d2', label: 'THR' },
    { dx: 0, value: plane.rpm, colour: '#4d84c8', label: 'PROP' },
    { dx: 26, value: Math.min(1, plane.fuel / 100 + 0.25), colour: '#c8433a', label: 'MIX' },
  ];
  for (const lever of levers) {
    const ly = y + 58 - lever.value * 116;
    ctx.strokeStyle = '#39424c';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x + lever.dx, y + 62);
    ctx.lineTo(x + lever.dx, y - 62);
    ctx.stroke();
    ctx.fillStyle = lever.colour;
    ctx.beginPath();
    ctx.arc(x + lever.dx, ly, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#9fb2bd';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(lever.label, x + lever.dx, y + 80);
  }
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
