import * as C from './vendor/cannon-es.mjs';

export const radius = .34;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const cell = n => Math.floor(n / 5);
const key = (x,z) => x * 1024 + z;

function rect(x,z,w,d,yaw=0) {
  if (![x,z,w,d,yaw].every(Number.isFinite) || w<=0 || d<=0) throw Error('Invalid collision rectangle');
  return {x,z,a:w/2,b:d/2,c:Math.cos(yaw),s:Math.sin(yaw)};
}

function overlaps(r,x,z,pad=0) {
  const dx=x-r.x, dz=z-r.z;
  return Math.abs(dx*r.c-dz*r.s) <= r.a+pad && Math.abs(dx*r.s+dz*r.c) <= r.b+pad;
}

// A round, upright visitor slides along oriented walls. Substeps are shorter
// than the visitor radius, even if a device misses several frames.
function slide(p,r) {
  const dx=p.x-r.x, dz=p.z-r.z;
  const x=dx*r.c-dz*r.s, z=dx*r.s+dz*r.c;
  if (Math.abs(x)>=r.a+radius || Math.abs(z)>=r.b+radius) return;
  const u=x-clamp(x,-r.a,r.a), v=z-clamp(z,-r.b,r.b);
  const dist=Math.hypot(u,v);
  if (dist>=radius) return;
  let mx,mz;
  if (dist>1e-7) {
    mx=u*(radius/dist-1); mz=v*(radius/dist-1);
  } else if (r.a-Math.abs(x)<r.b-Math.abs(z)) {
    mx=(Math.sign(x)||1)*(r.a+radius-Math.abs(x)); mz=0;
  } else {
    mz=(Math.sign(z)||1)*(r.b+radius-Math.abs(z)); mx=0;
  }
  p.x+=mx*r.c+mz*r.s; p.z+=mz*r.c-mx*r.s;
}

export function createPhysics() {
  const world = new C.World({gravity:new C.Vec3(0,-9.81,0),allowSleep:true});
  world.defaultContactMaterial.friction=.58;
  world.defaultContactMaterial.restitution=.12;
  const floor=new C.Body({mass:0,shape:new C.Plane()});
  floor.quaternion.setFromEuler(-Math.PI/2,0,0);
  world.addBody(floor);
  const grid=new Map(), surfaces=[], slopes=[], props=[];
  function solid(x,z,w,d,yaw) {
    const r=rect(x,z,w,d,yaw);
    const ex=Math.abs(r.a*r.c)+Math.abs(r.b*r.s)+radius;
    const ez=Math.abs(r.a*r.s)+Math.abs(r.b*r.c)+radius;
    for(let i=cell(x-ex);i<=cell(x+ex);i++) for(let j=cell(z-ez);j<=cell(z+ez);j++) {
      const k=key(i,j);
      if (!grid.has(k)) grid.set(k,[]);
      grid.get(k).push(r);
    }
  }
  function ground(x,z) {
    for (const r of slopes) if (overlaps(r,x,z)) {
      return r.base+r.rise*(.5+((x-r.x)*r.s+(z-r.z)*r.c)/(2*r.b));
    }
    return 0;
  }
  function move(p,dx,dz,dt) {
    let footing=ground(p.x,p.z);
    const onGround = Math.abs(p.y-footing)<.001;
    const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.12));
    for(let i=0;i<n;i++) {
      const fromX=p.x,fromZ=p.z;
      p.x=clamp(p.x+dx/n,-81.5,81.5);
      p.z=clamp(p.z+dz/n,-81.5,81.5);
      for(let j=0;j<2;j++) {
        const near=grid.get(key(cell(p.x),cell(p.z)));
        if(near) for(const r of near) slide(p,r);
      }
      for(const {body,size} of props) {
        const q=body.position;
        const x=q.x-p.x,z=q.z-p.z,d=Math.hypot(x,z);
        const reach=size*.63+radius;
        if(d<reach && d>0) {
          const vx=x/d,vz=z/d, impact=clamp((dx*vx+dz*vz)/Math.max(.01,dt),0,2);
          if(impact>.01) body.applyImpulse(new C.Vec3(vx,0,vz).scale(impact*.8),new C.Vec3(0,size*.33,0));
          p.x-=(reach-d)*vx; p.z-=(reach-d)*vz;
        }
      }
      const next=ground(p.x,p.z);
      if(onGround && Math.abs(next-footing)>.14) {
        p.x=fromX; p.z=fromZ;
        break;
      }
      footing=next;
    }
    p.vy=(p.vy||0)-9.81*dt;
    p.y+=p.vy*dt;
    if(p.y<=footing || onGround) {p.y=footing;p.vy=0;}
  }
  function addProp(x,z,size,object) {
    const half=size/2;
    const body=new C.Body({mass:2.2,shape:new C.Box(new C.Vec3(half,half,half)),
      position:new C.Vec3(x,half+.03,z),linearDamping:.55,angularDamping:.55,allowSleep:true});
    world.addBody(body);
    props.push({x,z,size,body,object,age:0});
  }
  function update(dt,p) {
    if(dt>0 && props.length) world.step(1/60,Math.min(dt,.15),10);
    for(const item of props) {
      const {body,x,z,size,object}=item,q=body.position;
      const away=Math.hypot(x-q.x,z-q.z);
      item.age=away>.2 ? item.age+dt : 0;
      // Keep mobile props within their alcove and reset out of the visitor's way.
      if ((away>2 || item.age>8 || !Number.isFinite(away) || q.y<0) &&
          Math.hypot(x-p.x,z-p.z)>size+radius) {
        q.set(x,size/2+.01,z);
        body.velocity.setZero(); body.angularVelocity.setZero(); body.quaternion.set(0,0,0,1);
        body.wakeUp(); item.age=0;
      }
      object.position.copy(q); object.quaternion.copy(body.quaternion);
    }
  }
  return {solid,move,ground,addProp,update,props,
    steepAt:(x,z)=>slopes.some(r=>Math.abs(r.rise)>.6*r.b && overlaps(r,x,z)),
    surface:(x,z,w,d,type,yaw)=>surfaces.unshift({...rect(x,z,w,d,yaw),type}),
    slope:(x,z,w,d,rise,yaw=0,base=0)=>slopes.push({...rect(x,z,w,d,yaw),rise,base}),
    surfaceAt:(x,z)=>surfaces.find(r=>overlaps(r,x,z))?.type||'grass',
    blocked:(x,z)=>!!grid.get(key(cell(x),cell(z)))?.some(r=>overlaps(r,x,z,radius-.001))
  };
}
