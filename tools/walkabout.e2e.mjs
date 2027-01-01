import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {createApp} from '../server/src/server.mjs';
import axe from 'axe-core';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';

const output=join(import.meta.dirname,'artifacts','walkabout');
mkdirSync(output,{recursive:true});
const app=createApp();
const {port}=await app.listen(0,'127.0.0.1');
const origin='http://127.0.0.1:'+port;
const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||process.env.EDGE_PATH||
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
const errors=[],issues=[];
let scans=0;
const watch=page=>{
  page.setDefaultTimeout(15000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text());});
  page.on('response',r=>{if(r.status()>=400) errors.push(r.url()+' '+r.status());});
};
async function audit(page,title) {
  await page.evaluate(axe.source);
  const violations=await page.evaluate(async()=> (await window.axe.run(document,{runOnly:{type:'tag',
    values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})).violations.map(v=>[v.id,v.nodes.map(n=>n.target)]));
  if(violations.length) issues.push({title,violations});
  scans++;
}
async function shot(page,name) {
  await page.screenshot({path:join(output,name+'.jpg'),quality:91});
}
try {
  const host=await browser.newPage({viewport:{width:1366,height:768}});
  watch(host);
  const click=id=>host.locator('#'+id).click();
  const map=async()=>{
    await click('mapButton');
    return host.locator('#here').getAttribute('transform');
  };
  const choose=async id=>host.locator('[data-place="'+id+'"]').click();
  const hold=async (key,ms)=>{
    await host.keyboard.down(key);await host.waitForTimeout(ms);await host.keyboard.up(key);
  };
  await host.goto(origin+'/walkabout/');
  await host.locator('#hud').waitFor();
  await host.waitForLoadState('networkidle');
  await shot(host,'courtyard');
  assert.equal(await host.locator('a:not([href="../"])').count(),0);
  await audit(host,'Walk');
  const start=await map();
  await audit(host,'Map');
  await shot(host,'map');
  await click('close');
  await hold('ArrowUp',600);
  const moved=await map();
  assert.notEqual(start,moved);
  await click('close');
  await host.mouse.move(500,350);await host.mouse.down();
  await host.mouse.move(680,290,{steps:8});await host.mouse.up();
  await host.waitForTimeout(200);
  const turned=await map();
  assert.notEqual(turned.split('rotate')[1],moved.split('rotate')[1]);
  await click('close');
  await host.keyboard.press('Escape');
  await host.locator('#pausePage').waitFor();
  await audit(host,'Pause');
  await click('reset');
  assert.equal(await map(),start);
  await choose('home');
  await click('tour');
  await host.locator('#tour.active').waitFor();
  await host.waitForTimeout(850);
  await click('pause');
  await click('resume');
  await hold('a',200);
  await host.locator('#tour.active').waitFor({state:'hidden'});
  assert.notEqual(await map(),start);
  await choose('home');
  console.log('Keyboard, mouse, map, reset, interruptible guided walk and pause OK');
  await click('sound');
  assert.equal(await host.locator('#sound').getAttribute('aria-label'),'Mute sound');
  await click('sound');
  await click('full');
  await host.waitForFunction(()=>!!document.fullscreenElement);
  await click('full');
  await host.waitForFunction(()=>!document.fullscreenElement);
  await click('settingsButton');
  const section=text=>host.locator('summary').filter({hasText:text}).click();
  await section('Walking');
  await host.locator('#opt-reduced').check();
  await host.locator('#opt-speed').focus();
  await host.keyboard.press('End');
  await audit(host,'Comfort');
  await shot(host,'settings');
  await section('Weather');
  await host.selectOption('#opt-weather','snow');
  await section('Time and light');
  await host.locator('#opt-hour').focus();await host.keyboard.press('Home');
  await section('Picture');
  await host.selectOption('#opt-quality','low');
  await click('apply');
  await host.waitForTimeout(1800);
  await shot(host,'night-snow');
  await host.reload();
  await host.locator('#hud').waitFor();
  assert.equal(await host.inputValue('#opt-weather'),'snow');
  assert.equal(await host.inputValue('#opt-speed'),'3.5');
  assert.equal(await host.inputValue('#opt-hour'),'0');
  assert.equal(await host.isChecked('#opt-reduced'),true);
  await click('settingsButton');
  await click('restore');
  await section('Picture');
  await host.selectOption('#opt-quality','high');
  await click('apply');
  await host.waitForTimeout(1700);
  await shot(host,'high');
  await click('settingsButton');
  await click('restore');
  await section('Walking');
  await host.locator('#opt-speed').focus();await host.keyboard.press('End');
  await click('apply');
  console.log('Audio toggle, fullscreen, preferences, presets and reset OK');
  for(const [id,duration] of [['mansion',4350],['shop',2600],['games',2550],['puzzle',3300]]) {
    await map();await choose(id);
    await host.waitForTimeout(350);
    await shot(host,id);
    await hold('w',duration);
    await shot(host,id+'-inside');
    assert.equal(host.url(),origin+'/walkabout/');
  }
  await click('pause');
  await click('phoneOpen');
  await host.locator('#qr svg').waitFor();
  const url=await host.locator('#link').textContent();
  assert.match(url,/#join=[A-Za-z0-9_-]{32}$/);
  const phone=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  watch(phone);
  await phone.goto(url.replace(/^http:\/\/[^/]+/,origin));
  await phone.getByText(/Connected to the game screen|Connected\. Choose a place/).waitFor();
  await phone.locator('[data-place=shop]').click();
  await audit(phone,'Paired phone');
  await click('close');
  for(let i=0;i<4;i++) await phone.locator('#testTen').click();
  await phone.getByText(/Path complete/).waitFor();
  await host.locator('#tour.active').waitFor();
  await host.waitForTimeout(1000);
  await click('tour');
  await phone.close();
  await host.setViewportSize({width:2560,height:1080});
  await shot(host,'ultrawide');
  await host.close();
  console.log('Attractions, paired phone step input and ultrawide OK');
  const mobile=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  watch(mobile);
  await mobile.goto(origin+'/walkabout/');
  await mobile.locator('#pad').waitFor();
  assert.ok(await mobile.isChecked('#opt-reduced'));
  const cdp=await mobile.context().newCDPSession(mobile);
  const pad=await mobile.locator('[data-key=ArrowUp]').boundingBox();
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:pad.x+20,y:pad.y+20}]});
  await mobile.waitForTimeout(800);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await mobile.tap('#mapButton');
  assert.notEqual(await mobile.locator('#here').getAttribute('transform'),start);
  await shot(mobile,'mobile-map');
  await mobile.tap('#close');
  for(const [width,height] of [[390,844],[320,640],[844,390],[1024,768]]) {
    await mobile.setViewportSize({width,height});
    await mobile.waitForTimeout(220);
    await shot(mobile,'touch-'+width);
    assert.deepEqual(await mobile.evaluate(()=>[...document.querySelectorAll('#hud button')].filter(b=>{
      const r=b.getBoundingClientRect();return r.width&&(r.left<0||r.right>innerWidth||r.top<0||r.bottom>innerHeight);
    }).map(b=>b.outerHTML)),[]);
  }
  await audit(mobile,'Touch');
  await mobile.close();
  const fallback=await browser.newPage();
  await fallback.addInitScript(()=>HTMLCanvasElement.prototype.getContext=()=>null);
  await fallback.goto(origin+'/walkabout/');
  await fallback.getByText(/needs WebGL 2/).waitFor();
  await fallback.getByRole('link',{name:'Return to GleeLume'}).click();
  for(const path of ['clue-and-seek/','Rise_and_Roll','slide-and-solve/','market-basket/','walkabout/'])
    assert.ok(await fallback.locator('a[href="'+path+'"]').count()>0);
  console.log('Touch, reduced motion, small phone, tablet, WebGL fallback and hub OK');
  assert.deepEqual(errors,[]);
  assert.deepEqual(issues,[]);
  console.log(scans,'axe scans passed. No console, page or HTTP errors.');
}finally{
  if(errors.length||issues.length)console.log(JSON.stringify({errors,issues}).slice(0,5000));
  await browser.close();await app.close();
}
