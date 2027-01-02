// DOM-free so the existing optional phone service can read this registry.
// Local +Z points out of a front door. The path starts at the fountain.
const pi=Math.PI;
export function attraction({
  id, gameId, name, description, model, interior=model,
  x, z, rotation=0, scale=1, width, depth, floor, direction,
  steps, icon, decor, assets=[], via=[], setback=5, sign=name,
  light=interior?{color:0xffdfac,intensity:22}:null,
  audio=interior?'interior':'garden', props=interior?['door']:[], pitch=0
}) {
  const pos=d=>({x:x+Math.sin(rotation)*scale*d,z:z+Math.cos(rotation)*scale*d,yaw:rotation});
  const entrance=pos(depth/2), marker={...pos(depth/2+setback),pitch};
  return {
    id,gameId,name,description,x,z,rotation,scale,width,depth,floor,direction,steps,icon,
    exterior:model,interior,collision:'builder',entrance,exit:{...entrance,yaw:rotation+pi},
    marker,sign,path:[...via.map(([x,z])=>({x,z})),marker,entrance,pos(2)],
    audio,decor,light,props,loading:{mode:'preload',assets}
  };
}

export const destinations=Object.freeze([
  attraction({
    id:'mansion',gameId:'clue-and-seek',name:'Wrenfield Hall',model:'manor',
    description:'Visit the library, bedrooms and conservatory.',
    x:0,z:-33,width:32,depth:18,floor:'wood',direction:'north',setback:9,
    via:[[5,5],[5,-5],[0,-5]],steps:40,icon:'⌂',
    decor:['portraits','fireplaces','staircase'],assets:['manor','garden','harbour']
  }),
  attraction({
    id:'shop',gameId:'market-basket',name:'Village shop',model:'shop',
    description:'Browse the greengrocer’s displays and aisles.',
    x:-30,z:0,rotation:pi/2,width:16,depth:14,floor:'tile',direction:'west',
    via:[[-5,5],[-5,0]],steps:35,icon:'▣',decor:['produce','baskets','chillers']
  }),
  attraction({
    id:'puzzle',gameId:'slide-and-solve',name:'Puzzle pavilion',model:'pavilion',
    description:'Explore the mosaics and picture gallery.',
    x:30,z:0,rotation:-pi/2,width:18,depth:16,floor:'tile',direction:'east',setback:7,
    via:[[5,5],[5,0]],steps:30,icon:'◫',
    decor:['sculptures','pictures'],assets:['manor','garden','harbour','board','games']
  }),
  attraction({
    id:'games',gameId:'rise-and-roll',name:'Garden board',model:'board',interior:null,
    description:'Stroll across all 100 squares among snakes and ladders.',
    x:0,z:34,rotation:pi,width:22,depth:22,floor:'tile',direction:'south',pitch:-.33,
    steps:45,icon:'⚄',decor:['snakes','ladders'],props:['die']
  }),
  attraction({
    id:'territories',gameId:'territory-workshop',name:'Estate territory gardens',model:'territories',interior:null,
    description:'Explore miniature orchard plots, farmland and village gardens.',
    x:-33,z:-57,rotation:pi/2,width:16,depth:16,floor:'stone',direction:'northwest',setback:6,
    via:[[-5,5],[-5,0],[-19,0],[-19,-35]],steps:45,icon:'▦',decor:['plots','miniature houses'],props:[]
  })
]);
export const destinationForDirection=direction=>destinations.find(p=>p.direction===direction);
export const landmarks=[
  {id:'home',name:'Fountain courtyard',marker:{x:0,z:10,yaw:0}},
  ...destinations,
  {id:'lake',name:'Lake bridge',marker:{x:53,z:11,yaw:pi}},
  {id:'wood',name:'Woodland walk',marker:{x:-49,z:42,yaw:0}},
  {id:'orchard',name:'Orchard',marker:{x:-50,z:-23,yaw:0}},
  {id:'glass',name:'Glasshouse',marker:{x:-54,z:-3,yaw:0}},
  {id:'view',name:'Lily pond view',marker:{x:54,z:-48,yaw:pi*.75}},
  {id:'gallery',name:'Hall gallery',marker:{x:0,z:-41.05,y:4.1,yaw:pi,pitch:-.34}}
];
export const reserved=[{x:24,z:55,width:20,depth:18}];

export function validate(sites,builders,hasAsset=()=>true) {
  const ids=new Set(),games=new Set();
  for(const p of sites) {
    const fail=why=>{throw Error('Invalid attraction '+p.id+' ('+why+')');};
    if(!p.id || !p.gameId || ids.has(p.id) || games.has(p.gameId)) fail('duplicate or missing ID');
    ids.add(p.id); games.add(p.gameId);
    if(!p.name || !p.description || !p.sign || !p.collision || !p.audio || !p.path?.length ||
        !Array.isArray(p.loading?.assets) || !Number.isInteger(p.steps) || p.steps<1 ||
        'href' in p || 'url' in p || 'launch' in p) fail('exploration metadata');
    if(typeof builders[p.exterior]!=='function' || (p.interior && typeof builders[p.interior]!=='function')) fail('model');
    if(![p.width,p.depth,p.rotation,p.scale,p.marker?.yaw].every(Number.isFinite) ||
        Math.min(p.width,p.depth,p.scale)<=0) fail('dimensions');
    for(const point of [p,p.entrance,p.exit,p.marker,...p.path]) {
      if(!point || ![point.x,point.z].every(n=>Number.isFinite(n) && Math.abs(n)<81)) fail('route');
    }
    for(const asset of p.loading.assets) if(!/^[a-z-]+$/.test(asset)||!hasAsset(asset)) fail('missing asset '+asset);
  }
}
export function inside(p,place) {
  const x=p.x-place.x,z=p.z-place.z,c=Math.cos(place.rotation),s=Math.sin(place.rotation);
  return Math.abs(x*c-z*s)<place.width*place.scale/2 && Math.abs(x*s+z*c)<place.depth*place.scale/2;
}
