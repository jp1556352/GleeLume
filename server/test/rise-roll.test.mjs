import test from 'node:test';
import assert from 'node:assert/strict';
import { RiseRollService } from '../src/rise-roll.mjs';
import { createApp } from '../src/server.mjs';
import WebSocket from 'ws';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { once } from 'node:events';

test('each supported board size produces distinct, valid ladder and snake endpoints', () => {
  for (const size of [25, 50, 75, 100]) {
    const service = new RiseRollService();
    const game = service.create({ size, teams: 3 });
    assert.equal(game.config.size, size);
    assert.ok(game.board.ladders.length >= 3);
    assert.ok(game.board.snakes.length >= 3);
    const seen = new Set([1, size]);
    for (const jump of game.board.ladders) {
      assert.ok(jump.from > 1 && jump.to < size && jump.from < jump.to);
      assert.ok(!seen.has(jump.from) && !seen.has(jump.to));
      seen.add(jump.from); seen.add(jump.to);
    }
    for (const jump of game.board.snakes) {
      assert.ok(jump.from > 1 && jump.to < size && jump.from > jump.to);
      assert.ok(!seen.has(jump.from) && !seen.has(jump.to));
      seen.add(jump.from); seen.add(jump.to);
    }
    assert.ok(![...game.board.ladders, ...game.board.snakes].some(j => j.from === size - 1 || j.to === size - 1));
  }
  for (const theme of ['meadow', 'coast', 'garden', 'sunrise']) assert.equal(new RiseRollService().create({ theme }).config.theme, theme);
});

test('game setup constrains unsupported settings and keeps enhancements off', () => {
  const service = new RiseRollService();
  const game = service.create({ teams: 99, size: 28, theme: 'untrusted', bonusChallenges: true, powerUps: true });
  assert.equal(game.config.teams, 8);
  assert.equal(game.config.size, 50);
  assert.equal(game.config.theme, 'meadow');
  assert.equal(game.config.bonusChallenges, false);
  assert.equal(game.config.powerUps, false);
});

test('pairing allows one persistent phone identity and reconnect, while rejecting a second phone', () => {
  const service = new RiseRollService();
  const game = service.create({}); const token = service.get(game.gameId).pairToken;
  assert.equal(service.pair(token, 'phone-one').connected, true);
  assert.throws(() => service.pair(token, 'phone-two'), { code: 'PHONE_ALREADY_PAIRED' });
  service.disconnect(game.gameId, 'phone-one');
  assert.equal(service.pair(token, 'phone-one').connected, true);
  assert.throws(() => service.pair('expired-or-unknown', 'phone-one'), { code: 'PAIR_EXPIRED' });
});

test('host can securely resume a live in-memory session using its private token', () => {
  const service = new RiseRollService(); const game = service.create({teams:2});
  assert.equal(service.resume(game.gameId, service.get(game.gameId).hostToken).gameId, game.gameId);
  assert.throws(()=>service.resume(game.gameId,'wrong-token'),{code:'NOT_HOST'});
});

test('turn ownership, duplicate protection, dice range and finish mode are enforced', () => {
  let now = 1000;
  const service = new RiseRollService({ now: () => now });
  const game = service.create({ teams: 2, size: 25, winnerMode: 'all' });
  service.start(game.gameId);
  assert.throws(() => service.roll(game.gameId, 1), { code: 'OUT_OF_TURN' });
  const dice = [];
  for (let i = 0; i < 200; i++) {
    now += 1201;
    const g = service.get(game.gameId);
    if (g.ended) break;
    const result = service.roll(game.gameId, g.teams[g.turn].id);
    dice.push(result.lastRoll.value);
    assert.ok(result.lastRoll.value >= 1 && result.lastRoll.value <= 6);
    if (result.ended) break;
  }
  assert.ok(dice.length > 8);
  assert.ok(new Set(dice).size > 1);
  const duplicateGame = service.create({ teams: 2, size: 100, winnerMode: 'all' }); service.start(duplicateGame.gameId);
  now += 1201;
  service.roll(duplicateGame.gameId, 0);
  assert.throws(() => service.roll(duplicateGame.gameId, 1), { code: 'DUPLICATE_ROLL' });
});

