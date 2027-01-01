import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../walkabout/vendor/three.mjs';
import { builder } from '../walkabout/build.mjs';
import { palette } from '../walkabout/materials.mjs';
import { createPhysics } from '../walkabout/physics.mjs';
import { board, manor, shop, pavilion } from '../walkabout/attractions/index.mjs';
import { squareAt, squareSize } from '../walkabout/attractions/board.mjs';

function visit(build, rotation=0) {
  const scene = new THREE.Scene();
  const physics = createPhysics();
  const doors = [], animations = [];
  const b = builder({scene, physics, doors, materials:palette('medium'), quality:'medium', animations},
    {id:build.name, rotation});
  build(b);
  b.finish();
  const world = (x,z) => ({
    x:x*Math.cos(rotation)+z*Math.sin(rotation),
    z:z*Math.cos(rotation)-x*Math.sin(rotation), y:0
  });
  function along(x1,z1,x2,z2) {
    const visitor=world(x1,z1), target=world(x2,z2);
    const n=Math.ceil(Math.hypot(x1-x2,z1-z2)/.06);
    const dx=(target.x-visitor.x)/n, dz=(target.z-visitor.z)/n;
    for(let i=0;i<n;i++) {
      physics.move(visitor,dx,dz,1/30);
      for(const door of doors) {
        const open=door.update(1/30,visitor,false);
        if(Math.hypot(door.x-visitor.x,door.z-visitor.z)<.4) assert.equal(open,1);
      }
    }
    assert.ok(Math.hypot(target.x-visitor.x,target.z-visitor.z)<.001,
      build.name+' blocked between '+[x1,z1]+' and '+[x2,z2]);
  }
  return {scene, physics, doors, along, world, animations};
}

for(const [build,front,rotation] of [[manor,9,0],[shop,7,Math.PI/2],[pavilion,8,-Math.PI/2]]) {
  test(build.name+' opens on approach and leaves a clear return route',()=>{
    const {doors,along,scene,world}=visit(build,rotation);
    assert.equal(doors.length,1);
    const door=doors[0];
    assert.equal(door.update(1,world(0,front+5),false),0);
    along(0,front+5,0,0);
    along(0,0,0,front+5);
    assert.equal(door.update(1,world(0,front+5),false),0);
    // Check rendered geometry too. A misplaced decorative sill can pass a
    // collision test while still looking like a wall across the doorway.
    assert.equal(door.update(.01,world(0,front),true),1);
    scene.updateMatrixWorld(true);
    for (const y of [.28,1.35,1.87]) {
      const from=world(0,front+2), towards=world(0,-1);
      const ray=new THREE.Raycaster(new THREE.Vector3(from.x,y,from.z),
        new THREE.Vector3(towards.x,0,towards.z),0,4);
      assert.equal(ray.intersectObjects(scene.children,true).length,0,'clear threshold at '+y+' m');
    }
  });
}

test('Wrenfield Hall has a step-free round trip to every ground-floor room',()=>{
  const {along,physics}=visit(manor);
  for(const x of [-13,-7,7,13]) for(const z of [-3.7,3.7]) {
    along(0,0,x,0);
    along(x,0,x,z);
    along(x,z,x,0);
    along(x,0,0,0);
  }
  for(const [x,z] of [[2.2,-4],[16,0],[-7,9],[-13,-6],[7,5.72],[-9.53,5.17],[10,3]]) {
    assert.ok(physics.blocked(x,z),'solid wall, stair rail or furnishing at '+[x,z]);
  }
});

test('stair carpet climbs smoothly to both upper galleries without crossing the rails',()=>{
  const {along,physics}=visit(manor);
  const p={x:0,y:0,z:0};
  for(const dir of [-1,1]) {
    for(let i=0;i<161;i++){
      const last=p.y;
      physics.move(p,0,dir*.05,.02);
      assert.ok(Math.abs(p.y-last)<.06);
    }
    if(dir===-1) {
      assert.ok(Math.abs(p.y-4.1)<.01);
      for(const x of [-3.1,3.1]) {
        along(0,-8.05,x,-8.05);
        along(x,-8.05,x,-1.73);
        assert.equal(physics.ground(x,-1.73),4.1);
        assert.ok(physics.blocked(x,-1.09));
      }
    }
  }
  assert.equal(p.y,0);
});

test('Shop aisles lead around displays and the pavilion gallery stays clear',()=>{
  const grocer=visit(shop), gallery=visit(pavilion);
  for(const side of [-1,1]) {
    for(const z of [2.7,-1.05,-4.44]) grocer.along(0,z,side*7.06,z);
    grocer.along(side*7.06,2.7,side*7.06,-4.44);
    assert.ok(grocer.physics.blocked(side*4.4,.78));
    gallery.along(0,0,0,-6.27);
    gallery.along(0,-6.27,side*7,-6.27);
    assert.ok(gallery.physics.blocked(side*4.6,0));
  }
  assert.ok(grocer.physics.blocked(4.7,4.96));
});

test('Garden board has all 100 serpentine numbers, an uninterrupted walk and four open sides',()=>{
  const {along,physics}=visit(board,Math.PI);
  const centre=i=>(i-4.5)*squareSize;
  const numbers=[];
  for(let row=0;row<10;row++) {
    for(let i=0;i<10;i++) {
      const col=row%2 ? 9-i : i;
      numbers.push(squareAt(row,col));
      assert.equal(physics.blocked(-centre(col),centre(row)),false);
    }
    along(-11,-centre(row),11,-centre(row));
    along(centre(row),-11,centre(row),11);
  }
  assert.deepEqual(numbers,Array.from({length:100},(_,i)=>i+1));
  along(0,14,0,-14);
  along(-14,0,14,0);
  assert.equal(physics.props.length,2);
});

test('indoor details are culled at distance and visible before entering',()=>{
  for(const build of [shop,manor,pavilion]) {
    const {scene,animations}=visit(build);
    const group = scene.getObjectByName('Interior detail');
    const visibleAt=z=>{
      for(const update of animations) update(0,{}, {x:0,z});
      return group.visible;
    };
    assert.ok(group.children.length>0);
    assert.equal(visibleAt(55),false);
    assert.equal(visibleAt(16),true);
  }
});
