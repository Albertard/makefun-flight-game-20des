// Kawah Post — hand-in program for the make.fun "best flight game" bounty
// (best-flight-game-20261220-1200). Node 22, standard library only.
//
// The game itself is the static site under game/ (open game/index.html in a
// desktop browser; no network, no build step, no libraries). This program
// copies game/ and screenshots/ beside it to /output and writes
// /output/dossier.json with the kit's vendored buildDossier, so the judge
// reads the screenshots and an outline of the source.
//
// Locally:  node serve.ts            -> play at http://localhost:8080
//           MAKEFUN_OUTPUT_DIR=out node main.ts   -> write out/dossier.json

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps for this bounty: dossier text, at most 4 screenshots of
// 256 KiB each, and the game/ tree limits.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log(`Kawah Post handed in: game/, screenshots/ and dossier.json in ${out}`);
} catch (err) {
  console.error(`main.ts: no dossier.json written: ${(err as Error).message}`);
  process.exitCode = 1;
}
