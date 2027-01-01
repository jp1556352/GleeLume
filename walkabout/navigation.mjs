import {destinations,landmarks} from './world.mjs';
import {locate} from './movement.mjs';

// Follow the open cross and ring around the fountain. The visitor still goes
// through the very same collision and motion controller as on a manual walk.
const q=5;
const approaches={
  mansion:[[q,q],[q,-q],[0,-q]],
  shop:[[-q,q],[-q,0]],
  puzzle:[[q,q],[q,0]],
  games:[]
};
export const routeTo=place=>[...approaches[place.id],...place.path.map(p=>[p.x,p.z])];
export function fullTour() {
  const stops=[];
  for (const place of destinations) {
    const route=routeTo(place);
    stops.push(...route,[...route.at(-1),3],...route.slice(0,-1).reverse(),[0,10]);
  }
  return stops;
}

export function navigatorFor(player,settings) {
  let route=[],index=0,delay=0,stalled=0,mode='',limit=0;
  function stop(){ mode='';route=[];player.vx=player.vz=player.turn=0; }
  function travel(place) {
    stop();
    locate(player,place.marker);
    player.pitch=place.id==='games'?-.33:0;
  }
  function begin(places,kind) {
    travel(landmarks[0]); route=places;
    index=delay=stalled=0; mode=kind; limit=kind==='phone'?0:Infinity;
  }
  function guide(dt) {
    if (!mode || index>=limit) return null;
    if(delay>0){delay-=dt;return null;}
    const [x,z,wait]=route[index];
    const dx=x-player.x,dz=z-player.z,d=Math.hypot(dx,dz);
    if(d<.17) {
      delay=wait||0;
      index++;
      if(index>=route.length) stop();
      return null;
    }
    const turn=Math.atan2(-dx,-dz)-player.yaw;
    const delta=Math.atan2(Math.sin(turn),Math.cos(turn));
    const maxTurn=dt*(settings.reduced?.62:1);
    const forward=Math.abs(delta)<.25 ? Math.min(1,1.85/settings.speed,d*4/settings.speed):0;
    stalled=forward && player.speed<.05 ? stalled+dt:0;
    if(stalled>2) {stop();return null;}
    return {forward,strafe:0,turn:0,lookY:0,lookX:Math.max(-maxTurn,Math.min(maxTurn,delta))/settings.sensitivity};
  }
  return {travel,stop,guide,get mode(){return mode;},
    tour:()=>begin(fullTour(),'tour'),
    phone(place,count) {
      if(!count || mode!=='phone') {
        const points=[],start=landmarks[0].marker;
        let a=start.x,b=start.z;
        for (const [x,z] of routeTo(place)) {
          const n=Math.ceil(Math.hypot(x-a,z-b)/.5);
          for(let i=1;i<=n;i++) points.push([a+(x-a)*i/n,b+(z-b)*i/n]);
          a=x;b=z;
        }
        begin(points,'phone');
      }
      limit=Math.floor(route.length*count/place.steps);
    }
  };
}
