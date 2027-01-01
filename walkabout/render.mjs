import * as T from './vendor/three.mjs';
import {construct,lighting,location} from './estate.mjs';
import {createAtmosphere} from './atmosphere.mjs';
import {walk} from './movement.mjs';
import {inside} from './world.mjs';

export function createRenderer(canvas,settings) {
  const renderer=new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance'});
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.1;
  renderer.shadowMap.type=T.PCFShadowMap;
  const camera=new T.PerspectiveCamera(settings.fov,1,.045,250);
  camera.rotation.order='YXZ';
  let scene,estate,atmosphere,lamps,elapsed=0,frames=0,period=0,ratio=1,cap=1,probe,lastProbe=-Infinity;
  let eyeHeight=0;
  const stats={fps:0,calls:0,triangles:0,scale:1};
  function resize(reset=false) {
    const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight);
    const q=settings.quality, budget={low:750000,medium:1750000,high:3500000}[q];
    const nextCap=Math.min(devicePixelRatio,Math.sqrt(budget/(w*h)),q==='high'?2:1.25);
    // Preserve a reduction requested by the frame timer, even across fullscreen.
    ratio=reset?nextCap:Math.min(nextCap,ratio*nextCap/cap);
    cap=nextCap;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w,h,false);
    camera.aspect=w/Math.max(h,1);
    camera.fov=settings.fov;
    camera.updateProjectionMatrix();
  }
  function release() {
    if(!scene) return;
    atmosphere.dispose();
    probe?.dispose();
    probe=null;
    const resources=new Set();
    scene.traverse(o=>{
      if(o.isInstancedMesh) resources.add(o);
      if(o.geometry) resources.add(o.geometry);
      for(const m of [o.material].flat()) if(m) {
        resources.add(m);
        for(const value of Object.values(m)) if(value?.isTexture) resources.add(value);
      }
    });
    for(const resource of resources) resource.dispose();
    scene.clear();
  }
  function build(error) {
    release();
    const q=settings.quality;
    renderer.shadowMap.enabled=settings.shadows!=='off' && q!=='low';
    resize(true);
    scene=new T.Scene();
    estate=construct(scene,q,error);
    atmosphere=createAtmosphere(scene,camera,renderer,settings);
    lamps=lighting(scene);
    if(q==='high') {
      probe=new T.WebGLCubeRenderTarget(128,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
      lastProbe=-Infinity;
    }
    period=frames=0;
  }
  function reflect(p) {
    if(!probe || elapsed-lastProbe<9) return;
    const [x,z]=[[53,25],[46,-30],[0,0]].find(([x,z])=>Math.hypot(x-p.x,z-p.z)<20)||[];
    if(x===undefined) return;
    const water=estate.materials.water;
    const capture=new T.CubeCamera(.25,135,probe);
    capture.position.set(x+4,1.6,z);
    water.visible=false;
    capture.update(renderer,scene);
    water.visible=true;
    water.envMap=probe.texture;
    water.envMapIntensity=1.1;
    water.needsUpdate=true;
    lastProbe=elapsed;
  }
  function tick(dt,p,input,nav,audio) {
    let surface=estate.physics.surfaceAt(p.x,p.z);
    if(dt>0) {
      const move=input.read(dt,settings.reduced);
      const n=Math.ceil(dt*60);
      move.lookX/=n;move.lookY/=n;
      for(let i=0;i<n;i++) {
        const cmd=nav.guide(dt/n) || move;
        surface=walk(p,cmd,dt/n,estate.physics,settings);
      }
    }
    const place=location(p);
    const indoor=place.audio==='interior'&&inside(p,place);
    const climate=atmosphere.update(dt,p,indoor);
    elapsed+=dt*climate.motion;
    estate.physics.update(dt,p);
    for(const d of estate.doors) d.update(dt,p,settings.reduced);
    for(const run of estate.animations) run(elapsed,climate,p,settings.distance);
    for(const plot of estate.plots) plot.group.visible=Math.hypot(p.x-plot.place.x,p.z-plot.place.z)<settings.distance+16;
    lamps(dt,p,place);
    estate.materials.update(elapsed,climate,scene.fog);
    eyeHeight+=(p.y-eyeHeight)*(settings.reduced||!dt?1:1-Math.exp(-dt*18));
    camera.position.set(p.x,1.62+eyeHeight,p.z);
    camera.rotation.set(p.pitch,p.yaw,0,'YXZ');
    if(camera.fov!==settings.fov) resize();
    audio.update(dt,p,climate,indoor,surface,p.speed);
    reflect(p);
    renderer.render(scene,camera);
    return place;
  }
  function measure(seconds) {
    period+=seconds;frames++;
    if(period<2) return;
    const fps=frames/period;
    Object.assign(stats,{fps,scale:ratio,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
      textures:renderer.info.memory.textures,geometries:renderer.info.memory.geometries});
    const next=fps<29 ? Math.max(Math.min(cap,.5),ratio*.82) : fps>51 ? Math.min(cap,ratio*1.07) : ratio;
    if(Math.abs(next-ratio)>.01) {ratio=next; resize();}
    frames=period=0;
  }
  return {build,tick,resize,stats,measure,dispose(){release();renderer.dispose();}};
}
