import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { wsUrl } from '../mystery/js/net.js';

test('Pages assembly and static-only mode', () => {
  const build = origin => execFileSync(process.execPath, ['assemble-site.mjs'], {
    cwd: import.meta.dirname, env: { ...process.env, GAME_SERVER_URL: origin }, stdio: 'pipe',
  });
  const site = new URL('../_site/', import.meta.url);
  try {
    globalThis.location = new URL('https://example.github.io/GleeLume/mystery/');
    assert.equal(wsUrl(), '');
    assert.throws(() => build('http://example.org'));
    build('https://game.example.org');
    const config = fs.readFileSync(new URL('mystery/js/config.js', site), 'utf8');
    globalThis.window = { GLEELUME_CONFIG: JSON.parse(config.split(' = ')[1].split(';')[0]) };
    assert.equal(wsUrl(), 'wss://game.example.org/ws');
    for (const [alias, base] of [['Clue_and_Seek', './mystery/'], ['Rise_and_Roll', './rise-roll/']]) {
      const html = fs.readFileSync(new URL(alias, site), 'utf8');
      assert.match(html, new RegExp(`<base href="\\${base}">`));
      assert.match(html, /<title>/);
    }
    for (const dir of ['server', 'tools', '.git']) assert.ok(!fs.existsSync(new URL(dir, site)));
  } finally {
    delete globalThis.location;
    delete globalThis.window;
    build('');
  }
});
