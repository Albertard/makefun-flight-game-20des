// Kawah Post — renderer. A hand-rolled perspective projection over the
// caldera: terraced terrain mesh, teal lake, pine slopes, village roofs,
// brass mail hoops, ash plume, and LARAS the floatplane in chase or cockpit
// view, with lit instruments and a compass tape on the HUD.

import { RINGS, WORLD, terrainHeight } from './world.js';
import { MISSIONS, formatTime, headingDeg, stallSpeed, windAt } from './flight.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
const FOCAL = 640;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

function mix(c1, c2, t) {
  return [
    Math.round(lerp(c1[0], c2[0], t)),
    Math.round(lerp(c1[1], c2[1], t)),
    Math.round(lerp(c1[2], c2[2], t)),
  ];
}
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

const PAL = {
  waterDeep: [24, 96, 110], waterLite: [64, 158, 160],
  shore: [214, 196, 150], meadow: [104, 156, 84], terraceA: [126, 176, 92],
  terraceB: [168, 196, 104], pine: [44, 92, 66], rock: [122, 108, 96],
  ash: [176, 166, 154], crater: [92, 78, 72],
};

export class Renderer {
  constructor(canvas, scatter) {
    this.ctx = canvas.getContext('2d');
    this.scatter = scatter;
  }

  camera(s) {
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    if (s.view === 'cockpit' && s.phase === 'flying') {
      return { x: s.x + fx * 4, y: s.y + 4.5, z: s.z + fz * 4, pitch: s.pitch * 0.85 };
    }
    return {
      x: s.x - fx * 52, y: s.y + 15 - s.pitch * 18, z: s.z - fz * 52,
      pitch: s.pitch * 0.55 - 0.04,
    };
  }

  /** Project a world point; returns {x, y, depth, scale} or null if behind. */
  project(s, cam, x, y, z) {
    const dx = x - cam.x;
    const dy = y - cam.y;
    const dz = z - cam.z;
    const sinH = Math.sin(s.heading);
    const cosH = Math.cos(s.heading);
    const cx = dx * cosH - dz * sinH;
    const cz = dx * sinH + dz * cosH;
    if (cz < 6) return null;
    const cy = dy * Math.cos(cam.pitch) - cz * Math.sin(cam.pitch);
    let sx = VIEW_W / 2 + (cx / cz) * FOCAL;
    let sy = VIEW_H / 2 - (cy / cz) * FOCAL;
    // Roll the world against the bank so the horizon tilts as it should.
    const roll = -s.bank * (s.view === 'cockpit' ? 0.92 : 0.5);
    if (roll !== 0) {
      const ox = sx - VIEW_W / 2;
      const oy = sy - VIEW_H / 2;
      sx = VIEW_W / 2 + ox * Math.cos(roll) - oy * Math.sin(roll);
      sy = VIEW_H / 2 + ox * Math.sin(roll) + oy * Math.cos(roll);
    }
    return { x: sx, y: sy, depth: cz, scale: FOCAL / cz };
  }

