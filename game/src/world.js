// Kawah Post — the caldera the mail plane flies over.
// One dawn-lit volcanic lake: a smoking cone to the north-west, a terraced
// rim, pine slopes, a lakeside village, and a buoy-marked water runway.
// Everything is deterministic (seeded) so screenshots and replays agree.

export const WORLD = {
  size: 4400,            // metres, square, centred on the lake
  lakeLevel: 0,
  lakeCentre: { x: 150, z: -250 },
  lakeRadius: 1180,
  volcano: { x: -1250, z: 1250, peak: 620, base: 1150 },
  runway: { x: 150, z0: -1150, z1: 350, heading: 0 }, // northbound water strip
};

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Terrain height in metres at (x, z). The lake surface is 0. */
export function terrainHeight(x, z) {
  const { lakeCentre: lc, lakeRadius, volcano: v } = WORLD;
  const dLake = Math.hypot(x - lc.x, z - lc.z);
  const dVol = Math.hypot(x - v.x, z - v.z);

  // Volcano cone with a crater dip and ash gullies carved down its flanks.
  let cone = 0;
  if (dVol < v.base) {
    const t = 1 - dVol / v.base;
    cone = v.peak * Math.pow(t, 1.35);
    const ang = Math.atan2(z - v.z, x - v.x);
    cone -= 26 * Math.pow(Math.max(0, Math.sin(ang * 9 + 1.7)), 3) * t;
    if (dVol < 150) cone -= 95 * (1 - dVol / 150); // crater bowl
  }

  // Caldera rim: a ring of hills around the lake, terraced on the south-east.
  const rimBand = Math.exp(-Math.pow((dLake - 1650) / 620, 2));
  let rim = 300 * rimBand;
  const angLake = Math.atan2(z - lc.z, x - lc.x);
  rim *= 0.75 + 0.45 * Math.sin(angLake * 3 + 0.6);
  const terraceZone = smooth(0.2, 0.9, Math.sin(angLake + 2.4)) * rimBand;
  if (terraceZone > 0.05 && rim > 12) {
    const step = 22;
    rim = rim * (1 - terraceZone) + Math.round(rim / step) * step * terraceZone;
  }

  // Rolling foothills and a river valley running south from the lake.
  let hills = 46 * Math.sin(x / 520 + 1.3) * Math.cos(z / 610 - 0.4)
    + 30 * Math.sin((x + z) / 340);
  const riverX = 150 + 260 * Math.sin(z / 700);
  const river = Math.exp(-Math.pow((x - riverX) / 190, 2)) * smooth(-400, -1500, z);
  hills -= 70 * river;

  let h = Math.max(cone, rim + Math.max(0, hills));
  // Flatten into the lake basin and the village shore.
  const basin = smooth(lakeRadius * 0.92, lakeRadius * 1.35, dLake);
  h *= basin;
  const dVillage = Math.hypot(x - 1180, z + 620);
  h *= 0.25 + 0.75 * smooth(120, 520, dVillage);
  return h;
}

export function isWater(x, z) {
  const { lakeCentre: lc, lakeRadius } = WORLD;
  return Math.hypot(x - lc.x, z - lc.z) < lakeRadius && terrainHeight(x, z) < 2;
}

/** The mail course: nine brass hoops strung around the caldera. */
export const RINGS = [
  { x: 150, y: 150, z: 620, name: 'Dock Gate' },
  { x: -520, y: 230, z: 980, name: 'Ash Drift' },
  { x: -1080, y: 360, z: 620, name: 'Crater Shoulder' },
  { x: -1150, y: 300, z: -180, name: 'Pine Wall' },
  { x: -620, y: 190, z: -880, name: 'South Mist' },
  { x: 260, y: 150, z: -1180, name: 'River Mouth' },
  { x: 1020, y: 210, z: -820, name: 'Village Bell' },
  { x: 1250, y: 320, z: 60, name: 'Terrace Climb' },
  { x: 760, y: 240, z: 900, name: 'Home Turn' },
].map((r) => ({ ...r, radius: 58 }));

/** Deterministic scatter: pines, houses, boats, clouds, birds. */
export function buildScatter() {
  const rnd = mulberry(20261220);
  const pines = [];
  for (let i = 0; i < 900 && pines.length < 420; i++) {
    const x = (rnd() - 0.5) * WORLD.size;
    const z = (rnd() - 0.5) * WORLD.size;
    const h = terrainHeight(x, z);
    if (h > 18 && h < 380) pines.push({ x, z, h, s: 0.7 + rnd() * 0.9, tone: rnd() });
  }
  const houses = [];
  for (let i = 0; i < 46; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 60 + rnd() * 330;
    const x = 1180 + Math.cos(a) * r;
    const z = -620 + Math.sin(a) * r * 0.7;
    houses.push({ x, z, h: terrainHeight(x, z), rot: rnd() * Math.PI, tone: rnd() });
  }
  const boats = [];
  for (let i = 0; i < 14; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 300 + rnd() * 780;
    const x = WORLD.lakeCentre.x + Math.cos(a) * r;
    const z = WORLD.lakeCentre.z + Math.sin(a) * r;
    if (Math.abs(x - WORLD.runway.x) > 130) boats.push({ x, z, rot: rnd() * Math.PI * 2, tone: rnd() });
  }
  const clouds = [];
  for (let i = 0; i < 26; i++) {
    clouds.push({
      x: (rnd() - 0.5) * 5200, y: 520 + rnd() * 320, z: (rnd() - 0.5) * 5200,
      s: 90 + rnd() * 190, drift: 2 + rnd() * 4,
    });
  }
  const birds = [];
  for (let i = 0; i < 18; i++) {
    birds.push({ a: rnd() * Math.PI * 2, r: 500 + rnd() * 900, y: 200 + rnd() * 220, sp: 0.02 + rnd() * 0.03, ph: rnd() * 9 });
  }
  return { pines, houses, boats, clouds, birds };
}
