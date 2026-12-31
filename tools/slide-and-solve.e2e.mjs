import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { createRequire } from 'node:module';
import { slide, solved, isSolved, neighbours } from '../slide-and-solve/engine.mjs';
import { execFileSync } from 'node:child_process';
const require=createRequire(import.meta.url);
const port=18743;
execFileSync(process.execPath,['tools/assemble-site.mjs'],{stdio:'pipe'});
const server=spawn('python',['-m','http.server',String(port),'--bind','127.0.0.1','--directory','_site'],{stdio:'ignore'});
let browser;
let checks=0;
const check=(value,msg)=>{assert.ok(value,msg);checks++;};
const base='http://127.0.0.1:'+port;
try{
 for(let i=0;i<60;i++){try{if((await fetch(base)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const open=async()=>{await page.goto(base+'/slide-and-solve/');await page.locator('#settings').waitFor();};
 await page.goto(base);check(await page.getByRole('link',{name:'Play Slide & Solve'}).count()===1,'Hub link');
 await page.getByRole('link',{name:'Play Slide & Solve'}).click();check(await page.title()==='Slide & Solve | GleeLume','Hub link loads');
 const axe=async()=>{await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});const r=await page.evaluate(async()=>await window.axe.run());assert.deepEqual(r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),[]);checks++;};
 await axe();
 for(const n of [2,3,4,5])for(const t of ['photo','numbers','illustration']){
   await open();await page.selectOption('#size',String(n));await page.selectOption('#type',t);await page.getByRole('button',{name:'Start puzzle'}).click();
   check(await page.locator('#board .tile').count()===n*n,'grid size');
   check(await page.locator('#board .empty').count()===1,'one blank');
   check(await page.locator('#timer-wrap').isHidden(),'untimed');
   await page.getByRole('button',{name:'Show completed puzzle'}).click();check(await page.locator('#preview .tile').count()===n*n,'preview');
   if(t!=='numbers')check(await page.locator('#board .picture').first().evaluate(el=>getComputedStyle(el).backgroundImage.includes('.webp')),'image tiles');
   const invalid=page.locator('#board .tile[aria-disabled=true]:not(.empty)').first();if(await invalid.count())await invalid.evaluate(e=>e.click());check(await page.locator('#moves').textContent()==='0','invalid not counted');
   await page.locator('#board .tile[data-movable=true]').first().click();check(await page.locator('#moves').textContent()==='1','one valid move');
 }
 await axe();
 async function values(){return page.locator('#board .tile').evaluateAll(els=>els.map(e=>e.classList.contains('empty')?0:Number(e.textContent)));}
 function pathToGoal(start){const seen=new Set([start.join()]),queue=[[start,[]]];while(queue.length){const [b,p]=queue.shift();if(isSolved(b))return p;for(const i of neighbours(b.indexOf(0),2)){const next=slide(b,i,2),key=next.join();if(!seen.has(key)){seen.add(key);queue.push([next,[...p,i]]);}}}throw new Error('no path');}
 for(const criterion of ['completion','moves','time']){
  await open();await page.selectOption('#size','2');await page.selectOption('#type','numbers');await page.selectOption('#mode','competitive');await page.selectOption('#criterion',criterion);await page.getByRole('button',{name:'Start puzzle'}).click();
  const initial=await values();check(await page.locator('#timer-wrap').isVisible()===(criterion==='time'),'timer condition');
  const path=pathToGoal(initial);for(const i of path) await page.locator('#board .tile').nth(i).click();
  check(await page.locator('#finish-title').textContent()==='Well done, Team 1!','first finish');
  await page.getByRole('button',{name:'Next team'}).click();assert.deepEqual(await values(),initial);checks++;
  for(const i of path)await page.locator('#board .tile').nth(i).click();
  check(await page.locator('#finish-title').textContent()==='All teams have finished!','final finish');
  check(await page.locator('#summary li').count()===2,'both results');if(criterion==='moves')check(await page.getByText(/Winner/).count()===2,'equal moves share win');
 }
 await open();await page.selectOption('#size','2');await page.selectOption('#type','numbers');await page.getByRole('button',{name:'Start puzzle'}).click();
 for(const i of pathToGoal(await values()))await page.locator('#board .tile').nth(i).click();
 check(await page.locator('#finish-title').textContent()==='Puzzle solved together!','cooperative finish');
 await page.getByRole('button',{name:'New puzzle'}).click();check(await page.locator('#moves').textContent()==='0','new puzzle');
 for(const [width,height] of [[1280,720],[1920,1080],[375,812]]){
  await page.setViewportSize({width,height});await open();await page.selectOption('#size','5');await page.getByRole('button',{name:'Start puzzle'}).click();await page.getByRole('button',{name:'Show completed puzzle'}).click();const dims=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth,smallest:Math.min(...[...document.querySelectorAll('#board .tile')].map(t=>t.getBoundingClientRect().width))}));check(dims.scroll<=dims.width,'no horizontal overflow '+width);check(dims.smallest>=44,'touch targets '+width);
 }
 assert.deepEqual(errors,[]);checks++;console.log('Slide & Solve browser checks passed:',checks);
}finally{await browser?.close();server.kill();}
