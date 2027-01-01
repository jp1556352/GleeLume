import * as T from './vendor/three.mjs';

const TAU = 2 * Math.PI;
const vector = (x, y, z) => new T.Vector3(x, y, z);

export function randomStream(seed) {
  return () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
}

// Paint a repeatable spray of leaves or flowers. Each spray is used on crossed
// planes within a canopy, giving it depth without a mesh per leaf or petal.
function spray(kind, size, random) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.scale(size / 256, size / 256);
  const oval = (x, y, width, height, rotation, colour) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.ellipse(x, y, width, height, rotation, 0, TAU);
    ctx.fill();
  };
  if (kind === 'shadow') {
    const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    gradient.addColorStop(0, '#191e12d9');
    gradient.addColorStop(.48, '#1c1f1390');
    gradient.addColorStop(1, '#161a1000');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 256, 256);
  } else if (kind === 'bark') {
    ctx.fillStyle = '#705844';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2300; i++) {
      const x = random()*256, y = random()*300 - 44;
      ctx.strokeStyle = `hsla(30,23%,${14+random()*36}%,.65)`;
      ctx.lineWidth = .4 + random()*2.7;
      ctx.beginPath();
      ctx.moveTo(x,y);
      ctx.quadraticCurveTo(x+random()*7-3, y+13, x+random()*9-4, y+21+random()*33);
      ctx.stroke();
    }
  } else if (kind === 'leaf') {
    for (let n = 0; n < 46; n++) {
      const a = n * 2.4;
      const r = Math.sqrt(random()) * 102;
      const x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r;
      ctx.strokeStyle = '#655644';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(130, 154);
      ctx.lineTo(x, y);
      ctx.stroke();
      for (let leaf = 0; leaf < 10; leaf++) {
        const angle = random() * TAU, dist = random() * 22;
        const light = 27 + random() * 34 + (132 - y) * .1;
        oval(x + dist * Math.cos(angle), y + dist * Math.sin(angle), 6 + random() * 6,
          3.9 + random() * 3, angle, `hsl(${75 + random() * 20}, 42%, ${light}%)`);
      }
    }
  } else {
    const bloom = kind !== 'grass';
    for (let n = 0; n < 92; n++) {
      const x = 19 + 216 * random(), y = 22 + random() * 110 + Math.abs(x - 128) * .54;
      const stem = bloom ? x + (random() - .5) * 46 : x*.78 + 28;
      const colour = `hsl(${74 + random() * 23}, 42%, ${20 + random() * 27}%)`;
      ctx.fillStyle = colour;
      ctx.beginPath();
      const thickness = bloom ? 4 : 1.2 + 2 * random();
      const bend = Math.min(252,Math.max(4,x + 42 * (random()-.5)));
      ctx.moveTo(stem - thickness, 256);
      ctx.quadraticCurveTo(bend-thickness, y + 40, x, y);
      ctx.quadraticCurveTo(bend+thickness, y + 40, stem+thickness, 256);
      ctx.fill();
      if (bloom) {
        oval((x + stem) / 2, y + 45, 6, 19, random() * 2 - 1, colour);
        if (n % 3) continue;
        for (let p = 0; p < 6; p++) {
          const a = TAU * p / 6;
          oval(x + Math.cos(a) * 7, y + Math.sin(a) * 7, 8, 5, a, kind);
        }
        oval(x, y, 4, 4, 0, '#ffe568');
      }
    }
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

// Local trunk and branch meshes can be instanced at different heights. A
// continuous taper and vertex variation break up the silhouettes near paths.
function treeShape(random, low) {
  const wood = [], leaves = [], barkUV = [];
  function branch(start, end, radiusA, radiusB, sides) {
    const axis = end.clone().sub(start).normalize();
    const u = vector(1, 0, 0).cross(axis).normalize(), v = axis.clone().cross(u);
    const ring = (a, radius, pos) => pos.clone().addScaledVector(u, radius * Math.cos(a))
      .addScaledVector(v, radius * Math.sin(a));
    for (let i = 0; i < sides; i++) {
      const a = i * TAU / sides, b = (i + 1) * TAU / sides;
      const A = ring(a, radiusA, start), B = ring(b, radiusA, start);
      const C = ring(b, radiusB, end), D = ring(a, radiusB, end);
      wood.push(A, B, D, B, C, D);
      const left = i/sides, right = (i+1)/sides;
      barkUV.push(left,0, right,0, left,1, right,0, right,1, left,1);
    }
  }
  const root = vector(0, -.11, 0), fork = vector(.06, 2.1, .07);
  branch(root, fork, .26, .15, low ? 6 : 8);
  branch(fork, vector(-.34, 5.6, .14), .16, .08, low ? 4 : 7);
  const branchCount = low ? 7 : 11;
  for (let arm = 0; arm < branchCount; arm++) {
    const index = arm * 10 / (branchCount - 1);
    const a = 2.4 * arm;
    const radius = (1 - index / 14) * (1.8 + random() * .75);
    const start = vector(.06 - .04 * index, 2.08 + index * .28, .08);
    const bend = start.clone().add(vector(.77 * Math.cos(a), .72, .77 * Math.sin(a)));
    const end = vector(radius * Math.cos(a), 3.92 + index * .29 + random() * .75, radius * Math.sin(a));
    if (low) {
      branch(start, end, .118 - index * .004, .034, 4);
    } else {
      branch(start, bend, .116 - index * .004, .068, 5);
      branch(bend, end, .084, .026, 4);
    }
    for (let n = 0; n < (low ? 5 : 8); n++) {
      const rotation = n * 2.4 + a, tip = n % 3 * .55 - .28;
      const centre = end.clone().add(vector(.61 * Math.sin(rotation), random() - .45, .61 * Math.cos(rotation)));
      const u = vector(Math.cos(rotation), 0, -Math.sin(rotation));
      const v = vector(Math.sin(rotation) * Math.sin(tip), Math.cos(tip), Math.cos(rotation) * Math.sin(tip));
      const size = (low ? 1.29 : 1.08) + random() * .46;
      const normal = centre.clone().sub(vector(0, 3.4, 0)).normalize();
      leaves.push({ centre, u, v, normal, size });
    }
  }
  const stem = new T.BufferGeometry();
  stem.setAttribute('position', new T.Float32BufferAttribute(wood.flatMap(p => p.toArray()), 3));
  stem.setAttribute('uv', new T.Float32BufferAttribute(barkUV, 2));
  stem.computeVertexNormals();
  const pos = [], norm = [], uv = [], index = [];
  for (const { centre, u, v, normal, size } of leaves) {
    const i = pos.length / 3;
    index.push(i, i + 1, i + 2, i, i + 2, i + 3);
    for (const [a, b] of [[-1,-1], [1,-1], [1,1], [-1,1]]) {
      pos.push(...centre.clone().addScaledVector(u, a * size).addScaledVector(v, b * size).toArray());
      norm.push(...normal.toArray());
      uv.push((a + 1) / 2, (b + 1) / 2);
    }
  }
  const crown = new T.BufferGeometry();
  crown.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  crown.setAttribute('normal', new T.Float32BufferAttribute(norm, 3));
  crown.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  crown.setIndex(index);
  return { stem, crown };
}

export function nursery(b) {
  const random = randomStream(912034), low = b.quality === 'low';
  const size = low ? 128 : b.quality === 'medium' ? 256 : 512;
  const time = { value: 0 }, wind = { value: 0 };
  b.animate((t, climate) => {
    if (climate.motion) time.value = t;
    wind.value = climate.motion * (.22 + climate.wind * .78);
  });
  const sprays = new Map();
  function material(kind) {
    if (sprays.has(kind)) return sprays.get(kind);
    const map = spray(kind, size, randomStream(1470 + sprays.size));
    const m = kind === 'shadow'
      ? new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: .62 })
      : new T.MeshLambertMaterial({ map, alphaTest: .34, side: T.DoubleSide });
    if (kind !== 'shadow') m.onBeforeCompile = shader => {
      shader.uniforms.gust = wind;
      shader.uniforms.phase = time;
      shader.vertexShader = 'uniform float gust, phase;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float wave = sin(phase * 1.7 + instanceMatrix[3].x * .5 + instanceMatrix[3].z * .8 + position.y * .4);
        transformed.x += gust * wave * max(position.y, 0.) * .043;
        transformed.z += gust * cos(phase + position.x) * max(position.y, 0.) * .022;`
      );
    };
    sprays.set(kind, m);
    return m;
  }

  const groups = new Map();
  const plane = new T.PlaneGeometry(1, 1).translate(0, .5, 0);
  const shadow = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const { stem, crown } = treeShape(random, low);
  const bark = new T.MeshLambertMaterial({ map: spray('bark',size,randomStream(126)) });
  const temp = new T.Object3D();
  function place(geo, mat, x, y, z, width, height, depth, angle, tint = 0xffffff) {
    // Use tighter spatial cells for the undergrowth so the distant grass can be culled.
    const detail = geo === plane;
    const cell = detail ? 26 : 52;
    const key = [geo.id, mat.id, Math.floor(x / cell), Math.floor(z / cell)].join('/');
    if (!groups.has(key)) groups.set(key, { geo, mat, detail, entries: [] });
    temp.position.set(x, y, z);
    temp.rotation.set(0, angle, 0);
    temp.scale.set(width, height, depth);
    temp.updateMatrix();
    groups.get(key).entries.push([temp.matrix.clone(), new T.Color(tint)]);
  }
  function contact(x, z, w, d, y = .006) {
    place(shadow, material('shadow'), x, y, z, w, 1, d, 0);
  }
  function tree(x, z, width = 1, height = width, tint = 0xb6c488, outside = false) {
    const yaw = random() * TAU;
    place(stem, bark, x, 0, z, width, height, width, yaw);
    place(crown, material('leaf'), x, 0, z, width, height, width, yaw, tint);
    if (!outside) {
      contact(x, z, width * 6, width * 6);
      b.solid(x, z, .53 * width, .53 * width);
    }
  }
  function tuft(x, z, w, h, kind = 'grass', y = 0, tint = 0xffffff) {
    const yaw = random() * TAU;
    for (let i = 0; i < 2; i++) place(plane, material(kind), x, y, z, w, h, w, yaw + i * Math.PI / 2, tint);
  }
  function finish() {
    const vegetation = [];
    for (const { geo, mat, detail, entries } of groups.values()) {
      const mesh = new T.InstancedMesh(geo, mat, entries.length);
      entries.forEach(([matrix, tint], i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, tint);
      });
      mesh.receiveShadow = geo !== shadow;
      mesh.castShadow = geo === stem || geo === crown;
      mesh.userData.live = true;
      b.group.add(mesh);
      mesh.computeBoundingSphere();
      vegetation.push({mesh, detail:detail || geo===shadow});
    }
    const cutoff = low ? 20 : b.quality === 'medium' ? 36 : 58;
    b.animate((t, climate, player, range = 160) => {
      for (const {mesh, detail} of vegetation) {
        const { center, radius } = mesh.boundingSphere;
        const distance = detail ? Math.min(cutoff,range) : range;
        mesh.visible = (center.x-player.x)**2 + (center.z-player.z)**2 < (distance+radius)**2;
      }
    });
  }
  return { tree, tuft, contact, finish };
}
