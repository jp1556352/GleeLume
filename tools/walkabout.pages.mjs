// Smoke-test the assembled project subpath without WebSockets or a rewrite server.
// node tools/walkabout.pages.mjs chromium [firefox webkit]
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, firefox, webkit } from 'playwright-core';

const site=path.resolve(import.meta.dirname,'../_site');
const root='/GleeLume/';
const mime={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css',
  '.webp':'image/webp','.woff2':'font/woff2','.jpg':'image/jpeg','.ico':'image/x-icon'};
const server=createServer((req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  let file=path.resolve(site,pathname.slice(root.length));
  if(!pathname.startsWith(root) || !(file+path.sep).startsWith(site+path.sep) || !fs.existsSync(file)) {
    console.warn('Missing asset',pathname);res.writeHead(404).end();return;
  }
  if(fs.statSync(file).isDirectory()) file=path.join(file,'index.html');
  res.setHeader('content-type',mime[path.extname(file)]||'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const url='http://127.0.0.1:'+server.address().port+root;
const engines={chromium,firefox,webkit};
for(const name of (process.argv.length>2?process.argv.slice(2):['chromium'])){
  let browser;
  try{
    const options=name==='chromium'?{executablePath:process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'}:{};
    browser=await engines[name].launch({headless:true,...options});
    const p=await browser.newPage({viewport:{width:1080,height:720}});
    p.setDefaultTimeout(18000);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',e=>{if(e.type()==='error') errors.push(e.text().slice(0,240));});
    p.on('websocket',()=>errors.push('unrequested socket'));
    p.on('response',res=>{if(res.status()>=400) errors.push(res.url());});
    await p.goto(url);
    await p.click('a[href="walkabout/"]');
    await p.waitForURL(url+'walkabout/');
    await p.waitForFunction(()=>document.querySelector('#hud')?.hidden===false||document.querySelector('#loadingText')?.textContent.startsWith('This browser'));
    const supported=await p.isVisible('#hud');
    if(supported) {
      await p.click('#mapButton');
      await p.click('[data-place=shop]');
      await p.waitForFunction(()=>document.querySelector('#location')?.textContent==='Village shop');
      await p.keyboard.down('ArrowUp');await p.waitForTimeout(700);await p.keyboard.up('ArrowUp');
      await p.click('#mapButton');
      const position=await p.locator('#here').getAttribute('transform');
      assert.ok(parseFloat(position.slice(10)) < -18,position);
      await p.click('#close');
      await p.click('#settingsButton');
      await p.locator('summary').filter({hasText:'Weather'}).click();
      await p.selectOption('#opt-weather','rain');
      await p.click('#apply');
      await p.waitForTimeout(800);
      await p.click('#pause');
      await p.click('#pausePage a');
    } else {
      const reason=await p.innerText('#loadingText');
      assert.match(reason,/WebGL 2/);
      await p.click('#loading a');
    }
    await p.waitForURL(url);
    assert.equal(p.url(),url);
    await p.click('a[href="market-basket/"]');
    await p.waitForURL(url+'market-basket/');
    for(let i=0;i<6;i++) await p.click('#advance');
    await p.locator('#summary').waitFor();
    await p.click('#replay');await p.locator('#game').waitFor();
    console.log(name,browser.version(),supported?'3D, map, movement and weather':'WebGL fallback only','+ hub return and Market Basket cycle',errors);
    assert.deepEqual(errors,[]);
  }catch(err){
    console.error(name,err);process.exitCode=1;
  }finally{await browser?.close();}
}
server.close();
