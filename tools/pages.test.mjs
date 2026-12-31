import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import vm from 'node:vm';
import { wsUrl } from '../mystery/js/net.js';

test('Pages assembly and static-only mode', () => {
  const build = origin => execFileSync(process.execPath, ['assemble-site.mjs'], {
    cwd: import.meta.dirname, env: { ...process.env, GAME_SERVER_URL: origin }, stdio: 'pipe',
  });
  const site = new URL('../_site/', import.meta.url);
  try {
    globalThis.location = new URL('https://example.github.io/GleeLume/clue-and-seek/');
    assert.equal(wsUrl(), '');
    assert.throws(() => build('http://example.org'));
    build('https://game.example.org');
    const config = fs.readFileSync(new URL('clue-and-seek/js/config.js', site), 'utf8');
    globalThis.window = { GLEELUME_CONFIG: JSON.parse(config.split(' = ')[1].split(';')[0]) };
    assert.equal(wsUrl(), 'wss://game.example.org/ws');
    assert.equal(config, fs.readFileSync(new URL('mystery/js/config.js', site), 'utf8'));
    const host = fs.readFileSync(new URL('clue-and-seek/index.html', site), 'utf8');
    const phone = fs.readFileSync(new URL('clue-and-seek/controller.html', site), 'utf8');
    assert.match(host, /Clue &amp; Seek/);
    assert.match(phone, /Clue &amp; Seek/);
    assert.match(fs.readFileSync(new URL('index.html', site), 'utf8'), /href="clue-and-seek\//);
    const risePage = fs.readFileSync(new URL('Rise_and_Roll/index.html', site), 'utf8');
    assert.match(risePage, /<base href="\.\.\/rise-roll\/">/);
    assert.match(fs.readFileSync(new URL('index.html', site), 'utf8'), /href="Rise_and_Roll"/);
    for (const [legacy, canonical] of [
      ['mystery/?test=one#rules', 'clue-and-seek/?test=one#rules'],
      ['mystery/index.html#rules', 'clue-and-seek/#rules'],
      ['mystery/controller.html?test=one#join=abc%2B123', 'clue-and-seek/controller.html?test=one#join=abc%2B123'],
    ]) {
      const url = new URL(legacy, 'https://example.github.io/GleeLume/');
      const file = url.pathname.endsWith('/') ? 'mystery/index.html' : url.pathname.split('/').slice(-2).join('/');
      const html = fs.readFileSync(new URL(file, site), 'utf8');
      const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
      let redirected;
      vm.runInNewContext(script, { URL, window: { location: { href: url.href, search: url.search, hash: url.hash, replace: dest => { redirected = dest; } } } });
      assert.equal(redirected, new URL(canonical, 'https://example.github.io/GleeLume/').href);
    }
    assert.match(fs.readFileSync(new URL('index.html', site), 'utf8'), /href="slide-and-solve\//);
    for (const rel of ['slide-and-solve/index.html', 'slide-and-solve/engine.mjs', 'slide-and-solve/game.mjs', 'slide-and-solve/style.css', ...['games','manor','board','garden','harbour'].map(x=>'slide-and-solve/images/'+x+'.webp')]) assert.ok(fs.existsSync(new URL(rel, site)), rel);
    const hub = fs.readFileSync(new URL('index.html', site), 'utf8');
    assert.match(hub, /href="market-basket\/"/);
    assert.match(hub, /href="walkabout\/"/);
    for (const rel of ['index.html', 'controller.html', 'host.js', 'controller.js', 'world.mjs', 'style.css']) assert.ok(fs.existsSync(new URL('walkabout/' + rel, site)), rel);
    assert.match(hub, /src="market-basket\/images\/basket\.webp"/);
    const market = fs.readFileSync(new URL('market-basket/index.html', site), 'utf8');
    assert.match(market, /<script src="game\.js" defer><\/script>/);
    assert.match(market, /href="style\.css"/);
    for (const rel of ['game.js', 'style.css', 'images/produce.webp', 'images/basket.webp']) {
      assert.ok(fs.existsSync(new URL('market-basket/' + rel, site)), rel);
    }
    for (const dir of ['server', 'tools', '.git']) assert.ok(!fs.existsSync(new URL(dir, site)));
  } finally {
    delete globalThis.location;
    delete globalThis.window;
    build('');
  }
});
