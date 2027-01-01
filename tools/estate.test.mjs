import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {Scene} from '../walkabout/vendor/three.mjs';
import * as models from '../walkabout/attractions/index.mjs';
import {construct} from '../walkabout/estate.mjs';
import {landmarks,destinations,validate,inside} from '../walkabout/world.mjs';
import {navigatorFor} from '../walkabout/navigation.mjs';
import {locate,walk} from '../walkabout/movement.mjs';
import {defaults} from '../walkabout/settings.mjs';
import {textureFiles} from '../walkabout/materials.mjs';

test('all games have unique non-launching attractions with existing assets',()=>{
  const exists=id=>existsSync(new URL('../slide-and-solve/images/'+id+'.webp',import.meta.url));
  validate(destinations,models,exists);
  for(const name of textureFiles) assert.ok(existsSync(new URL('../walkabout/textures/'+name,import.meta.url)),name);
  assert.deepEqual(destinations.map(s=>s.gameId).sort(),['clue-and-seek','market-basket','rise-roll','slide-and-solve']);
  const extra={...destinations[0],id:'annex',gameId:'future'};
  validate([...destinations,extra],models,exists);
  for(const bad of [{id:'games'},{gameId:'slide-and-solve'},{x:Infinity},{href:'/'},{exterior:'missing'},{loading:{assets:['missing']}}])
    assert.throws(()=>validate([...destinations,{...extra,...bad}],models,exists));
});
test('the real estate has clear instant travel points and a continuous guided route through all sites',()=>{
  const errors=[];
  const {physics}=construct(new Scene(),'medium',e=>errors.push(e));
  assert.deepEqual(errors,[]);
  const p=locate({}),nav=navigatorFor(p,defaults);
  for(const place of landmarks) {
    nav.travel(place); assert.ok(!physics.blocked(p.x,p.z),place.name);
  }
  nav.tour();
  const visited=new Set();
  const rest={forward:0,strafe:0,turn:0,lookX:0,lookY:0};
  for(let i=0;i<24000&&nav.mode;i++) {
    const cmd=nav.guide(1/60);
    walk(p,cmd||rest,1/60,physics,defaults);
    for(const site of destinations) if(inside(p,site)) visited.add(site.id);
  }
  assert.equal(visited.size,4,JSON.stringify({visited:[...visited],p}));
  assert.equal(nav.mode,'');
  assert.ok(Math.hypot(p.x,p.z-10)<.3,JSON.stringify(p));
});
