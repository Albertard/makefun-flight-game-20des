// Kawah Post — flight model, missions, scoring and the water landing.
// LARAS, a coral-and-cream floatplane, carries the dawn mail around the
// caldera: thread the brass hoops in order, then splash down northbound
// between the buoys. Banked turns, energy trading, stall, flaps, an air
// brake, gusting crosswind, fuel burn and a hull that remembers every scrape.

import { RINGS, WORLD, terrainHeight, isWater } from './world.js';

export const MISSIONS = [
  {
    id: 1, name: 'Dawn Mail', rings: 9, fuel: 100, hull: 100, wind: 3,
    blurb: 'All nine hoops, full tanks, a gentle lake breeze.',
  },
  {
    id: 2, name: 'Ash Courier', rings: 7, fuel: 62, hull: 100, wind: 8,
    blurb: 'Seven hoops on a lean tank while ash drifts across the course.',
  },
  {
    id: 3, name: 'Caldera Gale', rings: 9, fuel: 84, hull: 78, wind: 15,
    blurb: 'Every hoop in a gusting gale, hull already patched twice.',
  },
];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function newSortie(missionIndex = 0) {
  const mission = MISSIONS[missionIndex];
  return {
    phase: 'title', // title | flying | won | lost
    mission,
    missionIndex,
    time: 0,
    // Start on the water at the south end of the strip, facing north.
    x: WORLD.runway.x, y: 6, z: -980,
    heading: 0, bank: 0, pitch: 0,
    speed: 0, vy: 0, throttle: 0,
    flaps: false, brake: false, view: 'chase', paused: false,
    fuel: mission.fuel, hull: mission.hull,
    ringIndex: 0, ringsHit: 0, ringsMissed: 0,
    score: 0, combo: 0, bestCombo: 0,
    message: '', messageT: 0,
    endTitle: '', endLines: [], splash: 0, shake: 0,
    windPhase: Math.random() * 9,
  };
}

export function startFlying(s) {
  s.phase = 'flying';
  s.throttle = 0.85;
  s.message = 'Throttle up — lift off and take the Dock Gate hoop.';
  s.messageT = 4;
}

/** Current crosswind (m/s, + pushes east) with slow gusts. */
export function windAt(s) {
  const base = s.mission.wind;
  return base * (0.55 + 0.45 * Math.sin(s.time * 0.23 + s.windPhase))
    + base * 0.35 * Math.sin(s.time * 1.7 + s.windPhase * 2);
}

export function stallSpeed(s) {
  return s.flaps ? 24 : 31;
}

function endSortie(s, won, title, lines) {
  s.phase = won ? 'won' : 'lost';
  s.endTitle = title;
  s.endLines = lines;
  s.throttle = 0;
}

/**
 * Advance the sortie by dt seconds.
 * input: { bank, pitch, throttleDelta, flaps, brake } each -1..1 / boolean.
 * Returns event names ('ring', 'miss', 'stall', 'splash', 'scrape') for sound.
 */
