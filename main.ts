// LANTERNFALL — a lantern-lit living maze (Node 22, standard library only).
// The game is this directory's game/ folder: plain static files a desktop
// browser loads offline (game/index.html and its ES modules, no library and
// no network request). This program hands it in: it copies game/ and
// screenshots/ from beside this file to /output and writes
// /output/dossier.json, the summary the judge reads, with the vendored
// make.fun library.
//
// Carry a dying lantern through three depths of a maze whose walls move:
// find three brass keys, mind your oil (a bigger flame sees farther but the
// wardens see you sooner), douse the light to hide, and reach the green door
// before the wardens who pathfind to your last seen position catch you.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Preflight validation, so a broken hand-in fails here with a readable list
// instead of at the grader: the entry page exists, 3–4 screenshots within
// the size cap, and no game file references anything over the network.
function preflight(): string[] {
  const problems: string[] = [];
  const index = join(here, 'game', 'index.html');
  if (!existsSync(index)) problems.push('game/index.html is missing');
  else if (statSync(index).size > 1024 * 1024) problems.push('game/index.html is over 1 MiB');

  const shotsDir = join(here, 'screenshots');
  const shots = existsSync(shotsDir)
    ? readdirSync(shotsDir).filter((name) => /\.(png|jpe?g)$/i.test(name))
    : [];
  if (shots.length < 3 || shots.length > 4) {
    problems.push(`screenshots/ holds ${shots.length} images, needs 3 or 4`);
  }
  for (const name of shots) {
    const bytes = statSync(join(shotsDir, name)).size;
    if (bytes > 262144) problems.push(`screenshots/${name} is ${bytes} bytes, over the 256 KiB cap`);
  }

  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => entry.isDirectory()
      ? walk(join(dir, entry.name))
      : [join(dir, entry.name)]);
  for (const file of walk(join(here, 'game'))) {
    if (!/\.(html|js|mjs|css)$/.test(file)) continue;
    const text = readFileSync(file, 'utf8');
    if (/(?:src|href)\s*=\s*["']https?:\/\//i.test(text) ||
        /from\s+["']https?:\/\//.test(text) ||
        /import\s*\(\s*["']https?:\/\//.test(text)) {
      problems.push(`${file.slice(here.length)} references a network URL`);
    }
  }
  // shots.json must name exactly the screenshots on disk, each with a
  // ?shot= pose the game understands, so the judge's gallery is real.
  const shotsJson = join(here, 'shots.json');
  if (!existsSync(shotsJson)) problems.push('shots.json is missing');
  else {
    try {
      const entries = JSON.parse(readFileSync(shotsJson, 'utf8'));
      if (!Array.isArray(entries) || entries.length !== shots.length) {
        problems.push(`shots.json lists ${entries?.length} poses for ${shots.length} screenshots`);
      } else {
        for (const entry of entries) {
          if (!shots.includes(entry.name)) problems.push(`shots.json names missing file ${entry.name}`);
          if (!/^\?shot=(start|play|dark|win)&seed=\d+$/.test(entry.query ?? '')) {
            problems.push(`shots.json pose for ${entry.name} is not a known ?shot= query`);
          }
        }
      }
    } catch {
      problems.push('shots.json is not valid JSON');
    }
  }

  // Every ES module the entry page (transitively) imports must exist,
  // and the whole game/ tree must fit the dossier caps before copying.
  const gameDir = join(here, 'game');
  const seen = new Set<string>();
  const queue = [join(gameDir, 'src', 'main.js')];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (!existsSync(file)) { problems.push(`missing module ${file.slice(here.length)}`); continue; }
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
      queue.push(join(file, '..', match[1]));
    }
  }
  let gameBytes = 0;
  const gameFiles = walk(gameDir);
  for (const file of gameFiles) gameBytes += statSync(file).size;
  if (gameFiles.length > 993) problems.push(`game/ holds ${gameFiles.length} files, over the 993 cap`);
  if (gameBytes > 50331648) problems.push(`game/ is ${gameBytes} bytes, over the 48 MiB cap`);

  return problems;
}

const problems = preflight();
if (problems.length) {
  console.error(`main.ts: preflight failed:\n  - ${problems.join('\n  - ')}`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`main.ts: LANTERNFALL dossier written (${dossier.length} bytes)`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
