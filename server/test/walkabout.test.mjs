import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { once } from 'node:events';
import { createApp } from '../src/server.mjs';
import { WalkaboutService } from '../src/walkabout.mjs';

test('Walkabout validates destinations, steps, pause and private tokens', () => {
  const service = new WalkaboutService();
  const game = service.create();
  assert.equal(service.view(game).pairToken, undefined);
  assert.equal(service.view(game).hostToken, undefined);
  assert.throws(() => service.host(game.gameId, 'wrong'), { code: 'INVALID_TOKEN' });
  assert.throws(() => service.pair('wrong'), { code: 'INVALID_TOKEN' });
  assert.throws(() => service.choose(game, 'missing'), { code: 'BAD_PLACE' });
  service.choose(game, 'shop');
  service.steps(game, 10);
  service.pause(game, true);
  service.steps(game, 10);
  assert.equal(game.progress, 10);
  service.pause(game, false);
  for (let i = 0; i < 4; i++) service.steps(game, 10);
  assert.equal(game.progress, 35);
  assert.equal(game.arrived, true);
  assert.throws(() => service.steps(game, 11), { code: 'BAD_STEPS' });
});

test('Walkabout pairs a phone and relays directions and steps through WebSocket', async () => {
  const app = createApp();
  const { port } = await app.listen(0, '127.0.0.1');
  const host = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const phone = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const message = (socket, type, predicate = () => true) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.off('message', onMessage); reject(new Error(`Timed out waiting for ${type}`)); }, 3000);
    const onMessage = raw => { const data = JSON.parse(raw); if (data.type === type && predicate(data)) { clearTimeout(timer); socket.off('message', onMessage); resolve(data); } };
    socket.on('message', onMessage);
  });
  try {
    await Promise.all([once(host, 'open'), once(phone, 'open')]);
    let next = message(host, 'walk:created'); host.send(JSON.stringify({ type: 'walk:create' }));
    const created = await next;
    const pairToken = new URL(created.pairUrl).hash.slice('#join='.length);
    assert.equal(pairToken.length, 32);
    next = message(phone, 'walk:paired'); phone.send(JSON.stringify({ type: 'walk:pair', token: pairToken }));
    assert.equal((await next).view.phoneConnected, true);
    next = message(host, 'walk:update', data => data.view.placeId === 'mansion'); phone.send(JSON.stringify({ type: 'walk:choose', placeId: 'mansion' }));
    assert.equal((await next).view.placeId, 'mansion');
    next = message(host, 'walk:update', data => data.view.progress === 10); phone.send(JSON.stringify({ type: 'walk:steps', count: 10 }));
    assert.equal((await next).view.progress, 10);
    next = message(phone, 'error'); phone.send(JSON.stringify({ type: 'walk:pause', paused: true }));
    assert.equal((await next).code, 'NOT_HOST');
    next = message(host, 'walk:update'); host.send(JSON.stringify({ type: 'walk:pause', paused: true }));
    assert.equal((await next).view.paused, true);
  } finally { host.terminate(); phone.terminate(); await app.close(); }
});

test('changing the phone destination respects the host pause',()=>{
  const service=new WalkaboutService();
  const game=service.create();
  service.pause(game,true);
  service.choose(game,'shop');
  service.steps(game,5);
  assert.equal(game.paused,true);
  assert.equal(game.progress,0);
  service.pause(game,false);
  service.steps(game,5);
  assert.equal(game.progress,5);
});
