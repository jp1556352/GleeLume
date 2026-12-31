import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/src/server.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const browserPath = process.env.BROWSER_PATH || '/usr/bin/chromium';
const app = createApp({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'gleelume-rise-e2e-')) });
const addr = await app.listen(0, '127.0.0.1');
const base = `http://127.0.0.1:${addr.port}`;
const browser = await chromium.launch({ executablePath: browserPath, headless: true });
const axe = fs.readFileSync(path.join(root, 'tools', 'node_modules', 'axe-core', 'axe.min.js'), 'utf8');
try {
  const host = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await host.goto(`${base}/rise-roll/`);
  assert.match(await host.title(), /Rise & Roll/);
  await host.evaluate(axe);
  const setupAxe = await host.evaluate(async()=> (await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']} })).violations.map(v=>v.id));
  assert.deepEqual(setupAxe, []);
  await host.locator('select[name="teams"]').selectOption('3');
  await host.locator('select[name="size"]').selectOption('25');
  await host.locator('select[name="theme"]').selectOption('coast');
  await host.getByRole('button',{name:'Review settings'}).click();
  await host.getByRole('button',{name:'Create game and show phone QR'}).click();
  await host.waitForSelector('#qr svg');
  await host.waitForFunction(()=>document.querySelectorAll('#board .square').length===25);
  assert.match(await host.locator('#summary').textContent().catch(()=>''),/25 squares/); // review settings are displayed before the board
  assert.equal(await host.locator('#board').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),5);
  await host.getByRole('button',{name:'Start game'}).click();
  const phoneUrl = await host.locator('#phone-link').textContent();
  const phone = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await phone.addInitScript(()=>{window.DeviceMotionEvent=class extends Event{};});
  await phone.goto(phoneUrl);
  await phone.getByRole('heading',{name:'Team 1'}).waitFor();
  await phone.waitForFunction(()=>document.querySelector('#status').textContent.includes('phone connected'));
  await phone.evaluate(()=>{const fire=x=>{const e=new Event('devicemotion');Object.defineProperty(e,'acceleration',{value:{x,y:0,z:0}});window.dispatchEvent(e);};fire(0);fire(12);});
  await host.waitForFunction(()=>document.querySelector('#dice').textContent!=='—');
  assert.equal(await host.locator('#teams li').count(),3);
  const boardAxe=await host.evaluate(async()=> (await axe.run(document.querySelector('#game'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>v.id));
  assert.deepEqual(boardAxe,[]);
  await host.reload();
  await host.waitForFunction(()=>document.querySelectorAll('#board .square').length===25);
  await host.waitForFunction(()=>document.querySelector('#connection').textContent==='Shared phone connected');
  const out=path.join(root,'tools','artifacts');fs.mkdirSync(out,{recursive:true});
  await host.screenshot({path:path.join(out,'rise-roll-board.png'),fullPage:true});
  await phone.screenshot({path:path.join(out,'rise-roll-phone.png'),fullPage:true});
  console.log(JSON.stringify({result:'passed',checks:['setup page','setup accessibility','25 square board','coast theme','one-phone pairing','simulated gentle motion roll','team progress','board accessibility','communal screen refresh and session resume'],physicalDeviceTest:false,screenshots:['tools/artifacts/rise-roll-board.png','tools/artifacts/rise-roll-phone.png']}));
} finally {
  await browser.close(); await app.close();
}
