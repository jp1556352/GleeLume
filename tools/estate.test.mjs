import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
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
  const hub=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const collection=[...hub.matchAll(/<div class="game-actions">\s*<a[^>]+href="([^"]+)"/g)]
    .map(match=>match[1].replace(/\/$/,'').toLowerCase().replaceAll('_','-'))
    .filter(id=>id!=='walkabout');
  assert.ok(collection.length>=4);
  assert.deepEqual(destinations.map(s=>s.gameId).sort(),collection.sort());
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
  for(let i=0;i<36000&&nav.mode;i++) {
    const cmd=nav.guide(1/60);
    walk(p,cmd||rest,1/60,physics,defaults);
    for(const site of destinations) if(inside(p,site)) visited.add(site.id);
  }
  assert.equal(visited.size,destinations.length,JSON.stringify({visited:[...visited],p}));
  assert.equal(nav.mode,'');
  assert.ok(Math.hypot(p.x,p.z-10)<.3,JSON.stringify(p));
});

test('phone steps cover each estate path and wait for more input at partial progress',()=>{
  const {physics}=construct(new Scene(),'low');
  const rest={forward:0,strafe:0,turn:0,lookX:0,lookY:0};
  for(const settings of [{...defaults,speed:.65,reduced:true},{...defaults,speed:3.5}]) {
    const p=locate({}),nav=navigatorFor(p,settings);
    const advance=seconds=>{
      for(let i=0;i<seconds*60;i++) walk(p,nav.guide(1/60)||rest,1/60,physics,settings);
    };
    for(const site of destinations) {
      nav.phone(site,0);
      advance(2);
      assert.equal(p.z,10);
      nav.phone(site,10);
      advance(30);
      assert.equal(nav.mode,'phone');
      const at=[p.x,p.z];
      assert.ok(Math.hypot(p.x,p.z-10)>2,site.id);
      advance(2);
      assert.ok(Math.hypot(p.x-at[0],p.z-at[1])<.01);
      nav.phone(site,site.steps);
      advance(150);
      assert.equal(nav.mode,'');
      assert.ok(inside(p,site),JSON.stringify({site:site.id,p}));
      const end=site.path.at(-1);
      assert.ok(Math.hypot(p.x-end.x,p.z-end.z)<.18,site.name);
    }
    nav.tour();
    // Allow the full estate loop at the slowest pace, including turns and stops.
    advance(900);
    assert.equal(nav.mode,'');
    assert.ok(Math.hypot(p.x,p.z-10)<.3,JSON.stringify(p));
  }
});

test('game QR links resolve within the deployed project and reject unknown paths',async()=>{
  const {games,gameUrl}=await import('../walkabout/game-qr.mjs');
  const base='https://example.github.io/GleeLume/';
  assert.equal(games.length,5);
  for(const game of games) assert.equal(gameUrl(game.path,base),base+game.path);
  assert.throws(()=>gameUrl('https://example.org/',base));
});
