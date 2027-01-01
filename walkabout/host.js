import {createRenderer} from './render.mjs';
import {createAudio} from './audio.mjs';
import {locate} from './movement.mjs';
import {navigatorFor} from './navigation.mjs';
import {landmarks} from './world.mjs';
import {readSettings} from './settings.mjs';
import {controls} from './input.mjs';
import {setupGameQR} from './game-qr.mjs';
import {pairing} from './phone.mjs';
import {preferences,decorate,icon,map} from './ui.mjs';

const $=id=>document.getElementById(id);
const canvas=$('view'), menu=$('menu');
let failed=false;
function unavailable(reason) {
  failed=true;
  if(menu.open) menu.close();
  $('hud').hidden=true;
  $('loading').hidden=false;
  $('loadingText').textContent=reason;
  $('retry').hidden=false;
}
let timeout;
function notice(text) {
  $('notice').textContent=text;
  clearTimeout(timeout);
  timeout=setTimeout(()=>$('notice').textContent='',5000);
}
function start() {
  const settings=readSettings(),player=locate({});
  if(new URL(location.href).searchParams.get('safe')==='1') Object.assign(settings,{quality:'low',shadows:'off',distance:66,particles:.3,reduced:true});
  const world=createRenderer(canvas,settings),audio=createAudio(settings);
  const nav=navigatorFor(player,settings),phone=pairing(nav,notice);
  const active=()=>!menu.open&&!document.hidden&&!failed;
  function interrupt(){
    if(nav.mode==='phone') phone.disconnect();
    if(nav.mode) nav.stop();
  }
  const input=controls(canvas,active,interrupt);
  let previous=performance.now(),built='',lastMode='',force=true;
  const quality=()=>settings.quality+'/'+settings.shadows;
  function rebuild() {
    world.build(asset=>{console.error('Estate asset:',asset);notice('Some scenery could not load. Refresh to try again.');});
    built=quality();force=true;
  }
  function resume() {
    if(failed) return;
    if(built!==quality()) rebuild();
    if(menu.open) menu.close();
    if(!settings.mute) audio.unlock();
    audio.pause(false);
    phone.pause(false);
    previous=performance.now();
    force=true;
  }
  function travel(place) {
    interrupt();nav.travel(place);
    resume();
  }
  decorate();
  setupGameQR();
  const drawMap=map(travel);
  const prefs=preferences(settings,()=>{
    document.body.classList.toggle('reduced',settings.reduced);
    $('pad').hidden=!settings.touch;
    $('showPad').textContent=settings.touch?'Hide walking buttons':'Show walking buttons';
    $('sound').innerHTML=icon(settings.mute?'mute':'audio');
    $('sound').title=$('sound').ariaLabel=settings.mute?'Turn sound on':'Mute sound';
  });
  const headings={pause:'Walk paused',map:'Estate map',settings:'Settings',help:'How to explore',phone:'Connect a phone',games:'Open a game by QR'};
  function open(page) {
    input.clear();audio.pause(true);
    phone.pause(page!=='phone');
    $('dialogStatus').textContent='';
    $('heading').textContent=headings[page];
    for(const k of Object.keys(headings)) $(k+'Page').hidden=k!==page;
    menu.classList.toggle('mapOpen',page==='map'||page==='games');
    if(page==='map') drawMap(player);
    if(page==='settings') prefs.refresh();
    if(page==='phone') phone.connect();
    if(!menu.open) menu.showModal();
    menu.scrollTop=0;
    (page==='pause'?$('resume'):$('close')).focus();
  }
  $('pause').onclick=()=>open('pause');
  $('mapButton').onclick=()=>open('map');
  $('settingsButton').onclick=()=>open('settings');
  $('help').onclick=$('guideOpen').onclick=()=>open('help');
  $('gamesShortcut').onclick=()=>open('games');
  $('gamesOpen').onclick=()=>open('games');
  $('gamesBack').onclick=resume;
  $('phoneOpen').onclick=()=>open('phone');
  $('disconnect').onclick=phone.disconnect;
  $('showPad').onclick=()=>{prefs.update('touch',!settings.touch);resume();};
  $('reset').onclick=()=>travel(landmarks[0]);
  $('close').onclick=$('resume').onclick=$('apply').onclick=resume;
  menu.addEventListener('cancel',e=>{e.preventDefault();resume();});
  addEventListener('keydown',e=>{
    if(e.key==='Escape' && !menu.open && !e.repeat) {e.preventDefault(); open('pause');}
  });
  $('tour').onclick=()=>{
    if(nav.mode) interrupt();
    else {nav.tour();notice('Guided walk from the fountain. Move or turn to take over.');}
  };
  $('sound').onclick=()=>{prefs.update('mute',!settings.mute);audio.unlock();};
  const unlock=()=>{if(!settings.mute) audio.unlock();};
  addEventListener('pointerdown',unlock);
  addEventListener('keydown',unlock);
  $('full').onclick=$('fullscreen').onclick=async()=>{
    try {
      if(document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      if(menu.open) $('dialogStatus').textContent='Fullscreen is unavailable on this device.';
      else notice('Fullscreen is unavailable on this device.');
    }
  };
  document.addEventListener('fullscreenchange',()=>{
    const title=document.fullscreenElement?'Leave fullscreen':'Fullscreen';
    $('full').title=$('full').ariaLabel=title;
    $('fullscreen').innerHTML=icon('full')+title;
  });
  addEventListener('resize',()=>{world.resize();force=true;});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&!menu.open&&!failed) open('pause');
    audio.pause(!active());
  });
  canvas.addEventListener('webglcontextlost',()=>{
    audio.pause(true);unavailable('The 3D view stopped. Reload to try again or return to the library.');
  });
  function frame(now) {
    if(failed) return;
    const seconds=(now-previous)/1000;previous=now;
    if(active()||force) {
      const dt=force?0:Math.min(.125,Math.max(seconds,.001));
      force=false;
      const place=world.tick(dt,player,input,nav,audio);
      if(dt) world.measure(seconds);
      if($('location').textContent!==place.name) $('location').textContent=place.name;
      if(lastMode!==nav.mode) {
        lastMode=nav.mode;
        $('tour').innerHTML=nav.mode?icon('stop')+'Stop '+(nav.mode==='phone'?'phone':'walk'):icon('tour')+'Guided walk';
        $('tour').classList.toggle('active',!!nav.mode);
      }
    }
    requestAnimationFrame(frame);
  }
  rebuild();
  frame(performance.now());
  $('loading').hidden=true;
  $('hud').hidden=false;
  performance.mark('estate-ready');
  addEventListener('pagehide',event=>{
    audio.pause(true);
    if(!event.persisted) {failed=true;audio.dispose();world.dispose();}
  });
}

$('retry').onclick=()=>{
  const url=new URL(location.href);url.searchParams.set('safe','1');location.replace(url);
};

if(!canvas.getContext('webgl2',{antialias:false,powerPreference:'high-performance'})) {
  unavailable('This browser cannot open the 3D estate. Walkabout needs WebGL 2. The GleeLume library is still available.');
} else {
  try {
    // System fonts remain available if the bundled font cannot be downloaded.
    document.fonts.load('700 19px "Atkinson Hyperlegible"').catch(()=>{});
    start();
  } catch(error) {
    console.error(error);
    unavailable('The estate could not open. Try reloading this page, or return to the GleeLume library.');
  }
}
