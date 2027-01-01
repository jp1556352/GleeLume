// Integration tests for the real HTTP + WebSocket server.
// These boot the actual server on an ephemeral port and talk to it over ws://.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { createApp } from '../src/server.mjs';
import { SupabaseStore } from '../src/store.mjs';

// ---------------------------------------------------------------------------
// Test client
// ---------------------------------------------------------------------------
class Client {
  constructor(ws) {
    this.ws = ws;
    this.queue = [];
    this.waiters = [];
    this.closed = null;
    ws.on('message', (data) => {
      let msg;
      try { msg = JSON.parse(data.toString('utf8')); } catch { msg = { raw: data.toString('utf8') }; }
      this._dispatch(msg);
    });
    ws.on('close', (code, reason) => {
      this.closed = { code, reason: reason.toString() };
      for (const w of this.waiters.splice(0)) {
        if (w.predicate({ type: '__closed', code, reason: this.closed.reason })) {
          clearTimeout(w.timer);
          w.resolve({ type: '__closed', code, reason: this.closed.reason });
        } else {
          this.waiters.push(w);
        }
      }
    });
    ws.on('error', () => {});
  }

  static async open(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('error', reject);
    });
    return new Client(ws);
  }

  _dispatch(msg) {
    const idx = this.waiters.findIndex((w) => w.predicate(msg));
    if (idx >= 0) {
      const [w] = this.waiters.splice(idx, 1);
      clearTimeout(w.timer);
      w.resolve(msg);
    } else {
      this.queue.push(msg);
    }
  }

  send(obj) {
    this.ws.send(JSON.stringify(obj));
  }

  /** Next message matching predicate (including already-buffered ones). */
  next(predicate = () => true, timeout = 6000) {
    const idx = this.queue.findIndex(predicate);
    if (idx >= 0) {
      const [msg] = this.queue.splice(idx, 1);
      return Promise.resolve(msg);
    }
    if (this.closed) {
      // Allow matching the synthetic close notification, otherwise fail fast.
      const closedMsg = { type: '__closed', code: this.closed.code, reason: this.closed.reason };
      if (predicate(closedMsg)) return Promise.resolve(closedMsg);
    }
    return new Promise((resolve, reject) => {
      const waiter = {
        predicate,
        resolve,
        timer: setTimeout(() => {
          const i = this.waiters.indexOf(waiter);
          if (i >= 0) this.waiters.splice(i, 1);
          reject(new Error(`Timed out waiting for message; queued: ${JSON.stringify(this.queue.slice(-5))}`));
        }, timeout),
      };
      this.waiters.push(waiter);
    });
  }

  /** Drop buffered messages matching predicate. */
  drain(predicate = () => true) {
    this.queue = this.queue.filter((m) => !predicate(m));
  }

  /** Send a request and await the response with the same reqId. */
  async request(obj, timeout = 6000) {
    const reqId = obj.reqId ?? `r${Math.random().toString(36).slice(2, 10)}`;
    this.send({ ...obj, reqId });
    return this.next((m) => m.reqId === reqId, timeout);
  }

  close() {
    try { this.ws.close(); } catch { /* ignore */ }
  }
}

let tmpCounter = 0;
function makeDataDir() {
  tmpCounter += 1;
  return fs.mkdtempSync(path.join(os.tmpdir(), `glee-test-${process.pid}-${tmpCounter}-`));
}

async function startApp(opts = {}) {
  const dataDir = opts.dataDir || makeDataDir();
  const app = createApp({
    dataDir,
    store: opts.store,
    publicBaseUrl: opts.publicBaseUrl ?? 'https://hall.example',
    aiStepMs: opts.aiStepMs ?? 2,
  });
  const addr = await app.listen(0, '127.0.0.1');
  const base = `http://127.0.0.1:${addr.port}`;
  const wsUrl = `ws://127.0.0.1:${addr.port}/ws`;
  return { app, dataDir, base, wsUrl, port: addr.port };
}

async function waitFor(fn, { timeout = 8000, interval = 15, label = 'condition' } = {}) {
  const start = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - start > timeout) throw new Error(`Timed out waiting for ${label}`);
    await new Promise((r) => setTimeout(r, interval));
  }
}

/** Recursively collect every object key in a JSON structure. */
function allKeys(value, out = new Set()) {
  if (Array.isArray(value)) for (const v of value) allKeys(v, out);
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) { out.add(k); allKeys(v, out); }
  }
  return out;
}

function assertNoSecretKeys(view, label) {
  const keys = allKeys(view);
  for (const forbidden of ['solution', 'hostToken', 'teamTokens', 'hostSockets', 'actionCache']) {
    assert.ok(!keys.has(forbidden), `${label} must not contain key "${forbidden}"`);
  }
  const json = JSON.stringify(view);
  assert.ok(!/missing-room|room-culprit|missing-wing|culprit-wing/.test(json), `${label} must not contain raw clue info`);
}

