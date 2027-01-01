import * as T from './vendor/three.mjs';

// File IDs are also the original Poly Haven asset slugs. ARM packs ambient
// occlusion, roughness and metalness into one linear texture.
export const finishes = {
  paving:['cobblestone_floor_08',0xfff2d9,true], brick:['brick_wall_001',0xffffff,true],
  stone:['white_sandstone_bricks',0xffedd2,true], oak:['wood_floor_deck',0xffe0c0,true],
  walnut:['wood_floor_deck',0xa0613a,true], lawn:['grass_ground',0xb7e597],
  slate:['roof_slates_02',0xa4b4c1], hedge:['leafy_grass',0x6ca658],
  plaster:['white_plaster_02',0xffedd2], tile:['floor_tiles_06',0xffffff],
  gravel:['gravel_floor',0xffefca]
};
export const textureFiles = [...new Set(Object.values(finishes).flatMap(([id,,relief])=>
  (relief?['Diffuse','arm','nor_gl']:['Diffuse']).map(type=>id+'-'+type+'.jpg')))];

export function palette(quality,onError) {
  const materials=new Map(),textures=new Map(),wet=[];
  const low=quality==='low',high=quality==='high';
  const loader=typeof document==='undefined'?null:new T.TextureLoader();
  function texture(path,linear=false,repeat=true) {
    if(!loader) return null;
    if(!textures.has(path)) {
      const map=loader.load(new URL(path,import.meta.url).href,t=>{
        const limit=low?256:512;
        if(!high && repeat && t.image.width>limit) {
          const c=document.createElement('canvas');
          c.width=c.height=limit;
          c.getContext('2d').drawImage(t.image,0,0,limit,limit);
          t.image=c;
        }
      },undefined,()=>onError(path));
      if(!linear) map.colorSpace=T.SRGBColorSpace;
      if(repeat) map.wrapS=map.wrapT=T.RepeatWrapping;
      map.anisotropy=high?8:low?1:4;
      textures.set(path,map);
    }
    return textures.get(path);
  }
  const glass=new T.MeshStandardMaterial({color:0xb4deef,roughness:.15,transparent:true,
    opacity:.29,depthWrite:false,side:T.DoubleSide,emissive:0xffb25e,emissiveIntensity:0});
  const glow=new T.MeshStandardMaterial({color:0xffedbd,emissive:0xffc479});
  const water=new T.MeshStandardMaterial({color:0x37818a,roughness:.23,metalness:.2,side:T.DoubleSide});
  const clock={value:0}, strength={value:.04}, sky={value:new T.Color()};
  water.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{waveClock:clock,waveStrength:strength,skyTint:sky});
    shader.vertexShader='varying vec3 lakePos;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',
      '#include <worldpos_vertex>\n lakePos=(modelMatrix * vec4(transformed,1.)).xyz;');
    shader.fragmentShader='varying vec3 lakePos; uniform float waveClock, waveStrength; uniform vec3 skyTint;\n'+
      shader.fragmentShader.replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec2 p=lakePos.xz;
        float a=waveClock;
        vec2 wave=vec2(sin(p.x*6.0+p.y*4.0+a)+sin(p.y*14.0-a*1.2),
                       cos(p.x*2.1-p.y*5.2+a*.7)+sin(p.y*27.+p.x*13.+a*1.3));
        normal=normalize(normal+mat3(viewMatrix)*vec3(wave.x,0.,wave.y)*waveStrength);
      `).replace('#include <opaque_fragment>',`
        float grazing=pow(1.0-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
        outgoingLight=mix(outgoingLight,skyTint,0.12+grazing*0.57);
        #include <opaque_fragment>
      `);
  };
  const special={glass,glow,water,
    brass:new T.MeshStandardMaterial({color:0xcd9a48,roughness:.33,metalness:.44}),
    iron:new T.MeshStandardMaterial({color:0x263834,roughness:.52,metalness:.3})};
  function mat(value) {
    if(value?.isMaterial || Array.isArray(value)) return value;
    if(special[value]) return special[value];
    if(!materials.has(value)) {
      let material;
      if(finishes[value]) {
        const [id,color,relief]=finishes[value];
        const get=type=>texture('./textures/'+id+'-'+type+'.jpg',type!=='Diffuse');
        material=new T.MeshStandardMaterial({color,map:get('Diffuse'),roughness:.91});
        material.userData.metres=value==='lawn'?4:2;
        if(relief && !low) {
          material.normalMap=get('nor_gl');
          material.normalScale.setScalar(.65);
          material.roughnessMap=material.aoMap=get('arm');
          material.aoMapIntensity=.68;
        }
        if(['gravel','paving','stone','slate','brick'].includes(value)) wet.push([material,material.color.clone()]);
      } else {
        material=new T.MeshStandardMaterial({color:value,roughness:.78});
        material.userData.flatPaint=true;
      }
      materials.set(value,material);
    }
    return materials.get(value);
  }
  return {mat,water,texture,update(t,climate,fog) {
    clock.value=t;
    strength.value=.038+.034*climate.wind+.06*climate.rain;
    sky.value.copy(fog.color);
    for(const [m,dry] of wet) {
      m.roughness=.91-.58*climate.rain;
      m.color.copy(dry).multiplyScalar(1-.19*climate.rain);
    }
    glow.emissiveIntensity=.3+1.9*(1-climate.daylight);
    glass.emissiveIntensity=.55*(1-climate.daylight);
  }};
}
