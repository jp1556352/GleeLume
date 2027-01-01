// This data is also read by the existing, optional paired-phone service.
// Keep it DOM-free. Builders receive one local coordinate system per site.
const pi=Math.PI;
function site(id,gameId,name,description,model,x,z,rotation,width,depth,floor,direction,steps,icon,decor,assets=[],open=false) {
  const pos=d=>({x:x+Math.sin(rotation)*d,z:z+Math.cos(rotation)*d,yaw:rotation});
  const threshold=pos(depth/2), approach=pos(depth/2+(id==='mansion'?9:id==='puzzle'?7:5));
  return {
    id,gameId,name,description,x,z,rotation,scale:1,width,depth,floor,direction,steps,icon,
    exterior:model,interior:open?null:model,collision:'builder',entrance:threshold,
    exit:{...threshold,yaw:rotation+pi},marker:approach,sign:name,
    path:[approach,threshold,pos(2)],audio:open?'garden':'interior',
    decor,light:open?null:{color:0xffdfac,intensity:22},props:open?['die']:['door'],
    loading:{mode:'preload',assets}
  };
}
export const destinations=Object.freeze([
  site('mansion','clue-and-seek','Wrenfield Hall','Visit the library, bedrooms and conservatory.','manor',0,-33,0,32,18,'wood','north',40,'⌂',['portraits','fireplaces','staircase'],['manor','garden','harbour']),
  site('shop','market-basket','Village shop','Browse the greengrocer’s displays and aisles.','shop',-30,0,pi/2,16,14,'tile','west',35,'▣',['produce','baskets','chillers']),
  site('puzzle','slide-and-solve','Puzzle pavilion','Explore the mosaics and picture gallery.','pavilion',30,0,-pi/2,18,16,'tile','east',30,'◫',['sculptures','pictures'],['manor','garden','harbour','board','games']),
  site('games','rise-roll','Garden board','Stroll across all 100 squares among snakes and ladders.','board',0,34,pi,22,22,'tile','south',45,'⚄',['snakes','ladders'],[],true)
]);
export const destinationForDirection=direction=>destinations.find(p=>p.direction===direction);
export const landmarks=[
  {id:'home',name:'Fountain courtyard',marker:{x:0,z:10,yaw:0}},
  ...destinations,
  {id:'lake',name:'Lake bridge',marker:{x:53,z:11,yaw:pi}},
  {id:'wood',name:'Woodland walk',marker:{x:-49,z:42,yaw:0}},
  {id:'orchard',name:'Orchard',marker:{x:-50,z:-23,yaw:0}},
  {id:'glass',name:'Glasshouse',marker:{x:-54,z:-3,yaw:0}},
  {id:'view',name:'Lily pond view',marker:{x:54,z:-48,yaw:pi*.75}}
];
export const reserved=[{x:-33,z:-57,width:20,depth:18},{x:24,z:55,width:20,depth:18}];

export function validate(sites,builders,hasAsset=()=>true) {
  const ids=new Set(),games=new Set();
  for(const p of sites) {
    const fail=why=>{throw Error('Invalid attraction '+p.id+' ('+why+')');};
    if(!p.id || !p.gameId || ids.has(p.id) || games.has(p.gameId)) fail('duplicate or missing ID');
    ids.add(p.id); games.add(p.gameId);
    if(!p.name || !p.description || !p.sign || !p.collision || !p.audio || !p.path?.length ||
        !p.loading?.assets || 'href' in p || 'url' in p || 'launch' in p) fail('exploration metadata');
    if(typeof builders[p.exterior]!=='function' || (p.interior && typeof builders[p.interior]!=='function')) fail('model');
    if(![p.width,p.depth,p.rotation,p.scale].every(Number.isFinite) || Math.min(p.width,p.depth,p.scale)<=0) fail('dimensions');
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