// ---------------------------------------------------------------------------
// HTTP layer
// ---------------------------------------------------------------------------
test('HTTP: health, static allow-list, traversal protection, headers and methods', async () => {
  const s = await startApp();
  try {
    const health = await fetch(`${s.base}/health`);
    assert.equal(health.status, 200);
    const healthBody = await health.json();
    assert.equal(healthBody.ok, true);
    assert.equal(healthBody.games, 0);
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(health.headers.get('x-frame-options'), 'DENY');
    assert.equal(health.headers.get('referrer-policy'), 'no-referrer');

    // Allowed static assets (present in the repo).
    for (const [url, type] of [
      ['/shared/content.mjs', 'text/javascript'],
      ['/assets/fonts.css', 'text/css'],
      ['/mystery/vendor/qrcode.mjs', 'text/javascript'],
      ['/clue-and-seek/vendor/qrcode.mjs', 'text/javascript'],
      ['/Rise_and_Roll', 'text/html'],
      ['/Rise_and_Roll/', 'text/html'],
      ['/slide-and-solve/', 'text/html'],
      ['/slide-and-solve/images/games.webp', 'image/webp'],
      ['/walkabout/', 'text/html'],
      ['/walkabout/vendor/three.mjs', 'text/javascript'],
      ['/walkabout/textures/brick_wall_001-Diffuse.jpg', 'image/jpeg'],
      ['/market-basket/', 'text/html'],
      ['/market-basket/style.css', 'text/css'],
      ['/market-basket/game.js', 'text/javascript'],
      ['/market-basket/images/produce.webp', 'image/webp'],
      ['/market-basket/images/basket.webp', 'image/webp'],
    ]) {
      const r = await fetch(`${s.base}${url}`);
      assert.equal(r.status, 200, url);
      assert.ok(r.headers.get('content-type').startsWith(type), `${url} type ${r.headers.get('content-type')}`);
      const body = await r.text();
      assert.ok(body.length > 100);
      if (url === '/Rise_and_Roll') assert.match(body, /<base href="\.\/rise-roll\/">/);
      if (url === '/Rise_and_Roll/') assert.match(body, /<base href="\.\.\/rise-roll\/">/);
    }
    const page = await fetch(`${s.base}/shared/content.mjs`);
    assert.equal(page.headers.get('x-content-type-options'), 'nosniff');

    for (const [oldPath, newPath] of [
      ['/mystery', '/clue-and-seek/'],
      ['/mystery/', '/clue-and-seek/'],
      ['/mystery/index.html?mode=rules', '/clue-and-seek/?mode=rules'],
      ['/mystery/controller.html?test=1', '/clue-and-seek/controller.html?test=1'],
      ['/clue-and-seek', '/clue-and-seek/'],
      ['/slide-and-solve?test=1', '/slide-and-solve/?test=1'],
      ['/walkabout?test=1', '/walkabout/?test=1'],
      ['/market-basket?test=1', '/market-basket/?test=1'],
    ]) {
      const r = await fetch(s.base + oldPath, { redirect: 'manual' });
      assert.equal(r.status, 302, oldPath);
      assert.equal(r.headers.get('location'), newPath);
      assert.equal(r.headers.get('cache-control'), 'no-store');
    }
    for (const url of ['/clue-and-seek/', '/clue-and-seek/controller.html']) {
      const r = await fetch(s.base + url);
      assert.equal(r.status, 200);
      assert.match(r.headers.get('content-type'), /^text\/html/);
      assert.match(await r.text(), /Clue &amp; Seek/);
    }

    // Private paths are never served.
    const blocked = [
      '/server/package.json',
      '/server/src/server.mjs',
      '/server/data/games/x.json',
      '/.git/config',
      '/.gitignore',
      '/tools/package.json',
      '/README.md',
      '/shared/../server/src/server.mjs',
      '/shared/%2e%2e/server/src/server.mjs',
      '/%2e%2e/%2e%2e/Windows/win.ini',
      '/shared/nope.mjs',
      '/mystery/does-not-exist.html',
      '/clue-and-seek/does-not-exist.html',
      '/clue-and-seek/%2e%2e%2fserver/src/server.mjs',
    ];
    for (const url of blocked) {
      const r = await fetch(`${s.base}${url}`);
      assert.equal(r.status, 404, `${url} must be 404, got ${r.status}`);
    }

    // Methods other than GET/HEAD are rejected.
    const post = await fetch(`${s.base}/health`, { method: 'POST' });
    assert.equal(post.status, 405);
    assert.equal(post.headers.get('allow'), 'GET, HEAD');
    const head = await fetch(`${s.base}/shared/content.mjs`, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal((await head.text()).length, 0);

    // HTML pages get the CSP header (once the hub exists).
    const hub = await fetch(`${s.base}/`);
    if (hub.status === 200 && (hub.headers.get('content-type') || '').startsWith('text/html')) {
      const csp = hub.headers.get('content-security-policy') || '';
      assert.ok(csp.includes("default-src 'self'"));
      assert.ok(csp.includes("script-src 'self'"));
      assert.ok(csp.includes("frame-ancestors 'none'"));
    } else {
      assert.equal(hub.status, 404, 'hub not built yet -> clean 404 (no crash)');
    }
  } finally {
    await s.app.close();
  }
});

// ---------------------------------------------------------------------------
// Lobby, auth and privacy
// ---------------------------------------------------------------------------
test('WS: host creates lobby, humans get unguessable tokens, AI seats fill, views stay private', async () => {
  const s = await startApp();
  const host = await Client.open(s.wsUrl);
  try {
    const created = await host.request({
      type: 'host:create',
      config: { teamCount: 6, humanCount: 2, diceCount: 2, disappearanceMode: 'single', redistribution: true },
    });
    assert.equal(created.type, 'host:created');
    const { gameId, hostToken, view } = created;
    assert.match(gameId, /^[A-Za-z0-9_-]{12}$/);
    assert.ok(typeof hostToken === 'string' && hostToken.length >= 32);
    assert.equal(view.status, 'lobby');
    assert.equal(view.teams.length, 6);
    assert.equal(view.teams.filter((t) => !t.isAI).length, 2);
    assert.equal(view.teams.filter((t) => t.isAI).length, 4);
    assert.deepEqual(Object.keys(view.joinUrls).sort(), ['t0', 't1']);
    for (const team of view.teams.slice(0, 2)) {
      const url = view.joinUrls[team.id];
      assert.ok(url.startsWith('https://hall.example/clue-and-seek/controller.html#join='));
      const token = new URL(url).hash.slice(6);
      assert.ok(token.length >= 32, 'team token has high entropy');
      assert.notEqual(token, hostToken);
    }
    assert.equal(view.joinUrls.t0, view.joinUrls.t0);
    const token0 = new URL(view.joinUrls.t0).hash.slice(6);
    const token1 = new URL(view.joinUrls.t1).hash.slice(6);
    assert.notEqual(token0, token1);
    assertNoSecretKeys(view, 'host lobby view');
    assert.equal(view.rev, 0);

    // A second host can attach with the same host token and both receive updates.
    const host2 = await Client.open(s.wsUrl);
    const resumed = await host2.request({ type: 'host:resume', gameId, hostToken });
    assert.equal(resumed.type, 'host:resumed');
    assert.equal(resumed.view.status, 'lobby');

    // Team 0 joins with its token and receives its private welcome view.
    const team0 = await Client.open(s.wsUrl);
    const welcome = await team0.request({ type: 'team:hello', token: token0 });
    assert.equal(welcome.type, 'team:welcome');
    assert.equal(welcome.gameId, gameId);
    const tv = welcome.view;
    assert.equal(tv.you.teamId, 't0');
    assert.equal(tv.you.lives, 2);
    assert.equal(tv.you.cards.length, 0, 'no cards are dealt in the lobby');
    assert.equal(tv.joinUrls, undefined, 'controllers never receive join URLs / other tokens');
    assertNoSecretKeys(tv, 'team view in lobby');
    assert.ok(!JSON.stringify(tv).includes(token0), 'team view does not echo its own token');
    assert.ok(!JSON.stringify(tv).includes(token1));
    assert.ok(!JSON.stringify(tv).includes(hostToken));

    // Presence updates reach the host: team 0 is connected, team 1 is not.
    const presenceUpdate = await waitFor(() => {
      const msgs = host.queue.filter((m) => m.type === 'host:update');
      const latest = msgs[msgs.length - 1];
      if (latest && latest.view.teams[0].connected === true && latest.view.teams[1].connected === false) return latest;
      return null;
    }, { label: 'presence update' });
    assert.equal(presenceUpdate.view.teams[0].connected, true);
    assert.equal(presenceUpdate.view.teams[1].connected, false);
    assert.equal(presenceUpdate.view.teams[2].connected, null, 'AI seats are never "connected"');

    // A controller cannot use host commands.
    const notHost = await team0.request({ type: 'host:start' });
    assert.equal(notHost.type, 'error');
    assert.equal(notHost.code, 'NOT_HOST');
    const notHost2 = await team0.request({ type: 'host:updateLobby', patch: { config: { teamCount: 12 } } });
    assert.equal(notHost2.code, 'NOT_HOST');

    // Unknown / invalid host tokens are rejected.
    const badResume = await host2.request({ type: 'host:resume', gameId, hostToken: 'x'.repeat(40) });
    assert.equal(badResume.code, 'INVALID_HOST_TOKEN');
    const badResume2 = await host2.request({ type: 'host:resume', gameId: 'doesnotexist', hostToken });
    assert.equal(badResume2.code, 'INVALID_HOST_TOKEN');
    const badTeam = await Client.open(s.wsUrl);
    const badHello = await badTeam.request({ type: 'team:hello', token: 'nope' });
    assert.equal(badHello.code, 'INVALID_TOKEN');
    const closed = await badTeam.next((m) => m.type === '__closed');
    assert.equal(closed.code, 4001);

    host2.close();
    team0.close();
    await waitFor(() => {
      const msgs = host.queue.filter((m) => m.type === 'host:update');
      const latest = msgs[msgs.length - 1];
      return latest && latest.view.teams[0].connected === false;
    }, { label: 'presence disconnect update' });
  } finally {
    host.close();
    await s.app.close();
  }
});

test('WS: protocol-level errors (bad JSON, binary, unknown type, missing auth, oversized payload, rate limit)', async () => {
  const s = await startApp();
  const c = await Client.open(s.wsUrl);
  try {
    c.ws.send('not json');
    const badJson = await c.next((m) => m.type === 'error');
    assert.equal(badJson.code, 'BAD_JSON');
    c.ws.send(Buffer.from([1, 2, 3]), { binary: true });
    const binary = await c.next((m) => m.type === 'error' && m.code === 'BAD_MESSAGE');
    assert.ok(binary);
    const unknown = await c.request({ type: 'teleport' });
    assert.equal(unknown.code, 'UNKNOWN_TYPE');
    const noAuth = await c.request({ type: 'team:action', action: { kind: 'roll' } });
    assert.equal(noAuth.code, 'NOT_AUTHENTICATED');
    c.send({ hello: 'no type' });
    const noType = await c.next((m) => m.type === 'error' && m.code === 'BAD_MESSAGE');
    assert.ok(noType);
    const pong = await c.request({ type: 'ping' });
    assert.equal(pong.type, 'pong');
    const invalidConfig = await c.request({ type: 'host:create', config: { teamCount: 2, humanCount: 1 } });
    assert.equal(invalidConfig.code, 'INVALID_CONFIG');

    // Oversized payload (limit 16 KB) closes the connection.
    const big = await Client.open(s.wsUrl);
    big.send({ type: 'ping', pad: 'x'.repeat(20 * 1024) });
    const bigClosed = await big.next((m) => m.type === '__closed');
    assert.equal(bigClosed.code, 1009, 'oversized frame should close with 1009');

    // Rate limit: >100 messages in 5 seconds triggers RATE_LIMITED.
    let limited = null;
    for (let i = 0; i < 130 && !limited; i += 1) {
      c.send({ type: 'ping', reqId: `p${i}` });
    }
    limited = await c.next((m) => m.type === 'error' && m.code === 'RATE_LIMITED', 3000).catch(() => null);
    assert.ok(limited, 'expected a RATE_LIMITED error');
  } finally {
    c.close();
    await s.app.close();
  }
});

test('WS: changing the lobby validates input, renames safely and revokes/creates seat tokens', async () => {
  const s = await startApp();
  const host = await Client.open(s.wsUrl);
  try {
    const created = await host.request({
      type: 'host:create',
      config: { teamCount: 6, humanCount: 6, diceCount: 1, disappearanceMode: 'single', redistribution: true },
    });
    const { gameId, hostToken, view } = created;
    const tokens = {};
    for (const t of view.teams) tokens[t.id] = new URL(view.joinUrls[t.id]).hash.slice(6);

    // Seat t5 joins before losing its human seat.
    const team5 = await Client.open(s.wsUrl);
    const w5 = await team5.request({ type: 'team:hello', token: tokens.t5 });
    assert.equal(w5.type, 'team:welcome');

    // Update: fewer human seats, new names (including sanitisation) and different session settings.
    const upd = await host.request({
      type: 'host:updateLobby',
      patch: {
        config: { humanCount: 2, diceCount: 2, disappearanceMode: 'perSix', redistribution: false },
        teamNames: ['  <b>Rose</b> & Co  ', 'AI:   The   Owls', 'ignored-for-ai'],
      },
    });
    assert.equal(upd.type, 'ack');
    assert.equal(upd.ok, true);
    const uv = upd.view;
    assert.equal(uv.config.humanCount, 2);
    assert.equal(uv.config.diceCount, 2);
    assert.equal(uv.config.disappearanceMode, 'perSix');
    assert.equal(uv.config.redistribution, false);
    assert.equal(uv.teams[0].name, 'bRose/b & Co');
    assert.equal(uv.teams[1].name, 'AI: The Owls');
    assert.equal(uv.teams[2].isAI, true);
    assert.deepEqual(Object.keys(uv.joinUrls).sort(), ['t0', 't1']);
    assert.equal(new URL(uv.joinUrls.t0).hash.slice(6), tokens.t0, 'existing human seats keep their token');
    assert.equal(new URL(uv.joinUrls.t1).hash.slice(6), tokens.t1);

    // Team 5 is notified and disconnected; its old token is dead.
    const seatChanged = await team5.next((m) => m.type === 'error' && m.code === 'SEAT_CHANGED');
    assert.ok(seatChanged);
    const closed5 = await team5.next((m) => m.type === '__closed');
    assert.equal(closed5.code, 4003);
    const oldToken = await Client.open(s.wsUrl);
    const rejected = await oldToken.request({ type: 'team:hello', token: tokens.t5 });
    assert.equal(rejected.code, 'INVALID_TOKEN');

    // Invalid lobby updates fail without corrupting the lobby.
    const bad = await host.request({ type: 'host:updateLobby', patch: { config: { humanCount: 9 } } });
    assert.equal(bad.code, 'INVALID_CONFIG');
    const bad2 = await host.request({ type: 'host:updateLobby', patch: { config: { teamCount: 30 } } });
    assert.equal(bad2.code, 'INVALID_CONFIG');
    const after = await host.request({ type: 'host:updateLobby', patch: { config: { teamCount: 8, humanCount: 3 } } });
    assert.equal(after.type, 'ack');
    assert.equal(after.view.teams.length, 8);
    assert.equal(after.view.teams[7].isAI, true);
    assert.deepEqual(Object.keys(after.view.joinUrls).sort(), ['t0', 't1', 't2']);
    // Token rotation: changing teamCount keeps t0/t1; new seat t2 gets a fresh token.
    assert.equal(new URL(after.view.joinUrls.t0).hash.slice(6), tokens.t0);
    assert.notEqual(new URL(after.view.joinUrls.t2).hash.slice(6), tokens.t5);
    // t0 can still join and sees updated settings.
    const team0 = await Client.open(s.wsUrl);
    const w0 = await team0.request({ type: 'team:hello', token: tokens.t0 });
    assert.equal(w0.view.you.name, 'bRose/b & Co');
    assert.equal(w0.view.config.diceCount, 2);
    team0.close();
    oldToken.close();
    assert.equal(gameId.length, 12);
    assert.ok(hostToken.length > 20);
  } finally {
    host.close();
    await s.app.close();
  }
});

// ---------------------------------------------------------------------------
// Full game over WebSockets
// ---------------------------------------------------------------------------
test('WS: complete game with a human team + AI teams â€” turns, AI autonomy, privacy, dedupe, finish', async () => {
  const s = await startApp({ aiStepMs: 1 });
  const host = await Client.open(s.wsUrl);
  try {
    const created = await host.request({
      type: 'host:create',
      config: { teamCount: 6, humanCount: 1, diceCount: 2, disappearanceMode: 'single', redistribution: true },
    });
    const { gameId, hostToken, view } = created;
    assert.deepEqual(Object.keys(view.joinUrls), ['t0']);
    const token0 = new URL(view.joinUrls.t0).hash.slice(6);

    const team = await Client.open(s.wsUrl);
    const welcome = await team.request({ type: 'team:hello', token: token0 });
    assert.equal(welcome.view.you.cards.length, 0, 'no cards are dealt in the lobby');
    assert.equal(welcome.view.you.canAct, false, 'cannot act in the lobby');

    const startAck = await host.request({ type: 'host:start' });
    assert.equal(startAck.type, 'ack');
    assert.equal(startAck.view.status, 'playing');
    assert.equal(startAck.view.turn.activeTeamIndex, 0);
    assert.equal(startAck.view.turn.number, 1);
    assert.equal(startAck.view.teams.length, 6);

    // The team gets the started view with its freshly dealt private cards (27 cards / 6 teams = 4-5 each).
    const started = await team.next((m) => m.type === 'team:update' && m.view.status === 'playing');
    assert.equal(started.view.you.canAct, true);
    const myCards = started.view.you.cards.map((c) => c.id);
    assert.ok(myCards.length >= 4 && myCards.length <= 5, `human team got ${myCards.length} cards`);
    assert.ok(myCards.every((c) => /^(missing|responsible|room):/.test(c)));
    // Public host view stays clean: no cards, no notebooks, no solution.
    assertNoSecretKeys(startAck.view, 'public in-game view');
    const keys = allKeys(startAck.view);
    for (const k of ['cards', 'notebook', 'observations', 'solution', 'accusationLog', 'q4Given']) {
      assert.ok(!keys.has(k), `host view must not include "${k}"`);
    }
    // Team view: own private state lives under `you`; no join URLs / tokens anywhere.
    assert.ok(Array.isArray(started.view.you.cards));
    assert.ok(Array.isArray(started.view.you.notebook));
    assert.ok(!('joinUrls' in started.view));
    assert.ok(!('solution' in started.view));
    for (const other of started.view.teams) {
      assert.ok(!('cards' in other) && !('notebook' in other) && !('observations' in other) && !('q4Given' in other));
    }
    assert.ok(!JSON.stringify(started.view).includes(token0));
    assert.ok(!JSON.stringify(started.view).includes(hostToken));
    // Other teams never receive this team's cards.
    assert.ok(!JSON.stringify(started.view).includes('"notebooks"'));
    void gameId;

    host.drain((m) => m.type === 'host:update');

    // --- Human turn 1: question before rolling; out-of-turn action rejected -------------
    const q1 = await team.request({
      type: 'team:action', reqId: 'q-1',
      action: { kind: 'question', witnessId: 'pemberton', questionId: 'unusual' },
    });
    assert.equal(q1.type, 'ack');
    assert.ok(q1.result.text.length > 5);
    assert.ok(q1.result.info);
    // Same reqId again: deduplicated, no second question.
    const q1dup = await team.request({
      type: 'team:action', reqId: 'q-1',
      action: { kind: 'question', witnessId: 'pemberton', questionId: 'unusual' },
    });
    assert.equal(q1dup.type, 'ack');
    assert.equal(q1dup.result.duplicate, true);
    assert.deepEqual(q1dup.result.info, q1.result.info);
    // Different reqId: blocked (already asked this turn).
    const q1again = await team.request({
      type: 'team:action', reqId: 'q-2',
      action: { kind: 'question', witnessId: 'crane', questionId: 'unusual' },
    });
    assert.equal(q1again.type, 'error');
    assert.equal(q1again.code, 'QUESTION_USED');

    // Roll: two dice, reachable set present.
    const roll = await team.request({ type: 'team:action', reqId: 'roll-1', action: { kind: 'roll' } });
    assert.equal(roll.type, 'ack');
    assert.equal(roll.result.dice.length, 2);
    assert.equal(roll.result.total, roll.result.dice[0] + roll.result.dice[1]);
    assert.ok(roll.result.reachable.length >= 1);
    // Double roll blocked.
    const rollAgain = await team.request({ type: 'team:action', reqId: 'roll-1b', action: { kind: 'roll' } });
    assert.equal(rollAgain.code, 'WRONG_PHASE');
    // Invalid destination blocked.
    const badMove = await team.request({ type: 'team:action', reqId: 'move-bad', action: { kind: 'move', roomId: 'attic' } });
    assert.equal(badMove.code, 'INVALID_DESTINATION');

    // First rescue attempt: deliberately wrong (pick targets that cannot be the solution triple).
    // We do not know the solution as a client; derive a guaranteed-wrong triple from private cards?
    // Simpler: attempt accusation with a triple we know is wrong from our own cards, if possible.
    // If the team holds a room card for a room, accusing that room is guaranteed wrong.
    const ownRoomCard = myCards.find((c) => c.startsWith('room:'));
    let wrongAcc = null;
    if (ownRoomCard) {
      const room = ownRoomCard.slice('room:'.length);
      const others = started.view.castIds;
      assert.equal(others.length, 10, 'in-game view lists the 10-person cast');
      // missing and culprit distinct, not the cards we hold
      const missingCards = new Set(myCards.filter((c) => c.startsWith('missing:')).map((c) => c.slice(8)));
      const respCards = new Set(myCards.filter((c) => c.startsWith('responsible:')).map((c) => c.slice(12)));
      const m = others.find((c) => !missingCards.has(c) && !respCards.has(c));
      const c2 = others.find((c) => c !== m && !respCards.has(c) && !missingCards.has(c));
      wrongAcc = { missing: m, room, culprit: c2 };
    }
    if (wrongAcc) {
      const rescue = await team.request({ type: 'team:action', reqId: 'rescue-1', action: { kind: 'rescue', ...wrongAcc } });
      assert.equal(rescue.type, 'ack');
      assert.equal(rescue.result.success, false, 'accusing a room we hold the card for must fail');
      assert.equal(rescue.result.livesRemaining, 1);
      // Second rescue in the same turn blocked.
      const rescueAgain = await team.request({ type: 'team:action', reqId: 'rescue-2', action: { kind: 'rescue', ...wrongAcc } });
      assert.equal(rescueAgain.code, 'RESCUE_USED');
      // Failed rescue does not reveal any part of the solution publicly.
      const upd = await team.next((m) => m.type === 'team:update' && m.view.rev >= 3);
      assert.ok(upd);
      const lastAnn = upd.view.announcements[upd.view.announcements.length - 1];
      assert.ok(!JSON.stringify(lastAnn).includes('"room"'));
    }

    // Move to a reachable room; the turn passes to the AI seats.
    const dest = roll.result.reachable[roll.result.reachable.length - 1];
    const move = await team.request({ type: 'team:action', reqId: 'move-1', action: { kind: 'move', roomId: dest.roomId } });
    assert.equal(move.type, 'ack');
    assert.equal(move.result.to, dest.roomId);
    assert.equal(move.result.observation.roomId, dest.roomId);
    assert.equal(typeof move.result.observation.found, 'boolean');
    assert.equal(move.result.nextTeamIndex, 1);

    // Out-of-turn action from team 0 now fails.
    const oot = await team.request({ type: 'team:action', reqId: 'roll-oot', action: { kind: 'roll' } });
    assert.equal(oot.code, 'NOT_YOUR_TURN');

    // Wait for the AI seats 1..5 to play autonomously and return the turn to team 0.
    await waitFor(() => {
      const rec = s.app.service.getRecord(gameId);
      const g = rec.game;
      return g.status === 'finished' || (g.turn && g.turn.activeTeamIndex === 0 && g.turn.number > 2);
    }, { label: 'AI seats to complete their turns', timeout: 15000 });
    const recAfterAi = s.app.service.getRecord(gameId);
    assert.ok(recAfterAi.game.teams[1].position, 'AI team 1 moved');
    assert.ok(recAfterAi.game.teams[5].notebook.length >= 1, 'AI teams asked questions');
    // An AI team that asked a question now has a notebook entry, its answers are in its own notebook only.
    const tvAfterAi = await waitFor(() => {
      const msgs = team.queue.filter((m) => m.type === 'team:update');
      return msgs[msgs.length - 1] || null;
    });
    assert.ok(tvAfterAi);
    assert.ok(!JSON.stringify(tvAfterAi).includes('missing-room'), 'raw clue kinds of AI teams are never broadcast');

    // --- Drive the human team through the rest of the game -----------------------------
    let humanTurns = 0;
    let lastReq = 'move-1';
    for (let step = 0; step < 400; step += 1) {
      const rec = s.app.service.getRecord(gameId);
      const g = rec.game;
      if (g.status === 'finished') break;
      if (!g.turn || g.turn.activeTeamIndex !== 0 || g.turn.phase !== 'awaiting-roll') {
        await new Promise((r) => setTimeout(r, 10));
        continue;
      }
      humanTurns += 1;
      // Ask a question (rotating) then roll and move.
      const qs = [
        { kind: 'question', witnessId: 'crane', questionId: 'unusual' },
        { kind: 'question', witnessId: 'tilly', questionId: 'unusual' },
        { kind: 'question', witnessId: 'pemberton', questionId: 'unusual' },
      ];
      const qr = await team.request({ type: 'team:action', reqId: `hq-${step}`, action: qs[step % qs.length] });
      assert.equal(qr.type, 'ack', `question failed: ${JSON.stringify(qr)}`);
      const rr = await team.request({ type: 'team:action', reqId: `hr-${step}`, action: { kind: 'roll' } });
      assert.equal(rr.type, 'ack');
      const d = rr.result.reachable[0];
      const mr = await team.request({ type: 'team:action', reqId: `hm-${step}`, action: { kind: 'move', roomId: d.roomId } });
      assert.equal(mr.type, 'ack');
      lastReq = `hm-${step}`;
      // Let the AI seats play until the turn comes back to the human team (or the game ends).
      await waitFor(() => {
        const gg = s.app.service.getRecord(gameId).game;
        if (gg.status === 'finished') return true;
        return Boolean(gg.turn && gg.turn.activeTeamIndex === 0 && gg.turn.phase === 'awaiting-roll');
      }, { label: 'AI round to finish', timeout: 15000 });
      if (s.app.service.getRecord(gameId).game.status === 'finished') break;
    }

    const finalRec = s.app.service.getRecord(gameId);
    assert.equal(finalRec.game.status, 'finished', 'game should finish');
    assert.equal(finalRec.game.result.reason, 'all-solved');
    // Final host update reflects the result, with winners and no secret material.
    const finalMsg = await waitFor(() => {
      const msgs = host.queue.filter((m) => m.type === 'host:update' && m.view.status === 'finished');
      return msgs[msgs.length - 1] || null;
    }, { label: 'final host update' });
    assert.equal(finalMsg.view.result.reason, 'all-solved');
    assert.ok(finalMsg.view.result.winningTeamIds.length >= 1);
    assert.ok(finalMsg.view.solvedCases.length === 1);
    assert.ok(finalMsg.view.solvedCases[0].missing && finalMsg.view.solvedCases[0].room && finalMsg.view.solvedCases[0].culprit);
    assertNoSecretKeys(finalMsg.view, 'finished host view');
    // After finishing no further actions are accepted.
    const late = await team.request({ type: 'team:action', reqId: 'late', action: { kind: 'roll' } });
    assert.ok(late.type === 'error' && ['NOT_PLAYING', 'NOT_YOUR_TURN'].includes(late.code));

    // Final team view: own full notebook, eliminated false, cards still listed.
    const finalTeam = await waitFor(() => {
      const msgs = team.queue.filter((m) => m.type === 'team:update' && m.view.status === 'finished');
      return msgs[msgs.length - 1] || null;
    }, { label: 'final team update' });
    assert.equal(finalTeam.view.status, 'finished');
    assert.equal(finalTeam.view.you.canAct, false);
    assert.equal(finalTeam.view.you.notebook.length >= 1, true);
    assert.ok(humanTurns >= 1);

    // --- Persistence, restart, resume, reconnect, dedupe across restart -----------------
    const snapshot = {
      rev: finalRec.rev, annCount: finalRec.game.announcements.length, winners: finalRec.game.result.winningTeamIds,
      team0Cards: [...finalRec.game.teams[0].cards], notebook: finalRec.game.teams[0].notebook.length,
    };
    const host2 = await Client.open(s.wsUrl);
    host2.close();
    team.close();
    host.close();
    await s.app.close();

    const s2 = await startApp({ dataDir: s.dataDir, aiStepMs: 1 });
    try {
      const h = await Client.open(s2.wsUrl);
      const hd = await h.request({ type: 'host:resume', gameId, hostToken });
      assert.equal(hd.type, 'host:resumed');
      assert.equal(hd.view.status, 'finished');
      assert.equal(hd.view.rev, snapshot.rev);
      assert.deepEqual(hd.view.result.winningTeamIds, snapshot.winners);
      assert.equal(hd.view.announcements.length, snapshot.annCount);
      assertNoSecretKeys(hd.view, 'resumed view');
      const bad = await h.request({ type: 'host:resume', gameId, hostToken: 'nope' });
      assert.equal(bad.code, 'INVALID_HOST_TOKEN');

      const t = await Client.open(s2.wsUrl);
      const w = await t.request({ type: 'team:hello', token: welcome.session });
      assert.equal(w.type, 'team:welcome');
      assert.equal(w.view.you.cards.length, snapshot.team0Cards.length);
      assert.equal(w.view.you.notebook.length, snapshot.notebook);
      assert.equal(w.view.status, 'finished');
      // Duplicate reqId from *before* the restart is still recognised and does not mutate state.
      const dup = await t.request({ type: 'team:action', reqId: lastReq, action: { kind: 'move', roomId: 'entrance' } });
      // State is finished, so a non-duplicate would be answered with an error; a duplicate returns the
      // cached ack instead. Either way the game state must be unchanged.
      const rec2 = s2.app.service.getRecord(gameId);
      assert.equal(rec2.game.announcements.length, snapshot.annCount);
      assert.equal(rec2.rev, snapshot.rev);
      assert.ok(dup.type === 'ack' ? dup.result.duplicate === true : dup.type === 'error');
      t.close();
      h.close();
    } finally {
      await s2.app.close();
    }
  } finally {
    host.close();
    await s.app.close();
  }
});

test('WS: a human-only game â€” elimination, redistribution, eliminated team reconnects and stays out', async () => {
  const s = await startApp({ aiStepMs: 1 });
  const host = await Client.open(s.wsUrl);
  const clients = [];
  try {
    const created = await host.request({
      type: 'host:create',
      config: { teamCount: 6, humanCount: 6, diceCount: 1, disappearanceMode: 'single', redistribution: true },
    });
    const { gameId, hostToken, view } = created;
    const tokens = {};
    for (const team of view.teams) {
      const token = new URL(view.joinUrls[team.id]).hash.slice(6);
      tokens[team.id] = token;
      const c = await Client.open(s.wsUrl);
      clients.push(c);
      const w = await c.request({ type: 'team:hello', token });
      tokens[team.id] = w.session;
      assert.equal(w.type, 'team:welcome');
    }
    await host.request({ type: 'host:start' });
    // Wait until every team has the started view.
    for (const c of clients) await c.next((m) => m.type === 'team:update' && m.view.status === 'playing');

    // Work out a guaranteed wrong accusation for team 0 (server-side test of the rules).
    const sol = s.app.service.getRecord(gameId).game.solution[0];
    const wrongMissing = s.app.service.getRecord(gameId).game.castIds.find((c) => c !== sol.missing && c !== sol.culprit);
    const wrongAcc = { missing: wrongMissing, room: sol.room, culprit: sol.culprit };
    // (In the real UI a human wouldn't know sol.room; this is a server-side test of the rules.)

    // Team 0 accuses wrongly on turn 1 (life 2 -> 1), then rolls + moves.
    let ack = await clients[0].request({ type: 'team:action', reqId: 'a1', action: { kind: 'rescue', ...wrongAcc } });
    assert.equal(ack.result.success, false);
    assert.equal(ack.result.livesRemaining, 1);
    ack = await clients[0].request({ type: 'team:action', reqId: 'a2', action: { kind: 'roll' } });
    assert.equal(ack.type, 'ack');
    ack = await clients[0].request({ type: 'team:action', reqId: 'a3', action: { kind: 'move', roomId: ack.result.reachable[0].roomId } });
    assert.equal(ack.type, 'ack');
    // Teams 1..5 each roll and move (turn 2..6).
    for (let i = 1; i < 6; i += 1) {
      const r = await clients[i].request({ type: 'team:action', reqId: `r${i}`, action: { kind: 'roll' } });
      assert.equal(r.type, 'ack', JSON.stringify(r));
      const m = await clients[i].request({ type: 'team:action', reqId: `m${i}`, action: { kind: 'move', roomId: r.result.reachable[0].roomId } });
      assert.equal(m.type, 'ack');
    }
    const beforeElim = s.app.service.getRecord(gameId).game;
    assert.equal(beforeElim.turn.activeTeamIndex, 0, 'turn 7 returns to team 0');
    const totalCards = beforeElim.teams.reduce((n, t) => n + t.cards.length, 0);
    assert.equal(totalCards, 2 * 10 + 10 - 3);
    const team0Cards = [...beforeElim.teams[0].cards];

    // Second wrong accusation eliminates team 0 and redistributes its cards.
    ack = await clients[0].request({ type: 'team:action', reqId: 'a4', action: { kind: 'rescue', ...wrongAcc } });
    assert.equal(ack.result.eliminated, true);
    assert.equal(ack.result.gameOver, false);
    assert.equal(ack.result.redistribution.enabled, true);
    assert.equal(ack.result.redistribution.moved, team0Cards.length);
    const g = s.app.service.getRecord(gameId).game;
    assert.equal(g.teams[0].eliminated, true);
    assert.equal(g.teams[0].cards.length, 0);
    assert.equal(g.turn.activeTeamIndex, 1, 'turn passes on immediately after elimination');
    assert.equal(g.teams.reduce((n, t) => n + t.cards.length, 0), totalCards, 'cards conserved');
    const activeCounts = g.teams.filter((t) => !t.eliminated).map((t) => t.cards.length);
    assert.ok(Math.max(...activeCounts) - Math.min(...activeCounts) <= 1);

    // Reconnect as the eliminated team after dropping the socket.
    const c0 = clients[0];
    c0.close();
    const back = await Client.open(s.wsUrl);
    clients.push(back);
    const w = await back.request({ type: 'team:hello', token: tokens.t0 });
    assert.equal(w.type, 'team:welcome');
    assert.equal(w.view.you.eliminated, true);
    assert.equal(w.view.you.cards.length, 0);
    assert.equal(w.view.you.canAct, false);
    assert.equal(w.view.teams[0].eliminated, true);
    const act = await back.request({ type: 'team:action', reqId: 'ghost', action: { kind: 'roll' } });
    assert.equal(act.type, 'error');
    assert.equal(act.code, 'ELIMINATED');
    const q = await back.request({ type: 'team:action', reqId: 'ghost-q', action: { kind: 'question', witnessId: 'crane', questionId: 'unusual' } });
    assert.equal(q.code, 'ELIMINATED');

    // The next recipient (team 1) received a private notification about the cards it gained.
    const gotCards = s.app.service.getRecord(gameId).game.teams.some((t) => !t.eliminated && t.notifications.some((n) => n.kind === 'cards-received'));
    assert.equal(gotCards, true);
    // Public announcement about elimination contains no card contents.
    const elimAnn = g.announcements.filter((a) => a.type === 'eliminated').pop();
    assert.ok(!JSON.stringify(elimAnn).includes('missing:'));
    assert.ok(!JSON.stringify(elimAnn).includes('responsible:'));
    assert.ok(!JSON.stringify(elimAnn).includes('room:'));

    // Play continues; team 1 solves the case, team 0 stays eliminated; turn order skipped team 0.
    const g2 = s.app.service.getRecord(gameId).game;
    assert.notEqual(g2.turn.activeTeamIndex, 0);
    const solve = await clients[1].request({
      type: 'team:action', reqId: 'solve',
      action: { kind: 'rescue', missing: sol.missing, room: sol.room, culprit: sol.culprit },
    });
    assert.equal(solve.type, 'ack');
    assert.equal(solve.result.success, true);
    assert.equal(solve.result.gameOver, true);
    assert.equal(solve.result.result.reason, 'all-solved');
    assert.deepEqual(solve.result.result.winningTeamIds, ['t1']);
    // Team 0's final view still shows it as eliminated, with zero rescues.
    const final0 = await back.next((m) => m.type === 'team:update' && m.view.status === 'finished');
    assert.equal(final0.view.you.eliminated, true);
    assert.equal(final0.view.you.cards.length, 0);
    assert.equal(final0.view.teams[0].eliminated, true);
    assert.ok(final0.view.solvedCases.some((s) => s.missing === sol.missing && s.room === sol.room && s.culprit === sol.culprit));
    void gameId; void hostToken;
  } finally {
    for (const c of clients) c.close();
    host.close();
    await s.app.close();
  }
});

test('WS: host resume restores a mid-game state and AI resumes playing after a server restart', async () => {
  const s = await startApp({ aiStepMs: 1 });
  const host = await Client.open(s.wsUrl);
  let gameId; let hostToken; let token0;
  try {
    const created = await host.request({
      type: 'host:create',
      config: { teamCount: 6, humanCount: 1, diceCount: 1, disappearanceMode: 'single', redistribution: true },
    });
    gameId = created.gameId;
    hostToken = created.hostToken;
    token0 = new URL(created.view.joinUrls.t0).hash.slice(6);
    const team = await Client.open(s.wsUrl);
    token0 = (await team.request({ type: 'team:hello', token: token0 })).session;
    await host.request({ type: 'host:start' });
    // Human asks nothing, rolls and moves -> turn goes to AI team 1 which will need a few steps.
    const roll = await team.request({ type: 'team:action', reqId: 'p-roll', action: { kind: 'roll' } });
    await team.request({ type: 'team:action', reqId: 'p-move', action: { kind: 'move', roomId: roll.result.reachable[0].roomId } });
    team.close();
    host.close();
    // Shut the server down while AI team 1 may still be mid-turn.
    await s.app.close();

    const s2 = await startApp({ dataDir: s.dataDir, aiStepMs: 1 });
    try {
      const h = await Client.open(s2.wsUrl);
      const resumed = await h.request({ type: 'host:resume', gameId, hostToken });
      assert.equal(resumed.type, 'host:resumed');
      assert.equal(resumed.view.status, 'playing');
      // After load, AI timers resume: the active AI seat finishes its turn and the game moves on.
      await waitFor(() => {
        const g = s2.app.service.getRecord(gameId).game;
        return g.status === 'finished' || (g.turn.activeTeamIndex === 0 && g.turn.phase === 'awaiting-roll');
      }, { label: 'AI to resume after restart', timeout: 15000 });
      assert.deepEqual(resumed.view.joinUrls, {}, 'paired sessions stay private after restart');
      const t = await Client.open(s2.wsUrl);
      const w = await t.request({ type: 'team:hello', token: token0 });
      assert.equal(w.type, 'team:welcome');
      assert.equal(w.view.you.canAct, true);
      t.close();
      h.close();
    } finally {
      await s2.app.close();
    }
  } finally {
    host.close();
    await s.app.close();
  }
});


test('24 phones: one-use pairing, private hands, pause, offline recovery and guarded skip', async (t) => {
  const { app, wsUrl } = await startApp({ publicBaseUrl: 'https://example.org/GleeLume/' });
  t.after(() => app.close());
  const host = await Client.open(wsUrl);
  const created = await host.request({ type: 'host:create', config: { teamCount: 24, humanCount: 24 } });
  const { gameId, view } = created;
  const begin = performance.now();
  const phones = await Promise.all(view.teams.map(async team => {
    const url = new URL(view.joinUrls[team.id]);
    assert.equal(url.pathname, '/GleeLume/clue-and-seek/controller.html');
    assert.equal(url.search, '');
    const c = await Client.open(wsUrl);
    const token = url.hash.slice(6);
    const { session } = await c.request({ type: 'team:hello', token });
    assert.equal(session.length, 32);
    assert.notEqual(session, token);
    return { c, session, token };
  }));
  const [first] = phones;
  const replay = await Client.open(wsUrl);
  assert.equal((await replay.request({ type: 'team:hello', token: first.token })).code, 'INVALID_TOKEN');
  const started = await host.request({ type: 'host:start' });
  assert.deepEqual(started.view.joinUrls, {});
  const rec = app.service.getRecord(gameId);
  await Promise.all(phones.map(async ({ c, session }, i) => {
    const msg = await c.next(m => m.type === 'team:update' && m.view.status === 'playing');
    assert.deepEqual(msg.view.you.cards.map(card => card.id).sort(), [...rec.game.teams[i].cards].sort());
    assert.ok(!JSON.stringify(started.view).includes(session));
  }));
  t.diagnostic('24 loopback clients paired through first deal in ' + Math.round(performance.now() - begin) + ' ms');
  assert.equal((await first.c.request({ type: 'host:pause' })).code, 'NOT_HOST');
  assert.ok((await host.request({ type: 'host:pause' })).ok);
  assert.equal((await first.c.request({ type: 'team:action', action: { kind: 'roll' } })).code, 'PAUSED');
  assert.ok((await host.request({ type: 'host:unpause' })).ok);
  const skip = { type: 'host:skip', turn: rec.game.turn.number };
  assert.equal((await host.request(skip)).code, 'UNAVAILABLE');
  first.c.close();
  await waitFor(() => app.presence(gameId).connectedTeamIndexes.length === 23);
  assert.ok((await host.request({ type: 'host:replace', teamId: 't0' })).ok);
  assert.equal(app.service.tokenInfo(first.session), null);
  assert.ok((await host.request(skip)).ok);
  assert.equal(rec.game.turn.activeTeamIndex, 1);
  assert.equal((await host.request(skip)).code, 'UNAVAILABLE');
});

test('write failures roll back pairing, action, deduplication and revision', async t => {
  const { app } = await startApp();
  t.after(() => app.close());
  const svc = app.service;
  const r = await svc.createGame({ humanCount: 1 });
  const invite = r.teamTokens.t0;
  const save = svc.store.save.bind(svc.store);
  svc.store.save = () => { throw new Error('disk full'); };
  await assert.rejects(() => svc.pair(svc.tokenInfo(invite)), { code: 'SAVE_FAILED' });
  svc.store.save = save;
  const session = await svc.pair(svc.tokenInfo(invite));
  await svc.hostStart(r.game.id, r.hostToken);
  const before = structuredClone(r);
  const roll = () => svc.applyTeamAction(session, { kind: 'roll' }, 'retry');
  svc.store.save = () => { throw new Error('disk full'); };
  await assert.rejects(roll, { code: 'SAVE_FAILED' });
  assert.deepEqual(r, before);
  svc.store.save = save;
  assert.ok(!(await roll()).duplicate);
  assert.ok((await roll()).duplicate);
});

test('paused AI survives recovery, bad files are isolated and expired sessions stay retired', async t => {
  let clock = 100;
  const dataDir = makeDataDir();
  const boot = async () => {
    const app = createApp({ dataDir, now: () => clock, sessionMs: 1000 });
    t.after(() => app.close());
    await app.service.load();
    return app.service;
  };
  const svc = await boot();
  const r = await svc.createGame({ humanCount: 1 });
  const id = r.game.id;
  await svc.hostStart(id, r.hostToken);
  await svc.control(id, r.hostToken, { type: 'host:skip', turn: r.game.turn.number });
  await svc.control(id, r.hostToken, { type: 'host:pause' });
  svc.stop();
  fs.writeFileSync(svc.store.fileFor('broken'), JSON.stringify({ game: { id: 'broken' }, hostToken: '' }));
  const loaded = await boot();
  assert.equal(loaded.records.size, 1);
  const saved = loaded.getRecord(id);
  assert.ok(saved.game.paused);
  await loaded.runAiStep(id);
  assert.equal(saved.rev, r.rev);
  await loaded.control(id, r.hostToken, { type: 'host:unpause' });
  assert.ok(loaded.aiTimers.has(id));
  clock += 1000;
  assert.equal(loaded.tokenInfo(r.teamTokens.t0), null);
  assert.throws(() => loaded.assertHost(id, r.hostToken), { code: 'INVALID_HOST_TOKEN' });
  assert.equal(loaded.aiTimers.size, 0);
  assert.ok(fs.existsSync(svc.store.fileFor(id)));
  assert.equal((await boot()).records.size, 0);
});


test('durable REST store: persisted game and paired team recover after server restart; failed write fails closed', async () => {
  const rows = new Map([['_storage_probe', {game_id: '_storage_probe', payload: {storage_ready: true}}]]);
  let failing = false;
  const fakeFetch = async (url, opts) => {
    assert.equal(opts.headers['x-gleelume-storage-token'], 'b'.repeat(64));
    if (opts.method === 'POST') {
      if (failing) return new Response(null, {status: 503});
      const row = JSON.parse(opts.body);
      rows.set(row.game_id, JSON.parse(JSON.stringify(row)));
      return new Response(null, {status: 201});
    }
    return Response.json([...rows.values()]);
  };
  const newStore = () => new SupabaseStore({url:'https://example.test', key:'public-test', token:'b'.repeat(64), fetchImpl:fakeFetch});
  const s = await startApp({store:newStore()});
  let host, team, gameId, hostToken, session, cards;
  try {
    host = await Client.open(s.wsUrl);
    const created = await host.request({type:'host:create', config:{teamCount:6,humanCount:1}});
    assert.equal(created.type,'host:created');
    ({gameId,hostToken} = created);
    team = await Client.open(s.wsUrl);
    session = (await team.request({type:'team:hello',token:new URL(created.view.joinUrls.t0).hash.slice(6)})).session;
    assert.ok((await host.request({type:'host:start'})).ok);
    cards = (await team.next(m => m.type === 'team:update' && m.view.status === 'playing')).view.you.cards;
    assert.ok(cards.length);
    assert.equal(rows.get(gameId).payload.game.status,'playing');
    assert.equal((await (await fetch(s.base+'/health')).json()).storage,'durable');
  } finally {
    host?.close(); team?.close(); await s.app.close();
  }
  const replacement = await startApp({store:newStore()});
  try {
    host = await Client.open(replacement.wsUrl);
    assert.equal((await host.request({type:'host:resume',gameId,hostToken})).type,'host:resumed');
    team = await Client.open(replacement.wsUrl);
    const welcome = await team.request({type:'team:hello',token:session});
    assert.deepEqual(welcome.view.you.cards,cards);
    failing = true;
    const before = structuredClone(replacement.app.service.getRecord(gameId));
    const action = await team.request({type:'team:action',action:{kind:'roll'}});
    assert.equal(action.code,'SAVE_FAILED');
    assert.deepEqual(replacement.app.service.getRecord(gameId),before);
    assert.equal((await fetch(replacement.base+'/health')).status,503);
  } finally { host?.close(); team?.close(); await replacement.app.close(); }
});

test('durable REST store rejects missing access probe', async () => {
  const denied = new SupabaseStore({url:'https://example.test',key:'public-test',token:'b'.repeat(64),fetchImpl:async()=>Response.json([])});
  await assert.rejects(denied.loadAll(), /access not verified/);
});
