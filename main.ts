// main.ts — hands Lantern Skies in: copies game/ and screenshots/ from this
// repository to the output directory and writes dossier.json with the kit's
// buildDossier. MAKEFUN_OUTPUT_DIR stands in for /output outside the grader.
// The output directory itself is never deleted; only its contents are cleared
// so repeated runs write byte-identical results.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

mkdirSync(outputDir, { recursive: true });
for (const entry of readdirSync(outputDir)) {
  rmSync(join(outputDir, entry), { recursive: true, force: true });
}

for (const part of ['game', 'screenshots']) {
  const source = join(repoRoot, part);
  if (!existsSync(source)) throw new Error(`missing ${part}/ in repository`);
  cpSync(source, join(outputDir, part), { recursive: true });
}

const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outputDir, 'dossier.json'), dossier);
console.log(`Lantern Skies handed in: game/ + screenshots/ + dossier.json (${dossier.length} bytes) -> ${outputDir}`);
