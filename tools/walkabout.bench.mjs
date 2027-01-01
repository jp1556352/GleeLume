// Measure foreground animation frames, including the walk from the fountain
// towards the manor in heavy rain. All measurements stay in tools/artifacts.
import {chromium} from 'playwright-core';
import {createApp} from '../server/src/server.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {defaults,presets} from '../walkabout/settings.mjs';
const app=createApp();
const {port}=await app.listen(0,'127.0.0.1');
const browser=await chromium.launch({
  executablePath:process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args:['--enable-precise-memory-info']
});
const output=new URL('artifacts/',import.meta.url);
mkdirSync(output,{recursive:true});
const data=[];
const slowdown=Number(process.env.WALKABOUT_CPU_RATE||1);
const seconds=Number(process.env.WALKABOUT_WALK_SECONDS||10);

async function sample(page,seconds) {
  return page.evaluate(async duration=>{
    const gl=document.querySelector('#view').getContext('webgl2');
    const frame=()=>new Promise(requestAnimationFrame),frames=[];
    const start=await frame();
    let end=start;
    while(end-start<duration*1000) {
      const time=await frame();
      frames.push(time-end);
      end=time;
    }
    frames.sort((a,b)=>a-b);
    return {
      fps:+(frames.length*1000/(end-start)).toFixed(1),
      p95ms:+frames[Math.floor(frames.length*.95)].toFixed(1),
      longestMs:+frames.at(-1).toFixed(1),
      pixels:[gl.drawingBufferWidth,gl.drawingBufferHeight],
      heapMB:Math.round(performance.memory.usedJSHeapSize/1048576)
    };
  },seconds);
}
try {
  for(const quality of (process.argv.length>2?process.argv.slice(2):['low','medium','high'])) {
    const page=await browser.newPage({viewport:{width:1280,height:720}});
    if(slowdown>1) {
      const cdp=await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate',{rate:slowdown});
    }
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text().slice(0,500));});
    await page.addInitScript(s=>localStorage.setItem('gleelume.walkabout.preferences.v1',JSON.stringify(s)),
      {...defaults,quality,...presets[quality]});
    await page.goto('http://127.0.0.1:'+port+'/walkabout/');
    await page.waitForSelector('#hud',{timeout:30000});
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1100);
    const result=await page.evaluate(()=>{
      const gl=document.getElementById('view').getContext('webgl2');
      const ext=gl.getExtension('WEBGL_debug_renderer_info');
      const gpu=ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      const readyMs=Math.round(performance.getEntriesByName('estate-ready')[0].startTime);
      const requests=performance.getEntriesByType('resource');
      const bytes=requests.reduce((sum,o)=>sum+o.encodedBodySize,0);
      const lastAssetMs=Math.round(Math.max(...requests.map(r=>r.responseEnd)));
      return {gpu,readyMs,bytes,lastAssetMs};
    });
    const capture=name=>page.screenshot({path:fileURLToPath(new URL(name+'.jpg',output)),quality:92});
    await capture(quality);
    const clear=await sample(page,5);
    await page.click('#settingsButton');
    await page.getByText('Weather',{exact:true}).first().click();
    await page.selectOption('#opt-weather','heavy');
    await page.click('#apply');
    await page.waitForTimeout(5200);
    await capture(quality+'-rain');
    await page.click('#tour');
    const moving=await sample(page,seconds);
    if(errors.length) throw Error(errors.join('\n'));
    const row={quality,slowdown,seconds,browser:browser.version(),...result,clear,moving};
    data.push(row);console.log(JSON.stringify(row));
    await page.close();
  }
}finally{
  writeFileSync(new URL('benchmark'+(slowdown>1?'-throttled':'')+'.json',output),JSON.stringify(data,null,2));
  await browser.close();await app.close();
}
