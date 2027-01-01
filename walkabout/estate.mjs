import * as T from './vendor/three.mjs';
import {grounds} from './grounds.mjs';
import * as models from './attractions/index.mjs';
import {builder} from './build.mjs';
import {palette} from './materials.mjs';
import {createPhysics} from './physics.mjs';
import {destinations,landmarks,validate,inside} from './world.mjs';

export function construct(scene,quality,onError=console.warn) {
  validate(destinations,models);
  const physics=createPhysics(),materials=palette(quality,onError);
  const ctx={scene,quality,materials,physics,doors:[],animations:[]};
  const garden=builder(ctx);
  grounds(garden);
  garden.finish();
  const plots=destinations.map(place=>{
    const b=builder(ctx,place);
    b.surface(0,0,place.width,place.depth,place.floor);
    models[place.exterior](b);
    if(place.interior && place.interior!==place.exterior) models[place.interior](b);
    b.finish();
    return {place,group:b.group};
  });
  for(const p of landmarks) if(physics.blocked(p.marker.x,p.marker.z)) onError('Obstructed map destination '+p.name);
  return {...ctx,plots};
}

export function location(p) {
  const glass={name:'Glasshouse',x:-54,z:-11,width:8,depth:10,scale:1,rotation:0,audio:'interior'};
  if(inside(p,glass)) return glass;
  const building=destinations.find(site=>inside(p,site));
  if(building) return building.id==='mansion' && p.y>3.9?{...building,name:'Hall gallery'}:building;
  const closest=landmarks.filter(s=>Math.hypot(s.marker.x-p.x,s.marker.z-p.z)<8);
  return closest[0]||{name:Math.hypot(p.x,p.z)<14?'Fountain courtyard':'Estate gardens'};
}

// One nearby warm light stands in for the interior fixtures. It remains
// allocated as visitors cross thresholds to prevent shader recompilation.
export function lighting(scene) {
  const light=new T.PointLight(0xffdfac,0,11,1.65);
  scene.add(light);
  return (dt,p,place)=>{
    const nearest=place.light?place:destinations.find(site=>site.light && Math.hypot(p.x-site.x,p.z-site.z)<site.depth*.5+4);
    light.intensity+=((nearest?.light.intensity||0)-light.intensity)*(1-Math.exp(-dt*5));
    if(nearest) {
      light.color.setHex(nearest.light.color);
      light.position.set(nearest.x+(p.x-nearest.x)*.76,3.24+p.y,nearest.z+(p.z-nearest.z)*.76);
    }
  };
}