export function stepFlight(s, input, dt) {
  const events = [];
  if (s.phase !== 'flying' || s.paused) return events;
  s.time += dt;
  if (s.messageT > 0) s.messageT -= dt;
  s.shake = Math.max(0, s.shake - dt * 2.2);
  s.splash = Math.max(0, s.splash - dt);

  // --- controls -----------------------------------------------------------
  s.throttle = clamp(s.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  s.flaps = input.flaps;
  s.brake = input.brake;
  const bankTarget = input.bank * 0.95;
  s.bank += (bankTarget - s.bank) * Math.min(1, dt * 3.2);
  const pitchTarget = input.pitch * 0.42;
  s.pitch += (pitchTarget - s.pitch) * Math.min(1, dt * 2.6);

  // --- aerodynamics -------------------------------------------------------
  const stall = stallSpeed(s);
  const stalled = s.speed < stall && s.y > 14;
  const thrust = s.throttle * 26;
  const drag = 0.0016 * s.speed * s.speed + (s.flaps ? 2.2 : 0) + (s.brake ? 7.5 : 0);
  const gravityAlong = -9.8 * Math.sin(s.pitch) * 1.55;
  s.speed = clamp(s.speed + (thrust - drag + gravityAlong) * dt, 0, 96);

  const turnRate = (9.8 * Math.tan(s.bank)) / Math.max(26, s.speed);
  s.heading = wrapAngle(s.heading + turnRate * dt);

  let climb = Math.sin(s.pitch) * s.speed * 0.82;
  if (stalled) climb -= (stall - s.speed) * 0.85;
  // Slow and low with the throttle closed, she settles onto the lake; with
  // power on she is still in the takeoff run and stays on the step.
  if (s.speed < stall && s.y > 4.5 && s.throttle < 0.5) climb -= (stall - s.speed) * 0.5;
  if (s.speed < 20 && s.y <= 8 && s.throttle >= 0.5) climb = Math.min(climb, 0);
  s.vy += (climb - s.vy) * Math.min(1, dt * 2.4);

  const wind = windAt(s);
  s.x += (Math.sin(s.heading) * s.speed + wind) * dt;
  s.z += Math.cos(s.heading) * s.speed * dt;
  s.y += s.vy * dt;
  s.y = Math.min(s.y, 980);

  // Fuel burns with throttle; an empty tank means a glide home or the lake.
  s.fuel = Math.max(0, s.fuel - dt * (0.32 + s.throttle * 1.05));
  if (s.fuel <= 0) s.throttle = 0;

  // --- rings --------------------------------------------------------------
  const ring = RINGS[s.ringIndex];
  if (ring && s.ringIndex < s.mission.rings) {
    const d = Math.hypot(s.x - ring.x, s.y - ring.y, s.z - ring.z);
    if (d < ring.radius) {
      const centred = 1 - d / ring.radius;
      s.combo += 1;
      s.bestCombo = Math.max(s.bestCombo, s.combo);
      const points = Math.round(120 + 260 * centred + 40 * (s.combo - 1));
      s.score += points;
      s.ringsHit += 1;
      s.ringIndex += 1;
      s.message = centred > 0.72
        ? `${ring.name} — dead centre! +${points}`
        : `${ring.name} threaded. +${points}`;
      s.messageT = 3;
      events.push('ring');
    } else if (s.z > ring.z + 420 && s.ringIndex === 0) {
      // Flew well past the first hoop without it: it stays lit, turn back.
      s.message = 'The Dock Gate is behind you — bank around.';
      s.messageT = 2.5;
    }
  }

  // --- ground, water and the landing --------------------------------------
  const ground = Math.max(0, terrainHeight(s.x, s.z));
  const overWater = isWater(s.x, s.z);
  const floor = overWater ? 4 : ground + 4;
  if (s.y <= floor) {
    s.y = floor;
    const courseDone = s.ringIndex >= s.mission.rings;
    const onStrip = overWater
      && Math.abs(s.x - WORLD.runway.x) < 85
      && s.z > WORLD.runway.z0 && s.z < WORLD.runway.z1;
    const gentle = s.vy > -7.5 && Math.abs(s.bank) < 0.34;
    const northbound = Math.abs(wrapAngle(s.heading)) < 0.42;

    if (s.time < 6 && s.ringsHit === 0 && s.speed > 4 && gentle) {
      // Still in the takeoff run / a first bounce on the lake: keep rolling.
      s.vy = Math.max(0, s.vy);
      if (s.speed > 38 && s.pitch > 0.08) { s.y += 2; s.vy = 3; }
    } else if (onStrip && courseDone && gentle && northbound && s.speed < 52) {
      const silk = s.vy > -3 && Math.abs(s.bank) < 0.14;
      const bonuses = [
        ['Hoops threaded', s.ringsHit * 0], // already in score; shown for the tally
        ['Fuel to spare', Math.round(s.fuel * 4)],
        ['Hull intact', Math.round(s.hull * 3)],
        [silk ? 'Silk splashdown' : 'Splashdown', silk ? 400 : 180],
        ['Dawn bonus (under 3:30)', s.time < 210 ? 250 : 0],
      ];
      const bonusTotal = bonuses.reduce((a, b) => a + b[1], 0);
      s.score += bonusTotal;
      s.splash = 1.6;
      events.push('splash');
      endSortie(s, true, 'Mail delivered — home on the lake', [
        `Score ${s.score} · ${s.ringsHit}/${s.mission.rings} hoops · best combo ×${s.bestCombo}`,
        ...bonuses.filter((b) => b[1] > 0).map((b) => `${b[0]} +${b[1]}`),
        `Time ${formatTime(s.time)} · fuel ${Math.round(s.fuel)}% · hull ${Math.round(s.hull)}%`,
      ]);
    } else if (overWater && gentle && s.speed < 40 && !courseDone) {
      // A forgiving ditching early: bounce off, lose hull, keep flying.
      s.hull -= 12;
      s.shake = 0.7;
      s.vy = 6;
      s.y = floor + 6;
      s.message = 'Hull scraped the lake — the mail still has hoops to fly.';
      s.messageT = 3;
      events.push('scrape');
      if (s.hull <= 0) {
        endSortie(s, false, 'LARAS settles into the caldera lake', [
          `Score ${s.score} · ${s.ringsHit}/${s.mission.rings} hoops threaded`,
          'The patched hull gave up. The village boats fish out the mail sacks.',
        ]);
      }
    } else {
      const why = !overWater
        ? 'The terraces are no runway. LARAS cartwheels into the pines.'
        : !courseDone
          ? 'Down before the course was flown — the hoops still burn brass-bright.'
          : !northbound
            ? 'Sideways across the buoys: a float digs in and slews her round.'
            : s.speed >= 52
              ? 'Far too hot for the strip — she porpoises through the far buoys.'
              : 'Too steep, too banked: the lake takes her hard.';
      s.shake = 1;
      events.push('splash');
      endSortie(s, false, 'Sortie lost', [
        `Score ${s.score} · ${s.ringsHit}/${s.mission.rings} hoops · best combo ×${s.bestCombo}`,
        why,
        `Time ${formatTime(s.time)} · fuel ${Math.round(s.fuel)}% · hull ${Math.round(s.hull)}%`,
      ]);
    }
  }

  if (stalled && Math.random() < dt * 2) events.push('stall');
  return events;
}

export function formatTime(t) {
  const m = Math.floor(t / 60);
  const sec = Math.floor(t % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
}

export function headingDeg(s) {
  return ((s.heading * 180) / Math.PI + 360) % 360;
}
