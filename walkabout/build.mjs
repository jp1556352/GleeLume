import * as T from './vendor/three.mjs';
import {batch} from './batch.mjs';

// Dimensions are in metres. A positive yaw turns a +Z façade towards +X.
// Rendering, signs, automatic doors and collision geometry share this transform.
export function builder(ctx,{x=0,z=0,rotation=0,scale=1,id='grounds'}={}) {
  const {scene,physics,materials,quality,animations,doors}=ctx;
  const group=new T.Group();
  group.name=id;
  group.position.set(x,0,z);
  group.rotation.y=rotation;
  group.scale.setScalar(scale);
  scene.add(group);
  const c=Math.cos(rotation),s=Math.sin(rotation);
  const point=(u,v)=>[x+scale*(u*c+v*s),z+scale*(v*c-u*s)];
  const solid=(u,v,w,d,r=0)=>physics.solid(...point(u,v),w*scale,d*scale,r+rotation);
  const mat=materials.mat;
  const cube=new T.BoxGeometry(),sphere=new T.SphereGeometry(1,quality==='low'?7:10,quality==='low'?5:7);
  function mesh(geometry,value,u=0,y=0,v=0) {
    const m=new T.Mesh(geometry,mat(value));
    m.position.set(u,y,v);
    m.castShadow=!m.material.transparent && value!=='water' && y>.09;
    m.receiveShadow=true;
    group.add(m);
    return m;
  }
  function box(u,y,v,w,h,d,value,blocking=false,r=0) {
    const span=mat(value).userData?.metres;
    const g=span?cube.clone():cube;
    if(span) {
      const uv=g.attributes.uv;
      for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*(i<8?d:w)/span,uv.getY(i)*(i>=8&&i<16?d:h)/span);
    }
    const m=mesh(g,value,u,y,v);
    m.scale.set(w,h,d); m.rotation.y=r;
    if(blocking) solid(u,v,w,d,r);
    return m;
  }
  function cylinder(u,y,v,rt,rb,h,value,blocking=false,n=16) {
    const g=new T.CylinderGeometry(rt,rb,h,n);
    const span=mat(value).userData?.metres;
    if(span) {
      const uv=g.attributes.uv, circumference=(rt+rb)*Math.PI;
      for(let i=0;i<uv.count;i++) {
        const side=i<(n+1)*2;
        uv.setXY(i,uv.getX(i)*(side?circumference:rt*2)/span,uv.getY(i)*(side?h:rt*2)/span);
      }
    }
    const m=mesh(g,value,u,y,v);
    if(blocking) solid(u,v,Math.max(rt,rb)*2,Math.max(rt,rb)*2);
    return m;
  }
  function ball(u,y,v,a,b,d,value) {
    const o=mesh(sphere,value,u,y,v);
    o.scale.set(a,b,d);
    return o;
  }
  function panel(map,u,y,v,w,h,r) {
    const m=mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,toneMapped:false}),u,y,v);
    m.rotation.y=r; m.castShadow=false;
    return m;
  }
  function label(text,u,y,v,w,h,bg='#183643',ink='#fff6df',r=0) {
    let tex=null;
    if(typeof document!=='undefined') {
      const canvas=document.createElement('canvas');
      canvas.width=quality==='low'?384:768;
      canvas.height=Math.max(48,Math.round(canvas.width*h/w));
      const g=canvas.getContext('2d');
      const cw=canvas.width,ch=canvas.height;
      g.fillStyle=bg; g.fillRect(0,0,cw,ch);
      g.strokeStyle=ink; g.lineWidth=ch*.016;
      g.strokeRect(5,5,cw-10,ch-10);
      g.fillStyle=ink; g.textAlign='center';g.textBaseline='middle';
      g.font='700 '+ch*.7+'px "Atkinson Hyperlegible", sans-serif';
      const fit=Math.min(1,cw*.91/Math.max(1,g.measureText(text).width));
      g.font='700 '+ch*.7*fit+'px "Atkinson Hyperlegible", sans-serif';
      g.fillText(text,cw*.5,ch*.54);
      tex=new T.CanvasTexture(canvas);
      tex.colorSpace=T.SRGBColorSpace;
      tex.anisotropy=4;
    }
    const result=panel(tex,u,y,v,w,h,r);
    result.name=String(text);
    return result;
  }
  function picture(file,u,y,v,w,h,r=0) {
    if(!/^[a-z-]+\.webp$/.test(file)) throw Error('Unknown picture '+file);
    return panel(materials.texture('../slide-and-solve/images/'+file,false,false),u,y,v,w,h,r);
  }
  function door(u,v,w,h,finish) {
    const [cx,cz]=point(u,v);
    const halves=[-1,1].map(side=>{
      const leaf=new T.Group();
      leaf.userData.live=true;
      group.add(leaf);
      function detail(dx,y,z,width,height,depth,color) {
        leaf.add(box(dx,y,z,width,height,depth,color));
      }
      detail(0,h*.5,0,w*.5,h,.095,finish);
      for(const facing of [-1,1]) {
        for(const level of [.26,.73]) {
          detail(0,h*level,.052*facing,w*.39,h*.38,.03,'brass');
          detail(0,h*level,.071*facing,w*.36,h*.36,.016,level>.5?'#335362':finish);
        }
        detail(-side*w*.2,h*.44,facing*.128,.052,.38,.064,'brass');
      }
      return leaf;
    });
    let opening=0;
    doors.push({x:cx,z:cz,halves,update(dt,p,reduced) {
      // Proximity determines a minimum opening even on very slow frames.
      const dist=Math.hypot(p.x-cx,p.z-cz)/scale;
      const target=dist<3.7?1:0;
      opening=reduced?target:Math.max(Math.min(1,2.6-dist),opening+Math.sign(target-opening)*Math.min(dt*2.45,Math.abs(target-opening)));
      halves.forEach((leaf,i)=>leaf.position.set(u+(i?1:-1)*(w*.25+opening*w*.51),0,v));
      return opening;
    }});
  }
  function die(u,v,size) {
    const body=new T.Group();
    body.userData.live=true;
    scene.add(body);
    const face=new T.Mesh(new T.BoxGeometry(size,size,size),mat('#fbefdb'));
    face.castShadow=face.receiveShadow=true;
    body.add(face);
    const sides=[[0,0],[0,Math.PI/2],[Math.PI/2,0],[-Math.PI/2,0],[0,-Math.PI/2],[0,Math.PI]];
    sides.forEach(([rx,ry],i)=>{
      const dots=new T.Group(); dots.rotation.set(rx,ry,0); body.add(dots);
      for(const a of [-1,0,1]) for(const b of [-1,0,1]) {
        if(!((!a&&!b&&i%2===0)||(a&&a===b&&i>=1)||(a&&a===-b&&i>=3)||(a&&!b&&i===5))) continue;
        const dot=new T.Mesh(sphere,mat('#243650'));
        dot.position.set(a*size*.27,b*size*.27,size*.502);
        dot.scale.set(size*.074,size*.074,size*.011);
        dots.add(dot);
      }
    });
    physics.addProp(...point(u,v),size*scale,body);
    body.scale.setScalar(scale);
    const [cx,cz]=point(u,v);
    body.position.set(cx,size*scale/2,cz);
  }
  return {group,quality,mat,solid,mesh,box,ball,cylinder,label,picture,door,die,
    surface:(u,v,w,d,type,r=0)=>physics.surface(...point(u,v),w*scale,d*scale,type,r+rotation),
    slope:(u,v,w,d,rise,r=0,base=0)=>physics.slope(...point(u,v),w*scale,d*scale,rise*scale,r+rotation,base*scale),
    animate:fn=>animations.push(fn),finish:()=>batch(group)};
}