test('exact roll overshoot leaves position unchanged; non-exact stops on finish and first winner ends', () => {
  const exact = new RiseRollService();
  const a = exact.create({ teams: 2, size: 25, exactRoll: true }); exact.random = (min, max) => min === 1 && max === 7 ? 6 : min; exact.get(a.gameId).board = { ladders: [], snakes: [] }; exact.start(a.gameId);
  const game = exact.get(a.gameId); game.teams[0].position = 23;
  assert.equal(exact.roll(a.gameId, 0).teams[0].position, 23);
  const normal = new RiseRollService();
  const b = normal.create({ teams: 2, size: 25, winnerMode: 'first' }); normal.random = (min, max) => min === 1 && max === 7 ? 6 : min; normal.get(b.gameId).board = { ladders: [], snakes: [] }; normal.start(b.gameId);
  normal.get(b.gameId).teams[0].position = 23;
  const result = normal.roll(b.gameId, 0);
  assert.equal(result.teams[0].position, 25);
  assert.equal(result.ended, true);
});

test('all-finish mode ends only when every team has a finishing place', () => {
  let now=1000; const service = new RiseRollService({now:()=>now});
  const game = service.create({ teams: 2, size: 25, winnerMode: 'all' });
  service.get(game.gameId).board = { ladders: [], snakes: [] };
  service.start(game.gameId);
  const g = service.get(game.gameId);
  g.teams[0].position = 24; g.teams[1].position = 24;
  service.random = (min, max) => min === 1 && max === 7 ? 1 : min;
  const first = service.roll(game.gameId, 0);
  assert.equal(first.ended, false); assert.equal(first.teams[0].place, 1);
  now+=1201;
  const second = service.roll(game.gameId, 1);
  assert.equal(second.ended, true); assert.equal(second.teams[1].place, 2);
});

test('separate game IDs isolate game state and tokens expire', () => {
  let now = 100;
  const service = new RiseRollService({ now: () => now });
  const a = service.create({}), b = service.create({});
  assert.notEqual(a.gameId, b.gameId);
  assert.notEqual(service.get(a.gameId).pairToken, service.get(b.gameId).pairToken);
  now += 15 * 60_000 + 1;
  assert.throws(() => service.get(a.gameId), { code: 'EXPIRED' });
});

test('WebSocket flow pairs one controller and accepts an authoritative roll', async () => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gleelume-rise-roll-'));
  const app = createApp({ dataDir });
  const address = await app.listen(0, '127.0.0.1');
  const open = async () => { const ws = new WebSocket(`ws://127.0.0.1:${address.port}/ws`); ws.queue=[];ws.on('message',data=>ws.queue.push(JSON.parse(data.toString())));await once(ws, 'open'); return ws; };
  const readNext = async ws => { const until=Date.now()+3000;while(Date.now()<until){if(ws.queue.length)return ws.queue.shift();await new Promise(resolve=>setTimeout(resolve,5));}throw new Error('Timed out waiting for WebSocket message'); };
  const readType = async (ws, type) => { try { for (let i=0;i<10;i++){const m=await readNext(ws);if(m.type===type)return m;} throw new Error(`Did not receive ${type}`); } catch(err) { throw new Error(`Waiting for ${type}: ${err.message}`); } };
  try {
    const host = await open();
    host.send(JSON.stringify({ type: 'rise:create', config: { teams: 2, size: 25 } }));
    const created = await readNext(host);
    assert.equal(created.type, 'rise:created');
    const phone = await open();
    phone.send(JSON.stringify({ type: 'rise:pair', token: created.pairToken, controllerId: 'test-phone-controller-1234567890' }));
    const paired = await readType(phone, 'rise:paired');
    assert.equal(paired.type, 'rise:paired');
    const other = await open();
    other.send(JSON.stringify({ type: 'rise:pair', token: created.pairToken, controllerId: 'other-phone-controller-1234567890' }));
    assert.equal((await readType(other, 'error')).code, 'PHONE_ALREADY_PAIRED');
    host.send(JSON.stringify({ type: 'rise:start' }));
    await readType(phone, 'rise:update');
    phone.send(JSON.stringify({ type: 'rise:roll' }));
    await readType(phone, 'rise:update');
    await readType(phone, 'rise:ack');
    const resumedHost=await open();
    resumedHost.send(JSON.stringify({type:'rise:resume',gameId:created.view.gameId,hostToken:created.hostToken}));
    const resumed=await readType(resumedHost,'rise:resumed');
    assert.equal(resumed.view.gameId,created.view.gameId);
    host.close(); phone.close(); other.close(); resumedHost.close();
  } finally {
    await app.close(); await fs.rm(dataDir, { recursive: true, force: true });
  }
});
