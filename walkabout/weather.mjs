import * as THREE from './vendor/three.mjs';

// The first three values describe cloud cover, wind and mist respectively.
const conditions = {
  clear:    [0.13, 0.10, 0,    0,    0],
  clouds:   [0.47, 0.21, 0,    0,    0],
  overcast: [0.95, 0.27, 0.12, 0,    0],
  rain:     [0.79, 0.32, 0.29, 0.37, 0],
  heavy:    [1,    0.53, 0.5,  1,    0],
  snow:     [0.84, 0.15, 0.35, 0,    1],
  mist:     [0.38, 0.02, 1,    0,    0],
  wind:     [0.34, 1,    0,    0,    0],
};
const sequence = ['clear', 'clouds', 'wind', 'overcast', 'rain', 'heavy', 'rain', 'mist', 'clear', 'clouds', 'snow'];
const names = ['cloud', 'wind', 'mist', 'rain', 'snow'];

export function createWeather(settings) {
  let remaining = 110;
  let index = 0;
  let previous;
  const state = {};
  return dt => {
    if (settings.weather !== previous) {
      index = Math.max(0, sequence.indexOf(settings.weather));
      remaining = 110;
    }
    if (settings.effects && settings.autoWeather && (remaining -= dt) <= 0) {
      index = (index + 1) % sequence.length;
      settings.weather = sequence[index];
      remaining = 110;
    }
    previous = settings.weather;
    const target = conditions[settings.weather] ?? conditions.clear;
    const mix = 1 - Math.exp(-dt / 2.4);
    for (let i = 0; i < names.length; i++) {
      const key = names[i];
      const base = conditions.clear[i];
      const goal = settings.effects ? base + (target[i] - base) * settings.intensity : (i === 0 ? base : 0);
      if (state[key] === undefined) state[key] = goal;
      state[key] += (goal - state[key]) * mix;
    }
    state.motion = settings.reduced ? 0 : 1;
    return state;
  };
}

// Each point wraps in a small box centred on the observer. World-space
// coordinates keep drops still relative to the landscape as the viewer walks.
export function precipitation(scene, settings, snow) {
  const budget = { low: 450, medium: 1450, high: 2900 }[settings.quality];
  const positions = new Float32Array(budget * 3);
  for (let i = 0; i < positions.length; ++i) positions[i] = Math.random();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const uniforms = { shift: { value: new THREE.Vector3() }, fade: { value: 1 }, scale: { value: 1 } };
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms,
    defines: { FLAKES: snow ? 1 : 0 },
    vertexShader: `
      uniform vec3 shift;
      uniform float scale;
      varying float alpha;
      void main() {
        vec3 span = vec3(24.,14.,24.);
        vec3 offset = position * span + shift;
        #if FLAKES
          offset.x += sin(shift.y * 0.85 + position.x * 20.) * 0.5;
          offset.z += cos(shift.y * 0.9 + position.z * 21.) * 0.4;
        #endif
        vec3 local = mod(offset - cameraPosition + span * 0.5, span) - span * 0.5;
        vec3 centre = cameraPosition + local;
        alpha = (1. - smoothstep(8.,12.,length(local.xz))) *
                smoothstep(0.8,2.4,length(local)) * smoothstep(0.,0.2,centre.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(centre,1.);
        gl_PointSize = clamp(scale / max(gl_Position.w, 0.8), 1.5, 22.);
      }
    `,
    fragmentShader: `
      uniform float fade;
      varying float alpha;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        #if FLAKES
          float shape = 1. - smoothstep(0.09,0.5,length(p));
        #else
          float shape = (1. - smoothstep(0.03,0.14,abs(p.x + 0.10 * p.y))) *
                        (1. - smoothstep(0.10,0.5,abs(p.y)));
        #endif
        gl_FragColor = vec4(0.80,0.90,1.,alpha * shape * fade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);
  return {
    update(dt, climate, indoor, pixelHeight) {
      const amount = snow ? climate.snow : climate.rain;
      points.visible = !indoor && amount > 0.01 && !!climate.motion && !!settings.particles;
      if (!points.visible) return;
      geometry.setDrawRange(0, Math.round(budget * settings.particles * (snow ? 0.54 : 1) * amount));
      uniforms.shift.value.x += dt * climate.wind * 2.4;
      uniforms.shift.value.y -= dt * (snow ? 1 : 9);
      uniforms.scale.value = pixelHeight * (snow ? 0.025 : 0.085);
      uniforms.fade.value = Math.min(1, amount * 4) * (snow ? 0.87 : 0.46) * (0.65 + 0.35 * climate.daylight);
    },
    dispose() { scene.remove(points); geometry.dispose(); material.dispose(); },
  };
}
