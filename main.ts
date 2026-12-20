// Tidewing's hand-in (Node 22, standard library only). The game is game/: plain static files a
// desktop browser loads offline, with no build step and no library. This program copies the
// game and its screenshots beside each other in the output directory and writes
// dossier.json with vendor/makefun-game.ts, the summary the judge reads: the source text of
// the game, and the screenshots' own bytes.
//
// Play it with `node serve.ts` and open http://localhost:8080. Outside the grader's container,
// MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The caps the scorer itself runs under: text shapes the dossier, the rest refuse an entry the
// scorer would refuse (screenshots, files under game/, its bytes and path lengths).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(refusalReport(out, caps, err));
  process.exitCode = 1;
}

/** Every refusal buildDossier would make, one line each, where it stops at the first. */
function refusalReport(dir: string, caps: DossierCaps, err: Error): string {
  const found: string[] = [];
  const tree = join(dir, 'game');
  if (!existsSync(tree) || !lstatSync(tree).isDirectory()) {
    found.push('dossier: game/ is missing or not a directory');
  } else {
    const files: { path: string; bytes: number }[] = [];
    let entries = 0;
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      for (const entry of readdirSync(rel === '' ? tree : join(tree, rel), { withFileTypes: true })) {
        const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
        entries += 1;
        if (Buffer.byteLength(path) > (caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES)) found.push(`dossier cap: game/${path} is over its path limit`);
        const stats = lstatSync(join(tree, path));
        if (stats.isDirectory()) stack.push(path);
        else if (stats.isFile()) files.push({ path, bytes: stats.size });
        else found.push(`dossier: game/${path} is not a plain file`);
      }
    }
    if (entries > (caps.game_max_files ?? Infinity)) found.push(`dossier cap: game/ has ${entries} files and directories`);
    const total = files.reduce((sum, file) => sum + file.bytes, 0);
    if (total > (caps.game_max_bytes ?? Infinity)) found.push(`dossier cap: game/ is ${total} bytes`);
    const index = files.find((file) => file.path === 'index.html');
    if (index === undefined) found.push('dossier: game/index.html is missing');
    else if (index.bytes > INDEX_HTML_MAX_BYTES) found.push(`dossier cap: game/index.html is ${index.bytes} bytes`);
  }

  const shots = join(dir, 'screenshots');
  if (!existsSync(shots)) found.push('dossier: screenshots/ is missing');
  else {
    const names = readdirSync(shots).filter((name) => !name.startsWith('.')).sort();
    const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
    const maxBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
    if (names.length === 0) found.push('dossier: screenshots/ holds no image');
    if (names.length > maxShots) found.push(`dossier cap: screenshots/ has ${names.length} files (max ${maxShots})`);
    for (const name of names) {
      const path = join(shots, name);
      if (lstatSync(path).size > maxBytes) found.push(`dossier cap: screenshots/${name} is over ${maxBytes} bytes`);
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const jpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!head.equals(png) && !jpeg) found.push(`dossier: screenshots/${name} is neither PNG nor JPEG`);
    }
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length} reasons):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
