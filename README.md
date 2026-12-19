# Lantern Skies — Harbour Run

[![make.fun](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/sontv01034/best-flight-game-20261219-1200/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/sontv01034/best-flight-game-20261219-1200/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

A complete flight game in plain Canvas 2D — no libraries, no assets, no
network. You fly the Kestrel K-9, a cream-and-red harbour plane, over Lantern
Island: a heightfield island with Mount Cinder and Gullspire, a harbour town
with lit windows, a striped lighthouse, wind turbines, pine forest and one
honest runway (36) with threshold keys, centreline, edge lights and PAPI.

## Sorties

1. **Ring Slalom** — thread 8 gold lantern rings in order, then land.
2. **Harbour Cargo Drop** — drop a parachute crate into the beacon circle by
   Lantern Light with SPACE; it drifts with your speed, so release early.
3. **Checkpoint Dash** — beat the clock through 5 checkpoints around the peaks.
4. **Free Flight** — explore, then grease a landing for a grade.

Every sortie is a fuel and damage decision: full throttle burns the tank,
stalls drop the nose, overspeed and hard arrivals bend the airframe, and the
grade (S–D) prices objectives, time, fuel left and touchdown smoothness.

## Flying

- Chase and cockpit views (C): the cockpit has a lit six-pack — airspeed with
  colour arcs, attitude ball, altimeter, heading gyro, vertical speed — plus
  warning lamps, a moving yoke and throttle/prop/mixture levers.
- HUD always shows heading tape, speed and altitude tapes, pitch ladder,
  flight-path marker, mission card with bearing/distance, systems bars
  (throttle/fuel/damage) and a live minimap of the island.
- Controls: ↑/W climb, ↓/S dive, ←→/A D bank, Shift/Ctrl throttle, hold the
  mouse to steer, wheel trims throttle, G gear, F flaps, Space drop/brake,
  T autopilot, P pause, R restart, M menu.
- Sound is synthesised WebAudio: engine pitch follows RPM, wind follows
  airspeed, rings chime, stalls honk, landings thump.

## Layout

- `game/index.html` + `game/style.css` — the stage.
- `game/src/terrain.js` — island heightfield, runway, town, landmarks.
- `game/src/aircraft.js` — flight model: lift, stall, energy, ground handling.
- `game/src/missions.js` — the four sorties, objectives, cargo, grading.
- `game/src/render.js` — software projector, terrain/town/rings, aircraft, cockpit.
- `game/src/hud.js` — tapes, mission card, minimap, menu and results screens.
- `game/src/input.js` — keyboard and mouse controls.
- `game/src/audio.js` — synthesised engine, wind and effects.
- `game/src/main.js` — game loop, screens, autopilot, demo scenes, self-test.

Serve `game/` with any static server and open it in desktop Chrome.
`?scene=cover|cockpit|rings|landing|menu` poses real gameplay states;
`?test=1` runs the built-in flight self-test. `main.ts` hands the entry in
(copies `game/` and `screenshots/`, writes `dossier.json`).
