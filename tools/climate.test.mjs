import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../walkabout/vendor/three.mjs';
import { defaults, options, presets } from '../walkabout/settings.mjs';
import { createAtmosphere } from '../walkabout/atmosphere.mjs';
import { createClock } from '../walkabout/time.mjs';
import { createWeather } from '../walkabout/weather.mjs';
import { createAudio } from '../walkabout/audio.mjs';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.001, actual + ' vs ' + expected);
const visitor = { x: 0, y: 0, z: 10, yaw: 0 };

test('sun moves east to west, and wraps midnight by the shorter route', () => {
  const options = { ...defaults, hour: 6 };
  const tick = createClock(options);
  assert.ok(tick(0).sunX > 0.99);
  options.hour = 12;
  assert.equal(tick(20).daylight, 1);
  options.hour = 18;
  assert.ok(tick(20).sunX < -0.99);
  options.hour = 23;
  assert.equal(tick(20).daylight, 0);
  options.hour = 1;
  const next = tick(0.25);
  assert.ok(next.hour > 23 && next.daylight === 0);
  close(tick(10).hour, 1);
});

test('noon to midnight passes through sunset even with low frame rates', () => {
  const settings = { ...defaults, hour: 12 };
  const tick = createClock(settings);
  settings.hour = 0;
  let twilight = 0;
  for (let i = 0; i < 100; ++i) {
    const c = tick(0.1);
    if (c.sunX < 0 && c.dusk > 0.6) twilight++;
  }
  assert.ok(twilight >= 3);
  assert.equal(tick(0).daylight, 0);
});

test('cycle speed, pause and fixed daylight preserve the clock setting', () => {
  const settings = { ...defaults, hour: 22, cycle: true, cycleMinutes: 10 };
  const tick = createClock(settings);
  close(tick(100).hour, 2);
  close(tick(0).hour, 2);
  settings.cycle = false;
  close(tick(20).hour, 2);
  settings.cycle = settings.fixedLight = true;
  close(tick(20).hour, 12);
  close(settings.hour, 2);
  settings.fixedLight = false;
  settings.cycleMinutes = 5;
  close(tick(150).hour, 14);
});

test('every weather choice fades between bounded, distinct states', () => {
  const settings = { ...defaults, intensity: 1 };
  const weather = createWeather(settings);
  const known = new Set();
  for (const name of Object.keys(options.weather)) {
    const before = { ...weather(0) };
    settings.weather = name;
    const midway = { ...weather(0.5) };
    const after = { ...weather(40) };
    assert.ok(Object.values(after).every(v => v >= 0 && v <= 1));
    if (name !== 'clear') {
      const key = Object.keys(before).find(k => Math.abs(before[k] - after[k]) > 0.05);
      assert.ok((before[key] - midway[key]) * (midway[key] - after[key]) > 0, name);
    }
    known.add(JSON.stringify(Object.values(after).map(n => n.toFixed(2))));
  }
  assert.equal(known.size, Object.keys(options.weather).length);
  settings.weather = 'heavy';
  settings.intensity = 0.4;
  close(weather(40).rain, 0.4);
  settings.effects = false;
  const disabled = weather(40);
  for (const key of ['snow', 'rain', 'wind', 'mist']) close(disabled[key], 0);
});

test('automatic weather waits while disabled and respects manual changes', () => {
  const settings = { ...defaults, effects: false, autoWeather: true };
  const tick = createWeather(settings);
  tick(120);
  assert.equal(settings.weather, 'clear');
  settings.effects = true;
  tick(107);
  settings.weather = 'snow';
  tick(5);
  assert.equal(settings.weather, 'snow');
  tick(106);
  assert.notEqual(settings.weather, 'snow');
  settings.autoWeather = false;
  const selected = settings.weather;
  tick(120);
  assert.equal(settings.weather, selected);
});

test('automatic weather visits all conditions including heavy rain', () => {
  const settings = { ...defaults, autoWeather: true };
  const tick = createWeather(settings);
  const seen = new Set();
  for (let i = 0; i < 15; ++i) {
    tick(110);
    seen.add(settings.weather);
  }
  assert.deepEqual(seen, new Set(Object.keys(options.weather)));
});

