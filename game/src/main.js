// Kawah Post — game loop, keyboard/mouse input, mission flow, and the
// built-in screenshot poses (?shot=start|play|win|loss) that freeze a
// composed scene rendered by the game's own code.

import { buildScatter } from './world.js';
import { MISSIONS, newSortie, startFlying, stepFlight } from './flight.js';
import { Renderer, VIEW_W, VIEW_H } from './render.js';
import { SoundBank } from './sound.js';

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const renderer = new Renderer(canvas, buildScatter());
const sound = new SoundBank();

let state = newSortie(0);
const keys = new Set();
const mouse = { x: VIEW_W / 2, y: VIEW_H / 2, down: false, active: false };

function reset(missionIndex, flyNow) {
  const view = state.view;
  state = newSortie(missionIndex);
  state.view = view;
  if (flyNow) startFlying(state);
}

function readInput() {
  let bank = 0;
  let pitch = 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) bank -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) bank += 1;
  if (keys.has('ArrowUp')) pitch += 1;
  if (keys.has('ArrowDown')) pitch -= 1;
  // Mouse steering: lean toward the pointer, gently, when keys are quiet.
  if (mouse.active && bank === 0) {
    bank = Math.max(-1, Math.min(1, (mouse.x - VIEW_W / 2) / 330));
  }
  if (mouse.active && pitch === 0) {
    pitch = Math.max(-1, Math.min(1, (VIEW_H / 2 - mouse.y) / 300));
  }
  let throttleDelta = 0;
  if (keys.has('KeyW')) throttleDelta += 1;
  if (keys.has('KeyS')) throttleDelta -= 1;
  if (mouse.down) throttleDelta += 0.8;
  return {
    bank,
    pitch,
    throttleDelta,
    flaps: keys.has('KeyF') || keys.has('ShiftLeft') || keys.has('ShiftRight'),
    brake: keys.has('Space') || keys.has('KeyB'),
  };
}

window.addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  sound.ensure();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Enter') {
    if (state.phase === 'title') startFlying(state);
    else if (state.phase === 'won' || state.phase === 'lost') reset(state.missionIndex, true);
  }
  if (['Digit1', 'Digit2', 'Digit3'].includes(e.code) && state.phase !== 'flying') {
    reset(Number(e.code.slice(-1)) - 1, false);
  }
  if (e.code === 'KeyC') state.view = state.view === 'chase' ? 'cockpit' : 'chase';
  if (e.code === 'KeyP' && state.phase === 'flying') state.paused = !state.paused;
  if (e.code === 'KeyM') {
    const muted = sound.toggleMute();
    state.message = muted ? 'Sound off' : 'Sound on';
    state.messageT = 1.6;
  }
  if (e.code === 'KeyR') reset(state.missionIndex, state.phase === 'flying');
});

window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = ((e.clientX - rect.left) / rect.width) * VIEW_W;
  mouse.y = ((e.clientY - rect.top) / rect.height) * VIEW_H;
  mouse.active = true;
});
canvas.addEventListener('pointerdown', () => {
  sound.ensure();
  mouse.down = true;
  if (state.phase === 'title') startFlying(state);
  else if (state.phase === 'won' || state.phase === 'lost') reset(state.missionIndex, true);
});
window.addEventListener('pointerup', () => { mouse.down = false; });

// --- screenshot poses ------------------------------------------------------
// Each pose arranges a real sortie state; the renderer does the rest, so the
// screenshots are honest renders of the game's own code.
function applyShotPose(shot) {
  if (shot === 'start') {
    state = newSortie(0);
    Object.assign(state, {
      phase: 'title', x: 150, y: 210, z: -760, heading: 0.12, bank: 0.18,
      pitch: 0.05, speed: 52, throttle: 0.8, time: 26,
    });
  } else if (shot === 'play') {
    state = newSortie(0);
    Object.assign(state, {
      phase: 'flying', x: -315, y: 252, z: 695, heading: -0.62, bank: -0.42,
      pitch: 0.1, speed: 58, vy: 6, throttle: 0.82, time: 74,
      ringIndex: 1, ringsHit: 1, score: 342, combo: 1, bestCombo: 1,
      fuel: 81, hull: 100, message: 'Dock Gate threaded. +342', messageT: 3,
    });
  } else if (shot === 'win') {
    state = newSortie(0);
    Object.assign(state, {
      phase: 'won', x: 150, y: 6, z: -205, heading: 0, bank: 0.02, pitch: 0,
      speed: 18, time: 196, ringIndex: 9, ringsHit: 9, score: 4280,
      combo: 9, bestCombo: 9, fuel: 38, hull: 94, splash: 1.2,
      endTitle: 'Mail delivered — home on the lake',
      endLines: [
        'Score 4280 · 9/9 hoops · best combo ×9',
        'Fuel to spare +152 · Hull intact +282',
        'Silk splashdown +400 · Dawn bonus (under 3:30) +250',
        'Time 3:16 · fuel 38% · hull 94%',
      ],
    });
  } else if (shot === 'loss') {
    state = newSortie(2);
    Object.assign(state, {
      phase: 'lost', x: -640, y: 120, z: -420, heading: 2.5, bank: 0.7,
      pitch: -0.2, speed: 30, time: 141, ringIndex: 4, ringsHit: 4,
      score: 1510, combo: 0, bestCombo: 4, fuel: 22, hull: 31,
      endTitle: 'Sortie lost',
      endLines: [
        'Score 1510 · 4/9 hoops · best combo ×4',
        'The terraces are no runway. LARAS cartwheels into the pines.',
        'Time 2:21 · fuel 22% · hull 31%',
      ],
    });
  }
  return ['start', 'play', 'win', 'loss'].includes(shot);
}

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const frozen = shot ? applyShotPose(shot) : false;

let last = performance.now();
function frame(nowMs) {
  const now = nowMs / 1000;
  const dt = Math.min(0.05, (nowMs - last) / 1000);
  last = nowMs;
  if (!frozen) {
    // Title screen idles in a slow orbit over the lake.
    if (state.phase === 'title') {
      state.heading = Math.sin(now * 0.07) * 0.35;
      state.bank = Math.sin(now * 0.07 + 0.6) * 0.16;
      state.x = 150 + Math.sin(now * 0.05) * 260;
      state.z = -620 + Math.cos(now * 0.04) * 180;
      state.y = 215 + Math.sin(now * 0.3) * 12;
    }
    const events = stepFlight(state, readInput(), dt);
    for (const ev of events) {
      if (ev === 'ring') sound.ring(state.combo);
      else if (ev === 'stall') sound.stall();
      else if (ev === 'scrape') sound.scrape();
      else if (ev === 'splash') sound.splash(state.phase === 'won');
    }
    sound.update(state);
  }
  renderer.draw(state, frozen ? 12.5 : now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Exposed for play-testing in the console; harmless in the shipped game.
window.kawahPost = { get state() { return state; }, missions: MISSIONS, reset };
