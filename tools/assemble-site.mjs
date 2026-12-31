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
const DIRS = ['assets', 'mystery', 'shared', 'rise-roll'];
const PAGE_ALIASES = [
  ['Clue_and_Seek', 'mystery/index.html', './mystery/'],
  ['Rise_and_Roll', 'rise-roll/index.html', './rise-roll/'],
];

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

// Project Pages serves folders with a trailing slash. These extensionless
// landing files keep the public game URLs exactly /Clue_and_Seek and
// /Rise_and_Roll while using each game's normal asset paths.
for (const [alias, source, baseHref] of PAGE_ALIASES) {
  const html = fs.readFileSync(path.join(ROOT, source), 'utf8');
  fs.writeFileSync(path.join(OUT, alias), html.replace(/<head>/i, `<head>\n  <base href="${baseHref}">`));
}

// Optional public Pages setting. Never put secrets into client configuration.
if (process.env.GAME_SERVER_URL) {
  const url = new URL(process.env.GAME_SERVER_URL);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/')
    throw new Error('GAME_SERVER_URL must be a public HTTPS origin');
  fs.writeFileSync(path.join(OUT, 'mystery/js/config.js'),
    `window.GLEELUME_CONFIG = ${JSON.stringify({ gameServerUrl: url.origin })};\n`);
}

// Fail the build loudly if the essential entry points are missing.
const required = [
  'index.html',
  'hub.css',
  'hub.js',
  'favicon.ico',
  'mystery/index.html',
  'rise-roll/index.html',
  'rise-roll/controller.html',
  'Clue_and_Seek',
  'Rise_and_Roll',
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
