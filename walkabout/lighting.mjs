import * as THREE from './vendor/three.mjs';

const colour = hex => new THREE.Color(hex);
const palette = {
  horizon: colour('#c0dded'), night: colour('#40527a'), haze: colour('#bfc7ca'),
  evening: colour('#f89e6a'), sunlight: colour('#fff1cf'), moon: colour('#c7d9ff'),
  amber: colour('#ff9958'), sky: colour('#dfedff'), ground: colour('#f8dbbb'),
  blue: colour('#afc9ef'), granite: colour('#a7a7be'),
};

// Render the lantern glass halo and its warm pool on level paving together.
// A single additive pass avoids a dynamic light per lamp on modest GPUs.
function streetLights(scene, positions) {
  const centres = [], offsets = [];
  for (const [x, y, z] of positions) {
    for (const bulb of [0, 1]) {
      for (const [u, v] of [[-1,-1], [1,-1], [1,1], [-1,-1], [1,1], [-1,1]]) {
        centres.push(x, bulb ? y : 0.047, z);
        offsets.push(u, v, bulb);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(centres, 3));
  geometry.setAttribute('offset', new THREE.Float32BufferAttribute(offsets, 3));
  const uniforms = { distanceLimit: { value: 0 }, brightness: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms,
    vertexShader: `
      attribute vec3 offset;
      uniform float distanceLimit;
      varying vec2 p;
      varying float fade;
      void main() {
        p = offset.xy;
        vec4 centre = viewMatrix * vec4(position,1.);
        fade = 1. - smoothstep(distanceLimit * .45,distanceLimit,length(centre.xyz));
        if (offset.z > .5) centre.xy += p * 1.12;
        else centre += viewMatrix * vec4(p.x,0.,-p.y,0.) * 3.8;
        gl_Position = projectionMatrix * centre;
      }
    `,
    fragmentShader: `
      uniform float brightness;
      varying vec2 p;
      varying float fade;
      void main() {
        float falloff = max(0.,1. - length(p));
        gl_FragColor = vec4(1.,.49,.13,brightness * fade * falloff * falloff);
        #include <colorspace_fragment>
      }
    `,
  });
  const lights = new THREE.Mesh(geometry, material);
  lights.frustumCulled = false;
  scene.add(lights);
  return {
    update(day, far) {
      lights.visible = day < 0.99;
      uniforms.brightness.value = 0.42 * (1 - day);
      uniforms.distanceLimit.value = far;
    },
    dispose() { scene.remove(lights); material.dispose(); geometry.dispose(); },
  };
}

export function createLighting(scene, settings) {
  const fill = new THREE.HemisphereLight();
  const key = new THREE.DirectionalLight();
  const oldFog = scene.fog;
  const fog = scene.fog = new THREE.Fog(palette.horizon, 25, settings.distance);
  scene.add(fill, key, key.target);
  const high = settings.shadows === 'high';
  key.castShadow = settings.shadows !== 'off' && settings.quality !== 'low';
  const extent = high ? 35 : 24;
  const shadow = key.shadow;
  Object.assign(shadow.camera, { left: -extent, right: extent, bottom: -extent, top: extent, near: 1, far: 150 });
  shadow.camera.updateProjectionMatrix();
  shadow.mapSize.setScalar(high ? 2048 : 1024);
  shadow.normalBias = 0.035;
  shadow.bias = -0.00016;
  shadow.radius = 2;
  shadow.autoUpdate = false;
  shadow.needsUpdate = true;
  let sinceShadow = 0, lamps;

  return {
    update(dt, player, climate) {
      const { daylight, dusk, sunX, sunY, sunZ, cloud, mist } = climate;
      const grey = settings.fixedLight ? 0 : Math.min(1, cloud * cloud + 0.44 * mist);
      // Match the brightest part of the sky without sacrificing legibility indoors.
      fill.color.copy(palette.blue).lerp(palette.sky, daylight);
      fill.groundColor.copy(palette.granite).lerp(palette.ground, daylight);
      fill.intensity = 1.24 + daylight * (0.56 + 0.46 * grey);

      // Share a single shadow map between daylight and moonlight. Fade the
      // directional source at the horizon before changing to the opposite disc.
      const dir = sunY >= 0 ? 1 : -1;
      const gain = Math.min(1, Math.abs(sunY) * 3.5);
      key.color.copy(dir > 0 ? palette.sunlight : palette.moon);
      if (dir > 0) key.color.lerp(palette.amber, dusk);
      key.intensity = (dir > 0 ? 2.58 : 0.73) * (1 - 0.87 * grey) * gain;

      // Step the shadow volume in world units, independent of camera rotation.
      // Reuse the depth pass between updates while foliage and doors move.
      sinceShadow += dt;
      const x = Math.round(player.x / 4) * 4, z = Math.round(player.z / 4) * 4;
      if (shadow.needsUpdate || x !== key.target.position.x || z !== key.target.position.z ||
          sinceShadow > (high ? 0.085 : 0.18)) {
        key.target.position.set(x, 0, z);
        key.position.set(x + 74 * sunX * dir, Math.max(7, 74 * sunY * dir), z + 74 * sunZ * dir);
        shadow.needsUpdate = true;
        sinceShadow = 0;
      }

      fog.color.copy(palette.night).lerp(palette.horizon, daylight)
        .lerp(palette.evening, dusk * 0.84).lerp(palette.haze, grey * daylight);
      fog.far = THREE.MathUtils.lerp(settings.distance, Math.min(settings.distance, 42), mist);
      fog.near = fog.far * (0.33 - 0.27 * mist);
      if (!lamps && daylight < 0.99) {
        const fixtures = scene.getObjectByName('grounds')?.userData.lamps;
        if (fixtures?.length) lamps = streetLights(scene, fixtures);
      }
      lamps?.update(daylight, fog.far);
    },
    dispose() {
      lamps?.dispose();
      scene.fog = oldFog;
      scene.remove(fill, key, key.target);
      key.dispose();
      fill.dispose();
    },
  };
}
