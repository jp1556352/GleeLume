import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../walkabout/vendor/three.mjs';
import { construct } from '../walkabout/estate.mjs';
import { walks } from '../walkabout/grounds.mjs';
import { landmarks } from '../walkabout/world.mjs';

const scene = new T.Scene();
const errors = [];
const { physics, animations } = construct(scene, 'medium', issue => errors.push(issue));

test('outer loops, central paths and glasshouse keep at least a two-metre corridor clear', () => {
  const routes = [
    ...walks,
    [[0,10],[0,5],[5,5],[5,-5],[-5,-5],[-5,5],[0,5]],
    [[0,5],[0,23]], [[0,-5],[0,-24]], [[-5,0],[-23,0]], [[5,0],[22,0]],
    [[-54,-3],[-54,-14]], [[53,11],[53,40]]
  ];
  assert.deepEqual(errors, []);
  for (const { marker } of landmarks) assert.equal(physics.blocked(marker.x, marker.z), false);
  for (const route of routes) for (let j=1;j<route.length;j++) {
    const [x,z]=route[j-1], [u,v]=route[j];
    const yaw = Math.atan2(u-x,v-z);
    const count = Math.ceil(Math.hypot(u-x,v-z)*10);
    for (const offset of [-1,0,1]) for (let i=0;i<=count;i++) {
      const px = x+(u-x)*i/count+offset*Math.cos(yaw);
      const pz = z+(v-z)*i/count-offset*Math.sin(yaw);
      assert.equal(physics.blocked(px,pz),false,'Obstruction at '+px+', '+pz);
    }
  }
});

test('cross the entire bridge both ways with steady footing and solid railings', () => {
  for (const dir of [-1,1]) {
    const walker = { x:53, z:25-14*dir, y:0 };
    for (let n=1;n<=840;n++) {
      physics.move(walker,0,dir/30,1/60);
      const target = .78*Math.max(0,Math.min(1,(12-Math.abs(walker.z-25))/10));
      assert.ok(Math.abs(walker.y-target)<.002,'Unexpected step at '+walker.z);
    }
    assert.ok(Math.abs(walker.z-25-14*dir)<.001);
    const crossing = { x:53, z:25, y:.78 };
    physics.move(crossing,dir*4,0,1/60);
    assert.ok(Math.abs(crossing.x-53)<2);
    assert.equal(physics.surfaceAt(53,25),'wood');
  }
});

test('visitors cannot walk into ponds or the fountain', () => {
  for (const [x,z,r] of [[53,25,14],[46,-30,8],[0,0,2.1]]) {
    const visitor = { x:x+r+1.1, z, y:0 };
    physics.move(visitor,-4,0,1/60);
    assert.ok(visitor.x>=x+r);
  }
});

test('fountain spray animates nearby, rests for reduced motion and culls at distance', () => {
  const spray = scene.getObjectByName('Fountain spray');
  const advance = (time, motion, x) => animations.forEach(fn=>fn(time,{motion,wind:.33},{x,z:5}));
  advance(1,1,0);
  const frame = spray.geometry.attributes.position.array.slice();
  advance(1.3,1,0);
  assert.equal(spray.visible,true);
  assert.notDeepEqual(spray.geometry.attributes.position.array,frame);
  advance(1.6,0,0);
  assert.equal(spray.visible,false);
  advance(1.9,1,75);
  assert.equal(spray.visible,false);
});

test('wind moves foliage only when motion is enabled, with distant patches culled', () => {
  const canopy = scene.getObjectByName('grounds').children.find(mesh=>
    mesh.isInstancedMesh && mesh.castShadow && mesh.material.alphaTest>0);
  const shader = { uniforms:{}, vertexShader:'#include <begin_vertex>' };
  canopy.material.onBeforeCompile(shader);
  const { phase, gust } = shader.uniforms;
  const animate = (t,motion,x,z) => animations.forEach(run=>run(t,{motion,wind:1},{x,z},66));
  animate(2,1,0,10);
  assert.equal(gust.value,1);
  const last = phase.value;
  animate(3,0,0,10);
  assert.equal(gust.value,0);
  assert.equal(phase.value,last);
  const patches = scene.getObjectByName('grounds').children.filter(o=>o.isInstancedMesh && !o.castShadow);
  assert.ok(patches.some(mesh=>mesh.visible));
  assert.ok(patches.some(mesh=>!mesh.visible));
  const previous = patches.map(mesh=>mesh.visible);
  animate(4,1,-50,-25);
  assert.notDeepEqual(patches.map(mesh=>mesh.visible),previous);
  assert.equal(phase.value,4);
});
