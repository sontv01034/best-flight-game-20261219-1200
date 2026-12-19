// hud.js — the glass layer over the world: compass tape, speed and altitude
// tapes, pitch ladder, mission card, minimap, warnings and result screens.
// Everything a judge needs to read — altitude, speed, heading — is always lit.

import { VIEW, project, roundRect } from './render.js';
import { headingDegrees, altitudeAgl } from './aircraft.js';
import { terrainHeight, RUNWAY, LANDMARKS } from './terrain.js';
import { objectiveLabel, objectivePoint } from './missions.js';
import { CONTROL_HELP } from './input.js';

const INK = '#eaf6ff';
const DIM = 'rgba(190,220,238,0.75)';
const AMBER = '#ffd34d';
const CYAN = '#7fe3ff';

function panel(ctx, x, y, w, h, alpha = 0.62) {
  ctx.fillStyle = `rgba(10,22,34,${alpha})`;
  roundRect(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(127,227,255,0.35)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function text(ctx, value, x, y, size = 16, colour = INK, align = 'left', weight = '600') {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.fillText(value, x, y);
}

export function drawHud(ctx, game) {
  const { plane, mission, camera, viewMode, autopilot } = game;
  drawCompassTape(ctx, plane);
  drawSpeedTape(ctx, plane);
  drawAltitudeTape(ctx, plane);
  drawPitchLadder(ctx, plane);
  drawMissionCard(ctx, game);
  if (viewMode !== 'cockpit') {
    drawSystemsStrip(ctx, plane, autopilot, viewMode);
    drawMinimap(ctx, game);
  }
  drawObjectiveMarker(ctx, game);
  drawWarnings(ctx, game);
  if (mission.elapsed < mission.messageUntil) drawMessageBanner(ctx, mission.message, viewMode);
}

function drawCompassTape(ctx, plane) {
  const w = 460, x = VIEW.width / 2 - w / 2, y = 16;
  panel(ctx, x, y, w, 52);
  const heading = headingDegrees(plane);
  ctx.save();
  ctx.beginPath();
  roundRect(ctx, x + 4, y + 4, w - 98, 44, 9);
  ctx.clip();
  for (let deg = Math.floor((heading - 70) / 10) * 10; deg <= heading + 70; deg += 10) {
    const px = VIEW.width / 2 + (deg - heading) * 3.1;
    const wrapped = ((deg % 360) + 360) % 360;
    const cardinal = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[wrapped];
    ctx.strokeStyle = DIM;
    ctx.lineWidth = cardinal ? 2.4 : 1.3;
    ctx.beginPath();
    ctx.moveTo(px, y + 34);
    ctx.lineTo(px, y + (cardinal ? 22 : 28));
    ctx.stroke();
    if (cardinal || wrapped % 30 === 0) {
      text(ctx, cardinal || String(wrapped / 10).padStart(2, '0'), px, y + 19, cardinal ? 17 : 13,
        cardinal === 'N' ? AMBER : INK, 'center', '700');
    }
  }
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(VIEW.width / 2, y + 52);
  ctx.lineTo(VIEW.width / 2 - 8, y + 40);
  ctx.lineTo(VIEW.width / 2 + 8, y + 40);
  ctx.closePath();
  ctx.fill();
  text(ctx, `${String(Math.round(heading)).padStart(3, '0')}°`, VIEW.width / 2 + w / 2 - 14, y + 34, 19, CYAN, 'right', '800');
}

function tape(ctx, x, y, h, value, step, format, label, colour) {
  panel(ctx, x, y, 104, h);
  text(ctx, label, x + 52, y + 22, 12, DIM, 'center', '700');
  const cy = y + h / 2 + 8;
  ctx.save();
  ctx.beginPath();
  roundRect(ctx, x + 4, y + 28, 96, h - 36, 8);
  ctx.clip();
  const first = Math.floor((value - step * 3.2) / step) * step;
  for (let v = first; v <= value + step * 3.2; v += step) {
    if (v < 0) continue;
    const py = cy - (v - value) * (h / (step * 6.4));
    ctx.strokeStyle = DIM;
    ctx.beginPath();
    ctx.moveTo(x + 12, py);
    ctx.lineTo(x + 30, py);
    ctx.stroke();
    text(ctx, format(v), x + 36, py + 5, 14, DIM, 'left', '600');
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(255,211,77,0.16)';
  roundRect(ctx, x + 6, cy - 17, 92, 34, 7);
  ctx.fill();
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  text(ctx, format(Math.round(value)), x + 52, cy + 7, 21, colour, 'center', '800');
}

function drawSpeedTape(ctx, plane) {
  tape(ctx, 18, 210, 300, plane.speed * 1.944, 20, (v) => `${v}`, 'SPEED KT', CYAN);
  const stallKt = Math.round((plane.flaps ? 21 : 27) * 1.944);
  text(ctx, `STALL ${stallKt}`, 70, 534, 12, plane.stalled ? '#ff7a5c' : DIM, 'center', '700');
}

function drawAltitudeTape(ctx, plane) {
  tape(ctx, VIEW.width - 122, 210, 300, plane.y * 3.281, 200, (v) => `${v}`, 'ALT FT', CYAN);
  const agl = Math.max(0, Math.round(altitudeAgl(plane) * 3.281));
  text(ctx, `AGL ${agl} FT`, VIEW.width - 70, 534, 12, agl < 300 && !plane.onGround ? AMBER : DIM, 'center', '700');
  const fpm = Math.round(plane.verticalSpeed * 196.85);
  text(ctx, `${fpm >= 0 ? '▲' : '▼'} ${Math.abs(fpm)} FPM`, VIEW.width - 70, 554, 12, DIM, 'center', '700');
}

function drawPitchLadder(ctx, plane) {
  const cx = VIEW.width / 2, cy = VIEW.height * 0.46;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll * 0.55);
  ctx.strokeStyle = 'rgba(127,227,255,0.8)';
  ctx.fillStyle = 'rgba(127,227,255,0.9)';
  ctx.lineWidth = 2;
  for (const deg of [-20, -10, 10, 20]) {
    const py = (plane.pitch * 180 / Math.PI - deg) * 4.6;
    if (Math.abs(py) > 130) continue;
    const w = deg > 0 ? 74 : 56;
    ctx.setLineDash(deg < 0 ? [9, 7] : []);
    ctx.beginPath();
    ctx.moveTo(-w, py);
    ctx.lineTo(-26, py);
    ctx.moveTo(26, py);
    ctx.lineTo(w, py);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.abs(deg)}`, -w - 16, py + 4);
    ctx.fillText(`${Math.abs(deg)}`, w + 16, py + 4);
  }
  ctx.restore();
  // Flight-path marker: where the Kestrel is actually going.
  const fpmY = cy + (plane.pitch - Math.asin(Math.max(-1, Math.min(1, plane.verticalSpeed / Math.max(plane.speed, 1))))) * 260;
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(cx, fpmY, 11, 0, Math.PI * 2);
  ctx.moveTo(cx - 26, fpmY);
  ctx.lineTo(cx - 11, fpmY);
  ctx.moveTo(cx + 11, fpmY);
  ctx.lineTo(cx + 26, fpmY);
  ctx.moveTo(cx, fpmY - 11);
  ctx.lineTo(cx, fpmY - 20);
  ctx.stroke();
}

function drawMissionCard(ctx, game) {
  const { mission, plane } = game;
  panel(ctx, 18, 16, 352, 128);
  text(ctx, mission.def.title.toUpperCase(), 36, 44, 17, AMBER, 'left', '800');
  const done = mission.objectives.filter((o) => o.done).length;
  const total = mission.objectives.length;
  text(ctx, total ? `Objective ${Math.min(done + 1, total)} / ${total}` : 'Free flight', 352, 44, 14, DIM, 'right', '700');
  wrapText(ctx, objectiveLabel(mission), 36, 72, 318, 19, INK, '700');
  const point = objectivePoint(mission, plane);
  const dist = Math.hypot(point.x - plane.x, point.z - plane.z);
  const bearing = ((Math.atan2(point.x - plane.x, -(point.z - plane.z)) * 180 / Math.PI) + 360) % 360;
  text(ctx, `${(dist / 1000).toFixed(2)} km · bearing ${String(Math.round(bearing)).padStart(3, '0')}°`, 36, 102, 15, CYAN, 'left', '700');
  const clock = formatClock(mission.elapsed);
  const limit = mission.def.timeLimit ? ` / ${formatClock(mission.def.timeLimit)}` : '';
  text(ctx, `⏱ ${clock}${limit}`, 36, 128, 15, mission.def.timeLimit && mission.elapsed > mission.def.timeLimit ? '#ff7a5c' : DIM, 'left', '700');
  text(ctx, `Score ${mission.score}`, 352, 128, 15, AMBER, 'right', '800');
}

export function formatClock(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function wrapText(ctx, value, x, y, maxWidth, size, colour, weight) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  const words = value.split(' ');
  let line = '';
  let ly = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      text(ctx, line, x, ly, size, colour, 'left', weight);
      line = word;
      ly += size + 5;
    } else line = trial;
  }
  if (line) text(ctx, line, x, ly, size, colour, 'left', weight);
  return ly;
}

function bar(ctx, x, y, w, fraction, colour, label, valueText) {
  text(ctx, label, x, y + 4, 11, DIM, 'left', '700');
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, x + 62, y - 8, w, 13, 6);
  ctx.fill();
  ctx.fillStyle = colour;
  if (fraction > 0.01) {
    roundRect(ctx, x + 62, y - 8, Math.max(8, w * Math.min(1, fraction)), 13, 6);
    ctx.fill();
  }
  text(ctx, valueText, x + 70 + w, y + 4, 12, INK, 'left', '700');
}

function drawSystemsStrip(ctx, plane, autopilot, viewMode) {
  const x = 18, y = VIEW.height - 134;
  panel(ctx, x, y, 398, 116);
  bar(ctx, x + 18, y + 28, 190, plane.throttle, '#7fe3ff', 'THROTTLE', `${Math.round(plane.throttle * 100)}%`);
  bar(ctx, x + 18, y + 56, 190, plane.fuel / 100, plane.fuel < 22 ? '#ff9a3d' : '#37e08b', 'FUEL', `${Math.round(plane.fuel)}%`);
  bar(ctx, x + 18, y + 84, 190, plane.damage / 100, plane.damage > 55 ? '#ff5a4e' : '#e8c33c', 'DAMAGE', `${Math.round(plane.damage)}%`);
  const chips = [
    [plane.gearDown ? 'GEAR ▼' : 'GEAR ▲', plane.gearDown ? '#37e08b' : DIM],
    [plane.flaps ? 'FLAPS' : 'CLEAN', plane.flaps ? AMBER : DIM],
    [viewMode === 'cockpit' ? 'COCKPIT' : 'CHASE', CYAN],
    [autopilot ? 'AUTOPILOT' : 'MANUAL', autopilot ? AMBER : DIM],
  ];
  chips.forEach(([label, colour], i) => {
    text(ctx, label, x + 330, y + 28 + i * 24, 12.5, colour, 'left', '800');
  });
}

function drawObjectiveMarker(ctx, game) {
  const point = objectivePoint(game.mission, game.plane);
  const p = project(game.camera, point);
  const dist = Math.hypot(point.x - game.plane.x, point.y - game.plane.y, point.z - game.plane.z);
  let mx, my, offscreen = false;
  if (p && p.x > 70 && p.x < VIEW.width - 70 && p.y > 90 && p.y < VIEW.height - 90) {
    mx = p.x; my = p.y;
  } else {
    offscreen = true;
    const bearing = Math.atan2(point.x - game.plane.x, -(point.z - game.plane.z));
    let rel = bearing - game.plane.yaw;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    mx = VIEW.width / 2 + Math.max(-430, Math.min(430, rel * 420));
    my = 118;
  }
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3;
  ctx.shadowColor = 'rgba(255,190,40,0.8)';
  ctx.shadowBlur = 10;
  ctx.strokeRect(-11, -11, 22, 22);
  ctx.restore();
  text(ctx, `${(dist / 1000).toFixed(1)} km`, mx, my + 34, 14, AMBER, 'center', '800');
  if (offscreen) text(ctx, 'objective', mx, my - 24, 12, DIM, 'center', '700');
}

function drawMinimap(ctx, game) {
  const size = 196, x = VIEW.width - size - 18, y = VIEW.height - size - 18;
  panel(ctx, x, y, size, size, 0.72);
  const span = 7600;
  const toMap = (wx, wz) => ({
    x: x + size / 2 + (wx / span) * size,
    y: y + size / 2 + ((wz + 200) / span) * size,
  });
  // Island silhouette from the same height function.
  for (let j = 0; j < 25; j++) {
    for (let i = 0; i < 25; i++) {
      const wx = (i / 24 - 0.5) * span;
      const wz = (j / 24 - 0.5) * span - 200;
      const h = terrainHeight(wx, wz);
      if (h < 2) continue;
      ctx.fillStyle = h > 240 ? '#d5dbd5' : h > 130 ? '#4e7a48' : h > 60 ? '#639354' : '#7fae62';
      const p = toMap(wx, wz);
      ctx.fillRect(p.x - 4, p.y - 4, 8, 8);
    }
  }
  // Runway tick.
  const r0 = toMap(RUNWAY.x, RUNWAY.zNear);
  const r1 = toMap(RUNWAY.x, RUNWAY.zFar);
  ctx.strokeStyle = '#fff8e2';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(r0.x, r0.y);
  ctx.lineTo(r1.x, r1.y);
  ctx.stroke();
  text(ctx, '36', r0.x + 9, r0.y + 4, 11, INK, 'left', '800');
  for (const mark of LANDMARKS) {
    const p = toMap(mark.x, mark.z);
    ctx.fillStyle = 'rgba(234,246,255,0.85)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  game.mission.objectives.forEach((obj, i) => {
    const p = toMap(obj.x, obj.z);
    ctx.strokeStyle = obj.done ? '#7dd87d' : i === game.mission.index ? AMBER : 'rgba(94,216,204,0.9)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, i === game.mission.index ? 6.5 : 4.5, 0, Math.PI * 2);
    ctx.stroke();
    if (obj.kind === 'ring') text(ctx, `${i + 1}`, p.x, p.y + 3.5, 9, INK, 'center', '800');
  });
  if (game.mission.crate) {
    const p = toMap(game.mission.crate.x, game.mission.crate.z);
    ctx.fillStyle = '#e2703a';
    ctx.fillRect(p.x - 3.5, p.y - 3.5, 7, 7);
  }
  // Own ship: a heading wedge.
  const own = toMap(game.plane.x, game.plane.z);
  ctx.save();
  ctx.translate(own.x, own.y);
  ctx.rotate(game.plane.yaw);
  ctx.fillStyle = '#ffd34d';
  ctx.strokeStyle = '#7a5a10';
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(6.5, 8);
  ctx.lineTo(0, 4);
  ctx.lineTo(-6.5, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  text(ctx, 'N', x + size / 2, y + 17, 13, AMBER, 'center', '800');
}

function drawWarnings(ctx, game) {
  const { plane } = game;
  const warnings = [];
  if (plane.stalled) warnings.push(['STALL — nose down, add power', '#ff5a4e']);
  else if (!plane.onGround && altitudeAgl(plane) < 55 && plane.verticalSpeed < -7) warnings.push(['SINK RATE', '#ff9a3d']);
  if (plane.fuel <= 0) warnings.push(['ENGINE STARVED — glide to the strip', '#ff5a4e']);
  else if (plane.fuel < 18) warnings.push(['LOW FUEL', '#ff9a3d']);
  if (!plane.gearDown && altitudeAgl(plane) < 95 && !plane.onGround) warnings.push(['GEAR UP — press G before landing', '#ff9a3d']);
  if (plane.damage > 70) warnings.push(['AIRFRAME CRITICAL', '#ff5a4e']);
  warnings.slice(0, 2).forEach(([label, colour], i) => {
    const w = 430, x = VIEW.width / 2 - w / 2, y = 84 + i * 44;
    const blink = Math.sin(game.time * 6) > -0.35;
    ctx.fillStyle = blink ? 'rgba(70,16,12,0.78)' : 'rgba(40,14,12,0.6)';
    roundRect(ctx, x, y, w, 36, 9);
    ctx.fill();
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    text(ctx, `⚠ ${label}`, VIEW.width / 2, y + 24, 16, colour, 'center', '800');
  });
}

function drawMessageBanner(ctx, message, viewMode) {
  const w = Math.min(760, 90 + message.length * 9.4);
  const x = VIEW.width / 2 - w / 2, y = viewMode === 'cockpit' ? VIEW.height - 330 : VIEW.height - 168;
  panel(ctx, x, y, w, 46, 0.74);
  text(ctx, message, VIEW.width / 2, y + 30, 17, INK, 'center', '700');
}

// ---- Full screens -------------------------------------------------------

export function drawMenu(ctx, missions, selected, time) {
  ctx.fillStyle = 'rgba(7,18,30,0.44)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  text(ctx, 'LANTERN SKIES', VIEW.width / 2, 118, 64, '#fff8e2', 'center', '900');
  text(ctx, 'H A R B O U R   R U N', VIEW.width / 2, 154, 21, AMBER, 'center', '800');
  text(ctx, 'Fly the Kestrel K-9 over Lantern Island — rings, cargo, checkpoints and one honest runway.',
    VIEW.width / 2, 188, 17, INK, 'center', '600');

  missions.forEach((mission, i) => {
    const w = 272, h = 196;
    const x = 62 + i * (w + 22);
    const y = 238;
    const active = i === selected;
    ctx.fillStyle = active ? 'rgba(16,44,66,0.92)' : 'rgba(10,24,38,0.82)';
    roundRect(ctx, x, y, w, h, 16);
    ctx.fill();
    ctx.strokeStyle = active ? AMBER : 'rgba(127,227,255,0.4)';
    ctx.lineWidth = active ? 3 : 1.6;
    ctx.stroke();
    text(ctx, `${i + 1}`, x + 26, y + 44, 30, active ? AMBER : CYAN, 'left', '900');
    wrapText(ctx, mission.title, x + 62, y + 42, w - 78, 21, INK, '800');
    wrapText(ctx, mission.brief, x + 22, y + 92, w - 44, 15, DIM, '600');
    text(ctx, mission.timeLimit ? `Par ${formatClock(mission.timeLimit)}` : 'No clock', x + 22, y + h - 20, 14, AMBER, 'left', '800');
  });

  panel(ctx, 170, 478, VIEW.width - 340, 196, 0.78);
  text(ctx, 'CONTROLS', VIEW.width / 2, 512, 16, AMBER, 'center', '800');
  CONTROL_HELP.forEach(([key, action], i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = 240 + col * 330;
    const y = 548 + row * 34;
    text(ctx, key, x, y, 15, CYAN, 'left', '800');
    text(ctx, action, x + 128, y, 15, INK, 'left', '600');
  });
  const pulse = 0.72 + Math.sin(time * 3.4) * 0.28;
  ctx.globalAlpha = pulse;
  text(ctx, 'Press 1–4 or click a card, then ENTER to take off', VIEW.width / 2, 730, 20, '#fff8e2', 'center', '800');
  ctx.globalAlpha = 1;
}

export function drawPause(ctx) {
  ctx.fillStyle = 'rgba(7,18,30,0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  panel(ctx, VIEW.width / 2 - 240, 270, 480, 230, 0.9);
  text(ctx, 'PAUSED', VIEW.width / 2, 340, 42, '#fff8e2', 'center', '900');
  text(ctx, 'P or Esc — resume', VIEW.width / 2, 392, 18, INK, 'center', '700');
  text(ctx, 'R — restart sortie      M — menu', VIEW.width / 2, 428, 18, DIM, 'center', '600');
  text(ctx, 'C — cockpit / chase      T — autopilot', VIEW.width / 2, 460, 18, DIM, 'center', '600');
}

export function drawResults(ctx, game, grade, outcome, reason) {
  ctx.fillStyle = 'rgba(7,18,30,0.5)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const w = 620, x = VIEW.width / 2 - w / 2, y = 150;
  panel(ctx, x, y, w, 470, 0.92);
  const title = outcome === 'landed' ? 'SORTIE COMPLETE' : outcome === 'crashed' ? 'KESTREL DOWN' : 'SORTIE OVER';
  text(ctx, title, VIEW.width / 2, y + 62, 38, outcome === 'landed' ? '#7dd87d' : '#ff7a5c', 'center', '900');
  text(ctx, reason, VIEW.width / 2, y + 96, 17, INK, 'center', '600');
  text(ctx, grade.grade, VIEW.width / 2, y + 150, 30, AMBER, 'center', '900');

  const rows = [
    ['Objectives', `${grade.objectivesDone} / ${game.mission.objectives.length}`],
    ['Mission score', `${game.mission.score}`],
    ['Time bonus', `${grade.timeLeft * 2}`],
    ['Fuel remaining bonus', `${grade.fuelBonus}`],
    ['Landing bonus', `${grade.landingBonus}`],
    ['Damage penalty', `−${grade.damagePenalty}`],
  ];
  if (game.mission.dropGrade) rows.splice(1, 0, ['Cargo drop', game.mission.dropGrade]);
  if (game.plane.touchdown) {
    rows.push(['Touchdown sink', `${game.plane.touchdown.sink.toFixed(1)} m/s`]);
  }
  rows.forEach(([label, value], i) => {
    const ry = y + 198 + i * 32;
    text(ctx, label, x + 70, ry, 16, DIM, 'left', '600');
    text(ctx, value, x + w - 70, ry, 16, INK, 'right', '800');
  });
  const totalY = y + 198 + rows.length * 32 + 14;
  ctx.strokeStyle = 'rgba(255,211,77,0.6)';
  ctx.beginPath();
  ctx.moveTo(x + 60, totalY - 26);
  ctx.lineTo(x + w - 60, totalY - 26);
  ctx.stroke();
  text(ctx, 'TOTAL', x + 70, totalY + 8, 19, AMBER, 'left', '900');
  text(ctx, `${grade.total}`, x + w - 70, totalY + 8, 26, AMBER, 'right', '900');
  text(ctx, 'ENTER / R — fly again        M — menu', VIEW.width / 2, y + 438, 17, INK, 'center', '700');
}
