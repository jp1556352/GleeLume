import * as THREE from './vendor/three.mjs';
import { createClock } from './time.mjs';
import { createWeather, precipitation } from './weather.mjs';
import { createLighting } from './lighting.mjs';
import { createSky } from './sky.mjs';

const beds = [[9, 9], [-9, 9], [9, -9], [-9, -9], [-5, -14], [5, -14], [47, 15], [46, -21]];
const groves = [[-49, 42], [-50, -34], [42, -40], [62, 13], [-13, 16], [14, -18]];

// One small dynamic mesh for swifts, butterflies and falling leaves. Movement
// and visibility are world-relative so nothing follows a visitor indoors.
function createWildlife(scene, settings) {
  const geometry = new THREE.BufferGeometry();
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const positions = new THREE.BufferAttribute(new Float32Array(3 * 1024), 3).setUsage(THREE.DynamicDrawUsage);
  const colours = new THREE.BufferAttribute(new Float32Array(3 * 1024), 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('color', colours);
  const [ink, orange, yellow, white, leaf, umber] =
    [0x272936, 0xff9235, 0xffdf74, 0xfff6cd, 0xb89b36, 0x876d36].map(n => new THREE.Color(n));
  const low = settings.quality === 'low';
  let t = 0, count = 0;
  let x, y, z, sin, cos;
  function align(px, py, pz, angle) {
    x = px; y = py; z = pz;
    sin = Math.sin(angle); cos = Math.cos(angle);
  }
  function vertex(a, b, c, colour) {
    positions.setXYZ(count, x + cos * a + sin * c, y + b, z - sin * a + cos * c);
    colours.setXYZ(count++, colour.r, colour.g, colour.b);
  }
  function bird(index) {
    const angle = t * 0.15 + index * 0.145 + (index > 3 ? 3.1 : 0);
    const r = 23 + (index % 3) * 3;
    align(r * Math.sin(angle), 14 + index * 0.7 + 0.55 * Math.sin(angle * 3), r * Math.cos(angle), angle + Math.PI / 2);
    const lift = 0.10 + 0.22 * Math.sin(11 * t + index) * Math.max(0, Math.cos(1.6 * t + index));
    for (const d of [-1, 1]) {
      vertex(0, 0, 0.15, ink); vertex(0.21 * d, 0.08, 0.16, ink); vertex(0, 0, -0.21, ink);
      vertex(0, 0, -0.09, ink); vertex(0.21 * d, 0.08, 0.16, ink); vertex(0.52 * d, lift, -0.12, ink);
    }
  }
  function butterfly(index, bx, bz) {
    const phase = t * 0.68 + index * 4;
    const a = 0.73 + 0.64 * Math.sin(27 * t + index);
    const up = Math.sin(a) * 0.078, width = Math.cos(a) * 0.078;
    const tint = [orange, white, yellow][index % 3];
    align(bx + 1.65 * Math.sin(phase), 1.16 + 0.35 * Math.sin(phase * 2.7),
      bz + 1.23 * Math.cos(phase * 1.65), phase + Math.PI / 2);
    for (const d of [-1, 1]) {
      vertex(0, 0, 0.03, ink); vertex(d * width, up, 0.065, tint); vertex(d * width * 0.7, 0.7 * up, -0.045, tint);
      vertex(0, 0, 0.03, tint); vertex(0, 0, -0.036, ink); vertex(d * width * 0.7, 0.7 * up, -0.045, tint);
      vertex(d * width, up, 0.065, ink); vertex(1.12 * d * width, up * 1.12, 0.04, ink);
      vertex(d * width * 0.7, 0.7 * up, -0.045, ink);
    }
  }
  let drift = 0;
  return {
    update(dt, player, climate) {
      mesh.visible = !!climate.motion && climate.daylight > 0.35;
      if (!mesh.visible) return;
      t += dt;
      drift += dt * (0.31 + climate.wind * 0.76);
      count = 0;
      if (climate.rain < 0.5) for (let i = 0; i < (low ? 3 : 7); i++) bird(i);
      if (climate.rain + climate.snow < 0.08) {
        beds.forEach(([bx, bz], i) => {
          if ((bx - player.x) ** 2 + (bz - player.z) ** 2 < 22 ** 2) butterfly(i, bx, bz);
        });
      }
      groves.forEach(([gx, gz], i) => {
        if ((gx - player.x) ** 2 + (gz - player.z) ** 2 > 30 ** 2) return;
        for (let j = 0; j < (low ? 3 : 9); j++) {
          const id = i * 25 + j;
          const phase = (drift + id * 0.743) % 6;
          align(gx + Math.sin(id * 17) * 2.7 + phase + Math.sin(t + id), 5.95 - phase,
            gz + 3 * Math.cos(id * 3) + 0.8 * Math.cos(phase * 2.4), phase * 3.7 + id);
          vertex(-0.067, 0, 0, leaf); vertex(0.032, Math.sin(id + t * 2) * 0.05, 0.027, leaf);
          vertex(0.065, 0, -0.036, umber);
        }
      });
      geometry.setDrawRange(0, count);
      positions.needsUpdate = colours.needsUpdate = true;
    },
    dispose() { scene.remove(mesh); geometry.dispose(); material.dispose(); },
  };
}

export function createAtmosphere(scene, camera, renderer, settings) {
  const clock = createClock(settings);
  const weather = createWeather(settings);
  const light = createLighting(scene, settings);
  const sky = createSky(scene);
  const rain = precipitation(scene, settings, false);
  const snow = precipitation(scene, settings, true);
  const wildlife = createWildlife(scene, settings);
  return {
    update(dt, player, indoor) {
      const climate = Object.assign(clock(dt), weather(dt));
      light.update(dt, player, climate);
      sky.update(dt, climate);
      const height = renderer.domElement.height * camera.projectionMatrix.elements[5];
      rain.update(dt, climate, indoor, height);
      snow.update(dt, climate, indoor, height);
      wildlife.update(dt, player, climate);
      return climate;
    },
    dispose() {
      for (const system of [wildlife, snow, rain, sky, light]) system.dispose();
    },
  };
}
