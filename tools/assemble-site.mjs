// Cross-platform assembly of the static site published to GitHub Pages.
// Copies only the front-end files the browser needs into ./_site. The
// authoritative server (server/) and development tools (tools/) are not
// published. Run by the Pages workflow and usable locally too:
//
//   node tools/assemble-site.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { destinations, validate } from '../walkabout/world.mjs';
import * as models from '../walkabout/attractions/index.mjs';
import { textureFiles } from '../walkabout/materials.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '_site');

const FILES = ['index.html', 'hub.css', 'hub.js', 'favicon.ico'];
const DIRS = ['assets', 'mystery', 'shared', 'rise-roll', 'slide-and-solve', 'market-basket', 'territory-workshop', 'walkabout'];
const PAGE_ALIASES = [
  ['Rise_and_Roll', 'rise-roll/index.html', '../rise-roll/'],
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

// Publish Rise & Roll under its branded directory instead of its source folder.
// Project Pages adds the directory's trailing slash and serves this index as
// HTML while keeping the visible URL free of an index.html suffix.
for (const [alias, source, baseHref] of PAGE_ALIASES) {
  const html = fs.readFileSync(path.join(ROOT, source), 'utf8');
  const aliasDir = path.join(OUT, alias);
  fs.mkdirSync(aliasDir, { recursive: true });
  fs.writeFileSync(path.join(aliasDir, 'index.html'), html.replace(/<head>/i, `<head>\n  <base href="${baseHref}">`));
}

// Optional public Pages setting. Never put secrets into client configuration.
if (process.env.GAME_SERVER_URL) {
  const url = new URL(process.env.GAME_SERVER_URL);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/')
    throw new Error('GAME_SERVER_URL must be a public HTTPS origin');
  fs.writeFileSync(path.join(OUT, 'mystery/js/config.js'),
    `window.GLEELUME_CONFIG = ${JSON.stringify({ gameServerUrl: url.origin })};\n`);
}

// Publish the branded URL without moving the shared source files. Copy after
// the optional backend-origin override so both asset trees stay consistent.
fs.cpSync(path.join(OUT, 'mystery'), path.join(OUT, 'clue-and-seek'), { recursive: true });

// Keep previously distributed links and scanned QR codes working on static Pages.
// The join token is a URL fragment, so it must be copied in the browser.
for (const [file, target] of [
  ['index.html', '../clue-and-seek/'],
  ['controller.html', '../clue-and-seek/controller.html'],
]) {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Clue &amp; Seek — new address</title>
<script>
  const target = new URL(${JSON.stringify(target)}, window.location.href);
  target.search = window.location.search;
  target.hash = window.location.hash;
  window.location.replace(target.href);
</script>
</head><body><main><h1>Clue &amp; Seek has moved</h1><p><a href="${target}">Continue to Clue &amp; Seek</a>.</p></main></body></html>
`;
  fs.writeFileSync(path.join(OUT, 'mystery', file), html);
}

// Fail the build loudly if the essential entry points are missing.
validate(destinations, models, id => fs.existsSync(path.join(OUT,'slide-and-solve/images',id+'.webp')));
const required = [
  ...textureFiles.map(file=>'walkabout/textures/'+file),
  'index.html',
  'hub.css',
  'hub.js',
  'favicon.ico',
  'mystery/index.html',
  'rise-roll/index.html',
  'slide-and-solve/index.html',
  'slide-and-solve/engine.mjs',
  'slide-and-solve/game.mjs',
  'slide-and-solve/style.css',
  'slide-and-solve/images/games.webp',
  'market-basket/index.html',
  'territory-workshop/index.html',
  'market-basket/style.css',
  'market-basket/game.js',
  'market-basket/images/produce.webp',
  'market-basket/images/basket.webp',
  'walkabout/index.html',
  'walkabout/courtyard.jpg',
  'walkabout/style.css',
  'walkabout/controller.html',
  'walkabout/host.js',
  'walkabout/controller.js',
  'walkabout/world.mjs',
  'walkabout/estate.css',
  'walkabout/vendor/three.mjs',
  'walkabout/vendor/cannon-es.mjs',
  'walkabout/attractions/index.mjs',
  'walkabout/render.mjs',
  'walkabout/grounds.mjs',
  'rise-roll/controller.html',
  'Rise_and_Roll/index.html',
  'mystery/controller.html',
  'mystery/js/controller.js',
  'mystery/js/play.js',
  'clue-and-seek/index.html',
  'clue-and-seek/controller.html',
  'clue-and-seek/js/config.js',
  'clue-and-seek/js/controller.js',
  'clue-and-seek/js/play.js',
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