test('quality rebuild cleans fog, lights, geometry, materials and cloud texture', () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const original = new THREE.Fog(0x333333);
  scene.fog = original;
  const renderer = { domElement: { height: 720 } };
  for (const [quality, preset] of Object.entries(presets)) {
    const settings = { ...defaults, quality, ...preset, intensity: 1, weather: 'heavy' };
    const grounds = new THREE.Group();
    grounds.name = 'grounds';
    grounds.userData.lamps = [[5, 3.09, 5]];
    scene.add(grounds);
    settings.hour = 0;
    const air = createAtmosphere(scene, camera, renderer, settings);
    const tick = (dt, indoor = false) => air.update(dt, visitor, indoor);
    tick(0);
    const light = scene.children.find(node => node.isDirectionalLight);
    assert.equal(light.castShadow, quality !== 'low');
    assert.equal(scene.fog.far < settings.distance, true);
    const rain = scene.children.find(node => node.isPoints && node.visible);
    const count = rain.geometry.drawRange.count;
    assert.ok(count > 0);
    tick(0.1, true);
    assert.equal(rain.visible, false);
    settings.reduced = true;
    assert.equal(tick(0.1).motion, 0);
    assert.equal(rain.visible, false);
    settings.reduced = false;
    settings.particles /= 2;
    tick(0.1);
    assert.ok(rain.geometry.drawRange.count < count);
    const pending = new Set();
    for (const node of scene.children) {
      if (!node.geometry) continue;
      node.geometry.computeBoundingSphere();
      assert.ok(Number.isFinite(node.geometry.boundingSphere.radius));
      for (const resource of [node.geometry, node.material, node.material.uniforms?.field?.value]) {
        if (!resource) continue;
        pending.add(resource);
        resource.addEventListener('dispose', () => pending.delete(resource));
      }
    }
    air.dispose();
    assert.equal(pending.size, 0);
    assert.deepEqual(scene.children, [grounds]);
    scene.remove(grounds);
    assert.equal(scene.fog, original);
  }
});

// Check Web Audio event routing without an audio driver. Browser tests must
// verify the generated waveform separately. No microphone access is needed.
test('sound unlock, listener position, footsteps, independent levels and cleanup', t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext');
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'AudioContext', previous);
    else delete globalThis.AudioContext;
  });
  const settings = { ...defaults, mute: false };
  const audio = createAudio(settings);
  const contexts = [];
  const param = () => ({
    value: 0,
    setTargetAtTime(n) { assert.ok(Number.isFinite(n)); this.value = n; },
    setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {},
  });
  const node = () => ({ connect() {}, start() {}, stop() {} });
  globalThis.AudioContext = class {
    state = 'running';
    currentTime = 0;
    sampleRate = 8000;
    gains = [];
    listener = { positionX: param(), positionY: param(), positionZ: param(), forwardX: param(), forwardZ: param() };
    tones = 0;
    constructor() { contexts.push(this); }
    createBiquadFilter() { return { ...node(), Q: param(), frequency: param() }; }
    createBuffer(n, length) { return { getChannelData: () => new Float32Array(length) }; }
    createBufferSource() { return node(); }
    createGain() { const gain = param(); this.gains.push(gain); return { ...node(), gain }; }
    createOscillator() { this.tones++; return { ...node(), frequency: param() }; }
    createPanner() { return { ...node(), setPosition() {} }; }
    async close() { this.state = 'closed'; }
  };
  const walker = { ...visitor, z: 24 }; // Beyond the bubbling fountain.
  const tick = () => audio.update(0.4, walker, { wind: 0.5, rain: 0.3, daylight: 1 }, false, 'stone', 2);
  tick();
  settings.mute = true;
  audio.unlock();
  assert.equal(contexts.length, 0);
  settings.mute = false;
  audio.unlock();
  audio.unlock();
  assert.equal(contexts.length, 1);
  const [ctx] = contexts;
  tick();
  assert.equal(ctx.tones, 1);
  assert.equal(ctx.listener.positionZ.value, walker.z);
  const [master, ambient, steps, weather] = ctx.gains;
  assert.deepEqual([master.value, ambient.value, steps.value, weather.value],
    [settings.volume, settings.ambient, settings.steps, settings.weatherVolume]);
  audio.pause(true);
  assert.equal(master.value, 0);
  ctx.currentTime = 0.5;
  tick();
  assert.equal(ctx.tones, 1);
  audio.pause(false);
  settings.mute = true;
  tick();
  assert.equal(master.value, 0);
  audio.dispose();
  audio.dispose();
  assert.equal(ctx.state, 'closed');
  settings.mute = false;
  audio.unlock();
  assert.equal(contexts.length, 2);
  audio.dispose();
  assert.equal(contexts[1].state, 'closed');
});
