// Cross-platform assembly of the static site published to GitHub Pages.
// Copies only the front-end files the browser needs into ./_site. The
// authoritative server (server/) and development tools (tools/) are not
// published. Run by the Pages workflow and usable locally too:
//
//   node tools/assemble-site.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '_site');

const FILES = ['index.html', 'hub.css', 'hub.js', 'favicon.ico'];
const DIRS = ['assets', 'mystery', 'shared'];

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

for (const f of FILES) {
  fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
}
for (const d of DIRS) {
  fs.cpSync(path.join(ROOT, d), path.join(OUT, d), {
    recursive: true,
    filter: (src) => !/(^|[\\/])node_modules([\\/]|$)/.test(src) && !/\.DS_Store$/.test(src),
  });
}

// Fail the build loudly if the essential entry points are missing.
const required = [
  'index.html',
  'hub.css',
  'hub.js',
  'favicon.ico',
  'mystery/index.html',
  'mystery/controller.html',
  'mystery/js/controller.js',
  'mystery/js/play.js',
  'shared/engine.mjs',
  'assets/fonts.css',
];
for (const rel of required) {
  if (!fs.existsSync(path.join(OUT, rel))) {
    console.error(`assemble-site: missing required file ${rel}`);
    process.exit(1);
  }
}

let count = 0;
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else count += 1;
  }
}
walk(OUT);
console.log(`assemble-site: _site ready with ${count} files`);
