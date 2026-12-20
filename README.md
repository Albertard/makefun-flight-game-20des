[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/Albertard/makefun-flight-game-20des/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/Albertard/makefun-flight-game-20des/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

# Kawah Post — the dawn mail over a volcanic lake

An original browser flight game built for the make.fun "best flight game"
bounty (best-flight-game-20261220-1200). At dawn, the villages around a
volcanic caldera lake string nine brass mail hoops across the sky. You fly
**LARAS**, a coral-and-cream floatplane, through the hoops in order —
minding throttle, stall, gusting crosswind, fuel and hull — then splash
down northbound between the orange buoys on the lake.

## Play

Serve the folder statically and open `game/index.html`, or from the repo root:

```
node serve.ts
```

Then open http://localhost:8080 in desktop Chrome. No network requests, no
build step, no libraries — plain canvas and WebAudio synthesis.

## Controls

| Input | Action |
|---|---|
| ← → or A / D | Bank and turn |
| ↑ / ↓ | Climb / descend |
| Mouse | Steer toward the pointer; hold button for throttle |
| W / S | Throttle up / down |
| F or Shift | Flaps (lower stall speed, more drag) |
| Space or B | Air brake |
| C | Chase view ⇄ cockpit view |
| P | Pause |
| M | Sound on/off |
| R | Restart the sortie |
| 1–3 (title/end) | Choose mission |
| Enter / click | Take off / fly again |

## Missions

1. **Dawn Mail** — all nine hoops, full tanks, a gentle lake breeze.
2. **Ash Courier** — seven hoops on a lean tank while ash drifts across.
3. **Caldera Gale** — every hoop in a gusting gale, hull already patched.

Centred hoops score more and build a combo. The landing needs the course
finished, heading north, slow, level and gentle — a silk splashdown, spare
fuel, an intact hull and a fast time all pay bonus points. Terraces, a
sideways or too-hot touchdown, or coming down before the course is flown
ends the sortie; an early gentle ditching only scrapes the hull.

## What's in the caldera

- Chase and cockpit views over a smoking volcano with a drifting ash plume,
  terraced rim hills, pine slopes, a teal lake with sailboats, a lit
  village, a mail dock, bobbing runway buoys, dawn clouds and swifts.
- Lit instruments: altitude, airspeed, heading, climb and wind, a compass
  tape, fuel / hull / throttle bars, a stall lamp, a guidance arrow, a
  course chart, and in cockpit view six brass gauges plus an artificial
  horizon.
- Procedural sound: a puttering radial engine tied to throttle, wind rush
  tied to airspeed, brass hoop chimes that climb with your combo, stall
  warble, scrape and splashdown bells. No audio files.
- Flight model with banked turns, energy trading, stall, flap and brake
  drag, gusting crosswind and fuel burn that grows with throttle.

## Layout

- `game/index.html` — page shell
- `game/src/world.js` — caldera terrain, lake, hoop course, scatter
- `game/src/flight.js` — flight model, missions, scoring, landing rules
- `game/src/render.js` — projection, terrain, plane, hoops, HUD, screens
- `game/src/sound.js` — synthesised engine, wind and chimes
- `game/src/main.js` — loop, input, mission flow, screenshot poses
- `main.ts` — hands `game/` and `screenshots/` to `/output` with the dossier
- `screenshots/` — title, mid-course, mail-delivered and sortie-lost renders

Screenshot poses are built in: `game/index.html?shot=start|play|win|loss`
freezes a composed scene rendered by the game's own code.

## License

MIT — see `LICENSE`.
