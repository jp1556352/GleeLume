// Produce browser-ready local ES modules. No CDN, globals or run-time package resolution.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const vendor = resolve(import.meta.dirname, '../walkabout/vendor');
mkdirSync(vendor, { recursive: true });
for (const [name, file] of [['three', 'build/three.module.js'], ['cannon-es', 'dist/cannon-es.js']]) {
  const root = resolve(import.meta.dirname, 'node_modules', name);
  await build({
    entryPoints: [resolve(root, file)], outfile: resolve(vendor, name + '.mjs'),
    format: 'esm', platform: 'browser', bundle: true, minify: true, target: 'es2020',
    banner: { js: '/* ' + name + ' · MIT · see ' + name + '-LICENSE.txt */' }
  });
  // A few GLSL lines in Three.js include trailing tabs/spaces inside template strings.
  const output=resolve(vendor, name + '.mjs');
  writeFileSync(output, readFileSync(output, 'utf8').replace(/[ \t]+$/gm, ''));
  copyFileSync(resolve(root, 'LICENSE'), resolve(vendor, name + '-LICENSE.txt'));
}
