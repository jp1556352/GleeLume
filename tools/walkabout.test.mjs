import test from 'node:test';
import assert from 'node:assert/strict';
import {createPhysics, radius} from '../walkabout/physics.mjs';
import {locate,walk} from '../walkabout/movement.mjs';

const settings={speed:2,sensitivity:1,reduced:false};
const rest={forward:0,strafe:0,turn:0,lookX:0,lookY:0};
test('wall sliding, thin walls, rotated boxes, surface, ramp, gravity and boundaries',()=>{
  const w=createPhysics(),p=locate({});
  w.solid(0,7,6,.04);
  w.move(p,1,-6,.05);
  assert.ok(p.z>=7+radius && p.x>.99);
  w.solid(3,7,.1,2,Math.PI/4);
  assert.ok(w.blocked(3.5,7.5));
  w.surface(0,0,20,12,'wood');
  assert.equal(w.surfaceAt(2,3),'wood');
  w.slope(0,0,4,8,1);
  assert.equal(w.ground(0,0),.5);
  assert.equal(w.ground(0,4),1);
  locate(p,{x:0,z:0,y:2,yaw:0});
  w.move(p,0,0,.1);
  assert.ok(p.y<2 && p.y>1);
  w.move(p,0,0,.6);
  assert.equal(p.y,.5);
  w.move(p,-6,0,.1);
  assert.ok(p.x>=-2 && p.y===.5,'guard a sudden drop from the side of the ramp');
  locate(p,{x:-3,z:0,yaw:0});
  w.move(p,-200,0,.1);
  assert.equal(p.x,-81.5);
});
test('inertia, braking, terrain resistance, stable horizon and recovery',()=>{
  const w=createPhysics(),p=locate({}),go={...rest,forward:1};
  walk(p,go,.02,w,settings);
  assert.ok(p.speed>0 && p.speed<1);
  for(let n=0;n<60;n++) walk(p,go,.016,w,settings);
  assert.ok(p.speed>1.7 && p.speed<1.8);
  for(let n=0;n<30;n++) walk(p,rest,.016,w,settings);
  assert.ok(p.speed<.01 && p.pitch===0);
  p.z=NaN; walk(p,rest,.016,w,settings);
  assert.equal(p.z,10);
  p.y=-10; walk(p,rest,.016,w,settings); assert.equal(p.y,0);
});
test('movable props respond to a walking impulse and return to their base',()=>{
  const w=createPhysics(),p=locate({}),mock={copy(){}};
  w.addProp(0,8,1,{position:mock,quaternion:mock});
  for(let i=0;i<60;i++){w.move(p,0,-.04,1/60); w.update(1/60,p);}
  assert.ok(w.props[0].body.position.z<7.7);
  locate(p);
  for(let i=0;i<600;i++) w.update(1/60,p);
  assert.ok(Math.abs(w.props[0].body.position.z-8)<.1);
});
