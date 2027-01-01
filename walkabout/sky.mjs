import * as THREE from './vendor/three.mjs';

// A tileable, locally generated field shared by both cloud layers. Fine
// detail is mipmapped, so the horizon costs two filtered samples per pixel.
function cloudMap() {
  const n = 256, field = new Float32Array(n * n);
  let seed = 3241;
  const smooth = t => t * t * (3 - 2 * t);
  for (let width = 4, weight = 0.46; width <= n; width *= 2, weight *= 0.55) {
    const grid = Float32Array.from({ length: width ** 2 }, () => (seed = seed * 16807 % 2147483647) / 2147483647);
    for (let y = 0; y < n; y++) {
      const v = y * width / n, row = Math.floor(v), ty = smooth(v - row);
      const a = width * row, b = width * ((row + 1) % width);
      for (let x = 0; x < n; x++) {
        const u = x * width / n, i = Math.floor(u), j = (i + 1) % width, tx = smooth(u - i);
        field[y * n + x] += weight * (
          (1 - ty) * ((1 - tx) * grid[a + i] + tx * grid[a + j]) +
          ty * ((1 - tx) * grid[b + i] + tx * grid[b + j]));
      }
    }
  }
  const texture = new THREE.DataTexture(Uint8Array.from(field, n => Math.min(255, 255 * n)), n, n, THREE.RedFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export function createSky(scene) {
  const uniforms = {
    field: { value: cloudMap() }, offset: { value: 0 }, sun: { value: new THREE.Vector3() },
    day: { value: 1 }, dusk: { value: 0 }, cover: { value: 0 }, horizon: { value: scene.fog.color },
  };
  const geometry = new THREE.SphereGeometry(1, 32, 16);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms,
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
        gl_Position = clip.xyww;
      }
    `,
    fragmentShader: `
      varying vec3 direction;
      uniform sampler2D field;
      uniform vec3 sun, horizon;
      uniform float day, dusk, cover, offset;
      float hash(vec2 p) {
        vec3 a = fract(vec3(p.xyx) * vec3(.1031, .11369, .13787));
        a += dot(a, a.yzx + 19.19);
        return fract((a.x + a.y) * a.z);
      }
      void main() {
        vec3 ray = normalize(direction);
        float h = max(ray.y, 0.);
        float aim = dot(ray,sun);
        vec3 zenith = mix(vec3(.004,.010,.045),vec3(.026,.235,.79),day);
        zenith = mix(zenith,vec3(.43,.51,.60) * (.12 + .88 * day),cover * cover);
        vec3 sky = mix(horizon,zenith,pow(h,.24));
        // Warm belt on the sunward horizon; soft aureole and a small solar disc.
        float s = max(aim,0.);
        sky += vec3(.90,.25,.06) * dusk * pow(s,5.) * (1. - h);
        sky += (vec3(1.,.88,.67) - vec3(0.,.33,.5)*dusk) *
               day * (.4 * pow(s,8.) + .75 * pow(s,120.) + 3.2 * smoothstep(.99960,.99978,s));
        if (day < .99) {
          vec2 stars = ray.xz / (1. + h) * 185.;
          float star = hash(floor(stars));
          float radius = 1. - smoothstep(.02,.23,length(fract(stars) - .5));
          sky += vec3(.83,.89,1.) * smoothstep(.973,1.,star) * radius * (1.-day) * smoothstep(.02,.28,h);
          float moon = max(0.,-aim);
          float crater = texture2D(field,(ray.xy+sun.xy)*10.).r;
          sky += vec3(.79,.87,1.) * (1.-day) * (.13*pow(moon,140.) +
                 (1. + crater) * smoothstep(.99942,.99960,moon));
        }
        vec2 uv = ray.xz * .34 / (h + .15);
        float density = .77 * texture2D(field,uv + vec2(offset,.4)).r +
                        .23 * texture2D(field,uv * 3.7 + vec2(offset * 2.6,.1)).r;
        float threshold = .67 - cover * .49;
        float mask = smoothstep(threshold - .045,threshold + .08,density);
        vec3 base = mix(vec3(.03,.045,.08),vec3(.54,.64,.80),day);
        vec3 edge = mix(vec3(.11,.12,.14),vec3(1.8,1.93,2.),day);
        vec3 cloud = mix(edge,base,smoothstep(threshold,threshold + .16,density));
        cloud *= 1. - .39 * cover * cover;
        cloud += vec3(1.,.33,.07) * dusk * (.4 + pow(s,3.));
        sky = mix(sky,cloud,mask);
        gl_FragColor = vec4(mix(horizon,sky,smoothstep(0.,.13,h)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new THREE.Mesh(geometry, material);
  dome.frustumCulled = false;
  dome.renderOrder = 100;
  scene.add(dome);
  return {
    update(dt, climate) {
      uniforms.day.value = climate.daylight;
      uniforms.dusk.value = climate.dusk;
      uniforms.sun.value.set(climate.sunX, climate.sunY, climate.sunZ);
      uniforms.cover.value = Math.min(1, climate.cloud + climate.mist * 0.42);
      uniforms.offset.value -= dt * climate.motion * (0.00085 + climate.wind * 0.005);
    },
    dispose() { scene.remove(dome); uniforms.field.value.dispose(); material.dispose(); geometry.dispose(); },
  };
}