  draw(s, now) {
    const ctx = this.ctx;
    const cam = this.camera(s);
    this.drawSky(s, cam, now);
    this.drawClouds(s, cam, now);
    this.drawTerrain(s, cam);
    this.drawRunway(s, cam, now);
    this.drawScatter(s, cam, now);
    this.drawRings(s, cam, now);
    this.drawPlume(s, cam, now);
    this.drawBirds(s, cam, now);
    if (s.view === 'cockpit' && s.phase === 'flying') this.drawCockpit(s, now);
    else this.drawPlane(s, now);
    if (s.phase === 'flying') this.drawHud(s, cam, now);
    if (s.phase === 'title') this.drawTitle(s, now);
    if (s.phase === 'won' || s.phase === 'lost') this.drawEnd(s, now);
    if (s.paused && s.phase === 'flying') this.drawPaused();
    if (s.shake > 0) {
      ctx.fillStyle = `rgba(255,240,220,${0.10 * s.shake})`;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
  }

  drawSky(s, cam, now) {
    const ctx = this.ctx;
    const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    g.addColorStop(0, '#7fb6d9');
    g.addColorStop(0.42, '#bfe0dd');
    g.addColorStop(0.62, '#f6ddae');
    g.addColorStop(0.78, '#f9c98b');
    g.addColorStop(1, '#e8a877');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // Lake base below the horizon, so near water the terrain mesh cannot
    // project (corners behind the camera) never shows sky through it.
    const horizonY = VIEW_H / 2 + cam.pitch * FOCAL;
    const sea = ctx.createLinearGradient(0, horizonY, 0, VIEW_H);
    sea.addColorStop(0, '#3d8b90');
    sea.addColorStop(1, '#1d5f6e');
    ctx.fillStyle = sea;
    ctx.fillRect(0, Math.max(0, horizonY), VIEW_W, VIEW_H);
    // Dawn sun in the east: project a far point along +x.
    const sun = this.project(s, cam, cam.x + 9000, 1250, cam.z + 2600);
    if (sun) {
      const rg = ctx.createRadialGradient(sun.x, sun.y, 8, sun.x, sun.y, 260);
      rg.addColorStop(0, 'rgba(255,246,214,0.95)');
      rg.addColorStop(0.18, 'rgba(255,224,150,0.75)');
      rg.addColorStop(1, 'rgba(255,205,130,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(sun.x, sun.y, 260, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff6d8';
      ctx.beginPath();
      ctx.arc(sun.x, sun.y, 34, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawClouds(s, cam, now) {
    const ctx = this.ctx;
    for (const c of this.scatter.clouds) {
      const x = c.x + ((now * c.drift) % 600) - 300;
      const p = this.project(s, cam, x, c.y, c.z);
      if (!p || p.depth > 5200) continue;
      const w = c.s * p.scale;
      if (w < 8) continue;
      ctx.fillStyle = 'rgba(255,250,240,0.78)';
      for (const [ox, oy, r] of [[0, 0, 0.5], [-0.42, 0.1, 0.36], [0.44, 0.12, 0.38], [0.1, -0.18, 0.34]]) {
        ctx.beginPath();
        ctx.ellipse(p.x + ox * w, p.y + oy * w * 0.4, r * w, r * w * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(244,205,170,0.35)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + w * 0.16, w * 0.52, w * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  terrainColor(x, z, h, slope) {
    const dVol = Math.hypot(x - WORLD.volcano.x, z - WORLD.volcano.z);
    const dLake = Math.hypot(x - WORLD.lakeCentre.x, z - WORLD.lakeCentre.z);
    if (h < 2 && dLake < WORLD.lakeRadius) {
      const t = clamp(1 - dLake / WORLD.lakeRadius, 0, 1);
      return mix(PAL.waterLite, PAL.waterDeep, t * 0.85);
    }
    if (h < 7) return PAL.shore;
    let c;
    if (dVol < 260) c = PAL.crater;
    else if (dVol < 820) c = mix(PAL.ash, PAL.rock, clamp((820 - dVol) / 560, 0, 1) * 0.4);
    else if (h > 330) c = PAL.rock;
    else if (h > 190) c = mix(PAL.pine, PAL.rock, (h - 190) / 160);
    else if (h > 60) {
      const band = Math.floor(h / 22) % 2;
      c = band ? PAL.terraceA : PAL.terraceB;
    } else c = PAL.meadow;
    const shade = clamp(1 - slope * 0.55, 0.55, 1.08);
    return [c[0] * shade, c[1] * shade, c[2] * shade];
  }

  drawTerrain(s, cam) {
    const ctx = this.ctx;
    const step = 150;
    const range = 2550;
    const gx = Math.round(cam.x / step) * step;
    const gz = Math.round(cam.z / step) * step;
    const quads = [];
    for (let ix = -range; ix < range; ix += step) {
      for (let iz = -range; iz < range; iz += step) {
        const x = gx + ix;
        const z = gz + iz;
        const corners = [
          [x, z], [x + step, z], [x + step, z + step], [x, z + step],
        ].map(([px, pz]) => {
          const h = Math.max(0, terrainHeight(px, pz));
          return { px, pz, h, p: this.project(s, cam, px, h, pz) };
        });
        if (corners.some((c) => !c.p)) continue;
        const depth = corners.reduce((a, c) => a + c.p.depth, 0) / 4;
        if (depth > 4200) continue;
        const hAvg = corners.reduce((a, c) => a + c.h, 0) / 4;
        const slope = Math.max(...corners.map((c) => c.h)) - Math.min(...corners.map((c) => c.h));
        quads.push({ corners, depth, color: this.terrainColor(x + step / 2, z + step / 2, hAvg, slope / step) });
      }
    }
    quads.sort((a, b) => b.depth - a.depth);
    for (const q of quads) {
      // Distance haze toward the dawn.
      const haze = clamp((q.depth - 1400) / 2800, 0, 0.62);
      ctx.fillStyle = css(mix(q.color, [246, 221, 174], haze));
      ctx.beginPath();
      q.corners.forEach((c, i) => (i ? ctx.lineTo(c.p.x, c.p.y) : ctx.moveTo(c.p.x, c.p.y)));
      ctx.closePath();
      ctx.fill();
    }
  }

  drawRunway(s, cam, now) {
    const ctx = this.ctx;
    const { runway } = WORLD;
    // Strip edges on the water.
    for (const side of [-58, 58]) {
      const a = this.project(s, cam, runway.x + side, 1.5, runway.z0);
      const b = this.project(s, cam, runway.x + side, 1.5, runway.z1);
      if (a && b) {
        ctx.strokeStyle = 'rgba(255,252,240,0.85)';
        ctx.lineWidth = clamp(3.2 * a.scale, 1.5, 9);
        ctx.setLineDash([26 * a.scale + 6, 20 * a.scale + 6]);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    // Centreline dashes.
    for (let z = runway.z0 + 60; z < runway.z1; z += 170) {
      const a = this.project(s, cam, runway.x, 1.5, z);
      const b = this.project(s, cam, runway.x, 1.5, z + 80);
      if (a && b && a.depth > 60) {
        ctx.strokeStyle = 'rgba(255,214,120,0.9)';
        ctx.lineWidth = clamp(4 * a.scale, 1.5, 11);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    // Buoys, bobbing, with lamps.
    for (let z = runway.z0; z <= runway.z1; z += 150) {
      for (const side of [-58, 58]) {
        const bob = Math.sin(now * 1.6 + z * 0.05 + side) * 0.7;
        const p = this.project(s, cam, runway.x + side, 2.5 + bob, z);
        if (!p || p.depth > 2600 || p.depth < 65) continue;
        const r = clamp(4.6 * p.scale, 1.6, 24);
        ctx.fillStyle = '#e4572e';
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff3cf';
        ctx.beginPath();
        ctx.arc(p.x, p.y - r * 1.15, r * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Dock and mail shed at the south threshold.
    const dock = this.project(s, cam, runway.x + 120, 4, runway.z0 - 40);
    if (dock && dock.depth < 2200) {
      const w = 90 * dock.scale;
      const h = 34 * dock.scale;
      ctx.fillStyle = '#8a5a3b';
      ctx.fillRect(dock.x - w / 2, dock.y - h * 0.35, w, h * 0.35);
      ctx.fillStyle = '#f3e5c8';
      ctx.fillRect(dock.x - w * 0.32, dock.y - h, w * 0.64, h * 0.68);
      ctx.fillStyle = '#b23a2e';
      ctx.beginPath();
      ctx.moveTo(dock.x - w * 0.4, dock.y - h);
      ctx.lineTo(dock.x, dock.y - h * 1.45);
      ctx.lineTo(dock.x + w * 0.4, dock.y - h);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawScatter(s, cam, now) {
    const ctx = this.ctx;
    const items = [];
    for (const p of this.scatter.pines) items.push({ kind: 'pine', ...p });
    for (const h of this.scatter.houses) items.push({ kind: 'house', ...h });
    for (const b of this.scatter.boats) items.push({ kind: 'boat', ...b, h: 0 });
    const drawn = [];
    for (const it of items) {
      const p = this.project(s, cam, it.x, it.h, it.z);
      if (p && p.depth < 3000 && p.x > -80 && p.x < VIEW_W + 80 && p.y > -60 && p.y < VIEW_H + 60) {
        drawn.push({ it, p });
      }
    }
    drawn.sort((a, b) => b.p.depth - a.p.depth);
    for (const { it, p } of drawn) {
      if (it.kind === 'pine') {
        const hgt = 30 * it.s * p.scale;
        if (hgt < 3) continue;
        ctx.fillStyle = '#5d4030';
        ctx.fillRect(p.x - hgt * 0.03, p.y - hgt * 0.22, hgt * 0.06, hgt * 0.22);
        ctx.fillStyle = it.tone > 0.5 ? '#2f6b4a' : '#26573d';
        for (let i = 0; i < 3; i++) {
          const w = hgt * (0.46 - i * 0.11);
          const yBase = p.y - hgt * (0.18 + i * 0.27);
          ctx.beginPath();
          ctx.moveTo(p.x - w / 2, yBase);
          ctx.lineTo(p.x, yBase - hgt * 0.42);
          ctx.lineTo(p.x + w / 2, yBase);
          ctx.closePath();
          ctx.fill();
        }
      } else if (it.kind === 'house') {
        const w = 34 * p.scale;
        const h = 20 * p.scale;
        if (w < 3) continue;
        ctx.fillStyle = it.tone > 0.5 ? '#f1e3c2' : '#e8d3ae';
        ctx.fillRect(p.x - w / 2, p.y - h, w, h);
        ctx.fillStyle = it.tone > 0.4 ? '#b23a2e' : '#8a4a34';
        ctx.beginPath();
        ctx.moveTo(p.x - w * 0.62, p.y - h);
        ctx.lineTo(p.x, p.y - h * 1.75);
        ctx.lineTo(p.x + w * 0.62, p.y - h);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffd977';
        ctx.fillRect(p.x - w * 0.28, p.y - h * 0.68, w * 0.16, h * 0.3);
        ctx.fillRect(p.x + w * 0.12, p.y - h * 0.68, w * 0.16, h * 0.3);
      } else {
        const w = 42 * p.scale;
        if (w < 4) continue;
        const bob = Math.sin(now * 1.3 + it.x) * 1.5 * p.scale;
        ctx.fillStyle = it.tone > 0.5 ? '#7a4a30' : '#5d6e8a';
        ctx.beginPath();
        ctx.moveTo(p.x - w / 2, p.y + bob);
        ctx.lineTo(p.x + w / 2, p.y + bob);
        ctx.lineTo(p.x + w * 0.34, p.y + w * 0.16 + bob);
        ctx.lineTo(p.x - w * 0.34, p.y + w * 0.16 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#4a3826';
        ctx.lineWidth = Math.max(1, 2 * p.scale);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y + bob);
        ctx.lineTo(p.x, p.y - w * 0.85 + bob);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,248,230,0.92)';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - w * 0.85 + bob);
        ctx.lineTo(p.x + w * 0.42, p.y - w * 0.06 + bob);
        ctx.lineTo(p.x, p.y - w * 0.06 + bob);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  drawRings(s, cam, now) {
    const ctx = this.ctx;
    const rings = RINGS.slice(0, s.mission.rings)
      .map((r, i) => ({ r, i, p: this.project(s, cam, r.x, r.y, r.z) }))
      .filter((o) => o.p)
      .sort((a, b) => b.p.depth - a.p.depth);
    for (const { r, i, p } of rings) {
      const done = i < s.ringIndex;
      const next = i === s.ringIndex;
      const pts = [];
      for (let k = 0; k <= 30; k++) {
        const a = (k / 30) * Math.PI * 2;
        const q = this.project(s, cam, r.x + Math.cos(a) * r.radius, r.y + Math.sin(a) * r.radius, r.z);
        if (q) pts.push(q);
      }
      if (pts.length < 8) continue;
      const pulse = next ? 0.75 + 0.25 * Math.sin(now * 4) : 1;
      ctx.strokeStyle = done
        ? 'rgba(110,220,150,0.55)'
        : next ? `rgba(255,196,64,${0.95 * pulse})` : 'rgba(255,226,160,0.5)';
      ctx.lineWidth = Math.max(2, (next ? 7 : 4.5) * p.scale);
      ctx.shadowColor = next ? 'rgba(255,180,40,0.9)' : 'transparent';
      ctx.shadowBlur = next ? 22 : 0;
      ctx.beginPath();
      pts.forEach((q, k) => (k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
      ctx.closePath();
      ctx.stroke();
      ctx.shadowBlur = 0;
      // Pennants on the hoop.
      for (const a of [Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6]) {
        const q = this.project(s, cam, r.x + Math.cos(a) * r.radius, r.y + Math.sin(a) * r.radius, r.z);
        if (!q) continue;
        const f = Math.max(3, 15 * p.scale);
        ctx.fillStyle = done ? '#6edc96' : next ? '#e4572e' : '#d9a441';
        ctx.beginPath();
        ctx.moveTo(q.x, q.y);
        ctx.lineTo(q.x + f, q.y + f * 0.32);
        ctx.lineTo(q.x, q.y + f * 0.64);
        ctx.closePath();
        ctx.fill();
      }
      if (next && p.depth < 2400) {
        ctx.font = `700 ${Math.max(13, 21 * p.scale)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(40,26,10,0.75)';
        const label = `${i + 1} · ${r.name} · ${Math.round(p.depth)} m`;
        ctx.fillText(label, p.x + 1, p.y - r.radius * p.scale - 13);
        ctx.fillStyle = '#ffe9b0';
        ctx.fillText(label, p.x, p.y - r.radius * p.scale - 14);
      }
    }
  }

  drawPlume(s, cam, now) {
    const ctx = this.ctx;
    const v = WORLD.volcano;
    for (let i = 0; i < 22; i++) {
      const t = (now * 0.045 + i / 22) % 1;
      const x = v.x + t * 620 + Math.sin(i * 7.3) * 40 * t;
      const y = v.peak - 60 + t * 430;
      const z = v.z + t * 180;
      const p = this.project(s, cam, x, y, z);
      if (!p) continue;
      const r = (36 + t * 190) * p.scale;
      ctx.fillStyle = `rgba(238,230,222,${0.34 * (1 - t)})`;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r, r * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Crater glow.
    const glow = this.project(s, cam, v.x, v.peak - 72, v.z);
    if (glow) {
      ctx.fillStyle = 'rgba(255,120,40,0.55)';
      ctx.beginPath();
      ctx.ellipse(glow.x, glow.y, 90 * glow.scale, 26 * glow.scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawBirds(s, cam, now) {
    const ctx = this.ctx;
    ctx.strokeStyle = 'rgba(40,50,60,0.8)';
    for (const b of this.scatter.birds) {
      const a = b.a + now * b.sp;
      const x = WORLD.lakeCentre.x + Math.cos(a) * b.r;
      const z = WORLD.lakeCentre.z + Math.sin(a) * b.r;
      const p = this.project(s, cam, x, b.y + Math.sin(now + b.ph) * 8, z);
      if (!p || p.depth > 1600) continue;
      const w = Math.max(3, 13 * p.scale);
      const flap = Math.sin(now * 9 + b.ph) * w * 0.45;
      ctx.lineWidth = Math.max(1, 2 * p.scale);
      ctx.beginPath();
      ctx.moveTo(p.x - w, p.y - flap);
      ctx.quadraticCurveTo(p.x - w * 0.3, p.y + w * 0.2, p.x, p.y);
      ctx.quadraticCurveTo(p.x + w * 0.3, p.y + w * 0.2, p.x + w, p.y - flap);
      ctx.stroke();
    }
  }

  drawPlane(s, now) {
    const ctx = this.ctx;
    const cx = VIEW_W / 2;
    const cy = (s.phase === 'title' ? VIEW_H * 0.47 : VIEW_H * 0.62) - s.pitch * 90;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(s.bank * 0.82);
    const bob = Math.sin(now * 2.1) * 2.5;
    ctx.translate(0, bob);
    // Floats and struts.
    ctx.strokeStyle = '#6b4a34';
    ctx.lineWidth = 5;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 34, 26);
      ctx.lineTo(side * 62, 74);
      ctx.moveTo(side * 8, 34);
      ctx.lineTo(side * 58, 74);
      ctx.stroke();
      ctx.fillStyle = '#e4572e';
      ctx.beginPath();
      ctx.ellipse(side * 64, 84, 62, 13, side * 0.04, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f6e7c8';
      ctx.beginPath();
      ctx.ellipse(side * 64, 79, 58, 8, side * 0.04, 0, Math.PI * 2);
      ctx.fill();
    }
    // Wings (high wing, cream with coral tips).
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#f6e7c8';
      ctx.beginPath();
      ctx.moveTo(side * 18, -34);
      ctx.lineTo(side * 238, -52);
      ctx.lineTo(side * 252, -30);
      ctx.lineTo(side * 24, -8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#e4572e';
      ctx.beginPath();
      ctx.moveTo(side * 196, -48);
      ctx.lineTo(side * 238, -52);
      ctx.lineTo(side * 252, -30);
      ctx.lineTo(side * 204, -24);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(107,74,52,0.8)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(side * 30, 18);
      ctx.lineTo(side * 150, -36);
      ctx.stroke();
    }
    // Fuselage.
    const body = ctx.createLinearGradient(0, -46, 0, 52);
    body.addColorStop(0, '#ff8a5c');
    body.addColorStop(0.55, '#e4572e');
    body.addColorStop(1, '#b23a2e');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(0, 2, 44, 56, 0, 0, Math.PI * 2);
    ctx.fill();
    // Tail fin behind the cabin.
    ctx.fillStyle = '#b23a2e';
    ctx.beginPath();
    ctx.moveTo(-6, -38);
    ctx.lineTo(0, -96);
    ctx.lineTo(16, -40);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f6e7c8';
    ctx.font = '800 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('LARAS', 0, 34);
    // Cabin glass with the pilot's silhouette.
    ctx.fillStyle = '#bfe6ea';
    ctx.beginPath();
    ctx.ellipse(0, -22, 30, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(38,52,66,0.85)';
    ctx.beginPath();
    ctx.arc(0, -20, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-11, -12, 22, 14);
    ctx.fillStyle = '#e4572e';
    ctx.fillRect(-13, -34, 26, 7); // cap
    // Mail sacks strapped aft.
    ctx.fillStyle = '#c9a86a';
    ctx.beginPath();
    ctx.ellipse(-30, 30, 17, 13, 0.4, 0, Math.PI * 2);
    ctx.ellipse(30, 30, 17, 13, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (s.splash > 0) this.drawSplash(cx, cy + 110, s.splash);
  }

  drawSplash(x, y, t) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(240,252,252,0.85)';
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI - Math.PI;
      const r = (1.7 - t) * 150 * (0.5 + ((i * 37) % 10) / 14);
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * r * 1.7, y + Math.sin(a) * r * 0.4 - t * 26, 5 + (i % 4) * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawCockpit(s, now) {
    const ctx = this.ctx;
    // Nose and propeller blur.
    ctx.fillStyle = '#e4572e';
    ctx.beginPath();
    ctx.ellipse(VIEW_W / 2, VIEW_H * 0.86, 150, 92, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(60,44,34,0.28)';
    ctx.beginPath();
    ctx.ellipse(VIEW_W / 2, VIEW_H * 0.66, 26, 210, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a2c22';
    ctx.beginPath();
    ctx.arc(VIEW_W / 2, VIEW_H * 0.66, 17, 0, Math.PI * 2);
    ctx.fill();
    // Windshield pillars.
    ctx.fillStyle = '#4a3428';
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(VIEW_W / 2 + side * 430, VIEW_H * 0.52);
      ctx.rotate(side * 0.34);
      ctx.fillRect(-15, -330, 30, 660);
      ctx.restore();
    }
    // Dashboard.
    const dashY = VIEW_H - 168;
    ctx.fillStyle = '#2e2620';
    ctx.beginPath();
    ctx.moveTo(90, VIEW_H);
    ctx.lineTo(150, dashY);
    ctx.quadraticCurveTo(VIEW_W / 2, dashY - 58, VIEW_W - 150, dashY);
    ctx.lineTo(VIEW_W - 90, VIEW_H);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#57463a';
    ctx.fillRect(150, dashY - 4, VIEW_W - 300, 7);
    const gauges = [
      ['SPEED', `${Math.round(s.speed * 3.6)}`, 'km/h', s.speed / 96],
      ['ALTITUDE', `${Math.round(s.y)}`, 'm', s.y / 700],
      ['HEADING', `${String(Math.round(headingDeg(s))).padStart(3, '0')}°`, '', headingDeg(s) / 360],
      ['CLIMB', `${s.vy >= 0 ? '+' : ''}${s.vy.toFixed(0)}`, 'm/s', clamp(0.5 + s.vy / 36, 0, 1)],
      ['FUEL', `${Math.round(s.fuel)}%`, '', s.fuel / 100],
      ['HULL', `${Math.round(s.hull)}%`, '', s.hull / 100],
    ];
    gauges.forEach(([label, value, unit, frac], i) => {
      const gx = 268 + i * 150;
      const gy = dashY + 76;
      ctx.fillStyle = '#17120e';
      ctx.beginPath();
      ctx.arc(gx, gy, 56, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c9a86a';
      ctx.lineWidth = 3;
      ctx.stroke();
      const a = Math.PI * 0.78 + clamp(frac, 0, 1) * Math.PI * 1.44;
      ctx.strokeStyle = '#ffd977';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + Math.cos(a) * 42, gy + Math.sin(a) * 42);
      ctx.stroke();
      ctx.fillStyle = '#fff3cf';
      ctx.font = '800 21px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(value, gx, gy + 26);
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillStyle = '#cbb98f';
      ctx.fillText(unit ? `${label} ${unit}` : label, gx, gy - 34);
    });
    // Artificial horizon ball.
    const hx = VIEW_W / 2;
    const hy = dashY + 76;
    ctx.save();
    ctx.beginPath();
    ctx.arc(hx, hy - 118, 40, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(hx, hy - 118);
    ctx.rotate(-s.bank);
    ctx.fillStyle = '#7fb6d9';
    ctx.fillRect(-60, -60 + s.pitch * 46, 120, 60);
    ctx.fillStyle = '#8a6a48';
    ctx.fillRect(-60, s.pitch * 46, 120, 60);
    ctx.restore();
    ctx.strokeStyle = '#c9a86a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(hx, hy - 118, 40, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffd977';
    ctx.beginPath();
    ctx.moveTo(hx - 24, hy - 118);
    ctx.lineTo(hx - 7, hy - 118);
    ctx.moveTo(hx + 7, hy - 118);
    ctx.lineTo(hx + 24, hy - 118);
    ctx.stroke();
    void now;
  }

  panel(x, y, w, h, alpha = 0.62) {
    const ctx = this.ctx;
    ctx.fillStyle = `rgba(24,30,34,${alpha})`;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,119,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  bar(x, y, w, frac, color, label, value) {
    const ctx = this.ctx;
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e8ddc2';
    ctx.fillText(label, x, y - 5);
    ctx.textAlign = 'right';
    ctx.fillText(value, x + w, y - 5);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, 10, 5);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, Math.max(6, w * clamp(frac, 0, 1)), 10, 5);
    ctx.fill();
  }

  drawHud(s, cam, now) {
    const ctx = this.ctx;
    // Compass tape across the top.
    this.panel(VIEW_W / 2 - 260, 16, 520, 46);
    const hdg = headingDeg(s);
    ctx.font = '800 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (let d = -60; d <= 60; d += 15) {
      const deg = ((Math.round(hdg / 15) * 15 + d) % 360 + 360) % 360;
      const off = ((deg - hdg + 540) % 360) - 180;
      const x = VIEW_W / 2 + off * 4.1;
      if (x < VIEW_W / 2 - 248 || x > VIEW_W / 2 + 248) continue;
      const name = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[deg];
      ctx.fillStyle = name ? '#ffd977' : 'rgba(232,221,194,0.75)';
      ctx.fillText(name || String(deg).padStart(3, '0'), x, 46);
      ctx.fillRect(x - 1, 50, 2, 7);
    }
    ctx.fillStyle = '#e4572e';
    ctx.beginPath();
    ctx.moveTo(VIEW_W / 2 - 8, 14);
    ctx.lineTo(VIEW_W / 2 + 8, 14);
    ctx.lineTo(VIEW_W / 2, 26);
    ctx.closePath();
    ctx.fill();

    // Left instruments: altitude, speed, heading big and lit.
    this.panel(22, 22, 232, 196);
    const rows = [
      ['ALTITUDE', `${Math.round(s.y)} m`],
      ['AIRSPEED', `${Math.round(s.speed * 3.6)} km/h`],
      ['HEADING', `${String(Math.round(hdg)).padStart(3, '0')}°`],
      ['CLIMB', `${s.vy >= 0 ? '+' : ''}${s.vy.toFixed(1)} m/s`],
      ['WIND', `${windAt(s) >= 0 ? '→' : '←'} ${Math.abs(windAt(s)).toFixed(0)} m/s`],
    ];
    rows.forEach(([label, value], i) => {
      const y = 56 + i * 34;
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#b9c8bd';
      ctx.fillText(label, 40, y);
      ctx.font = '800 23px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#fff3cf';
      ctx.fillText(value, 238, y + 2);
    });
    if (s.speed < stallSpeed(s) && s.y > 14) {
      ctx.fillStyle = Math.sin(now * 10) > 0 ? '#ff5340' : '#8a2018';
      ctx.font = '900 19px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⚠ STALL', 138, 210);
    }

    // Right: score, hoops, combo, clock, chart.
    this.panel(VIEW_W - 254, 22, 232, 196);
    ctx.textAlign = 'left';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillStyle = '#b9c8bd';
    ctx.fillText('SCORE', VIEW_W - 236, 52);
    ctx.font = '900 34px system-ui, sans-serif';
    ctx.fillStyle = '#ffd977';
    ctx.fillText(String(s.score), VIEW_W - 236, 88);
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillStyle = '#fff3cf';
    const hoopText = s.ringIndex >= s.mission.rings
      ? 'Course done — land northbound!'
      : `Hoop ${s.ringIndex + 1}/${s.mission.rings} · ${RINGS[s.ringIndex].name}`;
    ctx.fillText(hoopText, VIEW_W - 236, 114);
    ctx.fillText(`Combo ×${s.combo}   Time ${formatTime(s.time)}`, VIEW_W - 236, 138);
    this.drawChart(s, VIEW_W - 236, 148, 196, 58);

    // Bottom bars: fuel, hull (lives), throttle.
    this.panel(22, VIEW_H - 108, 300, 86);
    this.bar(40, VIEW_H - 74, 264, s.fuel / 100, s.fuel < 22 ? '#ff5340' : '#ffb340', 'FUEL', `${Math.round(s.fuel)}%`);
    this.bar(40, VIEW_H - 40, 264, s.hull / 100, s.hull < 32 ? '#ff5340' : '#6edc96', 'HULL', `${Math.round(s.hull)}%`);
    this.panel(VIEW_W - 322, VIEW_H - 108, 300, 86);
    this.bar(VIEW_W - 304, VIEW_H - 74, 264, s.throttle, '#7fd4e8', 'THROTTLE', `${Math.round(s.throttle * 100)}%`);
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e8ddc2';
    ctx.fillText(
      `${s.flaps ? 'FLAPS down' : 'flaps up'} · ${s.brake ? 'BRAKE out' : 'brake in'} · ${s.view} view (C)`,
      VIEW_W - 304, VIEW_H - 36,
    );

    // Guidance arrow toward the next hoop (or the strip).
    const target = s.ringIndex < s.mission.rings
      ? RINGS[s.ringIndex]
      : { x: WORLD.runway.x, y: 60, z: -300, name: 'the strip' };
    const bearing = Math.atan2(target.x - s.x, target.z - s.z);
    let rel = bearing - s.heading;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    const ax = VIEW_W / 2;
    const ay = 104;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(rel);
    ctx.fillStyle = '#ffd977';
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(11, 12);
    ctx.lineTo(0, 5);
    ctx.lineTo(-11, 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(24,30,34,0.8)';
    const dist = Math.round(Math.hypot(target.x - s.x, target.z - s.z));
    ctx.fillText(`${target.name} · ${dist} m`, ax + 1, ay + 40);
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText(`${target.name} · ${dist} m`, ax, ay + 39);
    void cam;

    if (s.messageT > 0 && s.message) {
      ctx.font = '800 24px system-ui, sans-serif';
      const w = ctx.measureText(s.message).width + 56;
      this.panel(VIEW_W / 2 - w / 2, VIEW_H - 176, w, 52, 0.72);
      ctx.fillStyle = '#fff3cf';
      ctx.textAlign = 'center';
      ctx.fillText(s.message, VIEW_W / 2, VIEW_H - 142);
    }
  }

  drawChart(s, x, y, w, h) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(64,158,160,0.5)';
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h / 2, w * 0.34, h * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();
    const px = (wx) => x + w / 2 + (wx / 4400) * w;
    const pz = (wz) => y + h / 2 - (wz / 4400) * h * 1.9;
    ctx.strokeStyle = '#ffd977';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px(WORLD.runway.x), pz(WORLD.runway.z0));
    ctx.lineTo(px(WORLD.runway.x), pz(WORLD.runway.z1));
    ctx.stroke();
    RINGS.slice(0, s.mission.rings).forEach((r, i) => {
      ctx.fillStyle = i < s.ringIndex ? '#6edc96' : i === s.ringIndex ? '#ffb340' : 'rgba(255,233,176,0.65)';
      ctx.beginPath();
      ctx.arc(px(r.x), pz(r.z), i === s.ringIndex ? 4.5 : 3, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.save();
    ctx.translate(px(s.x), pz(s.z));
    ctx.rotate(s.heading);
    ctx.fillStyle = '#ff8a5c';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawTitle(s, now) {
    const ctx = this.ctx;
    const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    grad.addColorStop(0, 'rgba(20,34,44,0.42)');
    grad.addColorStop(0.55, 'rgba(20,34,44,0.08)');
    grad.addColorStop(1, 'rgba(20,34,44,0.55)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = 'center';
    ctx.font = '900 104px Georgia, serif';
    ctx.fillStyle = 'rgba(40,26,10,0.65)';
    ctx.fillText('KAWAH POST', VIEW_W / 2 + 4, 138);
    ctx.fillStyle = '#fff3cf';
    ctx.fillText('KAWAH POST', VIEW_W / 2, 134);
    ctx.font = 'italic 700 27px Georgia, serif';
    ctx.fillStyle = '#ffd977';
    ctx.fillText('the dawn mail over a volcanic lake', VIEW_W / 2, 178);
    ctx.font = '600 19px system-ui, sans-serif';
    ctx.fillStyle = '#f6e7c8';
    ctx.fillText(
      'Fly LARAS the floatplane through the brass hoops, then splash down northbound between the buoys.',
      VIEW_W / 2, 214,
    );
    // Mission cards.
    MISSIONS.forEach((m, i) => {
      const x = VIEW_W / 2 - 468 + i * 320;
      const y = 452;
      const selected = i === s.missionIndex;
      this.panel(x, y, 296, 128, selected ? 0.88 : 0.62);
      if (selected) {
        ctx.strokeStyle = '#ffd977';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(x, y, 296, 128, 14);
        ctx.stroke();
      }
      ctx.textAlign = 'left';
      ctx.font = '900 23px system-ui, sans-serif';
      ctx.fillStyle = selected ? '#ffd977' : '#fff3cf';
      ctx.fillText(`${m.id} · ${m.name}`, x + 20, y + 38);
      ctx.font = '600 15.5px system-ui, sans-serif';
      ctx.fillStyle = '#e8ddc2';
      wrapText(ctx, m.blurb, x + 20, y + 66, 256, 21);
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillStyle = '#b9c8bd';
      ctx.fillText(`${m.rings} hoops · fuel ${m.fuel}% · wind ${m.wind} m/s`, x + 20, y + 112);
    });
    ctx.textAlign = 'center';
    ctx.font = '800 25px system-ui, sans-serif';
    ctx.fillStyle = Math.sin(now * 3) > -0.25 ? '#fff3cf' : '#ffd977';
    ctx.fillText('Press ENTER or click to take off', VIEW_W / 2, 636);
    ctx.font = '600 16.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(246,231,200,0.92)';
    ctx.fillText(
      '← → bank · ↑ ↓ climb/dive · W/S throttle · mouse steers · F flaps · Space brake · C cockpit · P pause · M sound',
      VIEW_W / 2, 674,
    );
  }

  drawEnd(s, now) {
    const ctx = this.ctx;
    ctx.fillStyle = s.phase === 'won' ? 'rgba(18,44,40,0.38)' : 'rgba(44,20,16,0.45)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const w = 720;
    const h = 330;
    const x = VIEW_W / 2 - w / 2;
    const y = 168;
    this.panel(x, y, w, h, 0.9);
    ctx.textAlign = 'center';
    ctx.font = '900 44px Georgia, serif';
    ctx.fillStyle = s.phase === 'won' ? '#a8ecc0' : '#ffb09a';
    ctx.fillText(s.phase === 'won' ? '✉  MAIL DELIVERED' : '✉  SORTIE LOST', VIEW_W / 2, y + 66);
    ctx.font = 'italic 700 22px Georgia, serif';
    ctx.fillStyle = '#ffd977';
    ctx.fillText(s.endTitle, VIEW_W / 2, y + 102);
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.fillStyle = '#f6e7c8';
    s.endLines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, y + 146 + i * 32));
    ctx.font = '800 23px system-ui, sans-serif';
    ctx.fillStyle = Math.sin(now * 3) > -0.25 ? '#fff3cf' : '#ffd977';
    ctx.fillText('ENTER — fly again · 1–3 choose mission', VIEW_W / 2, y + h - 34);
  }

  drawPaused() {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(16,24,30,0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = 'center';
    ctx.font = '900 54px Georgia, serif';
    ctx.fillStyle = '#fff3cf';
    ctx.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2 - 8);
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.fillText('P to resume · R to restart the sortie', VIEW_W / 2, VIEW_H / 2 + 36);
  }
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineHeight;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, cy);
}
