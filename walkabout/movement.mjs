const limit=(v,a,b)=>Math.max(a,Math.min(v,b));
export const start={x:0,z:10,yaw:0,pitch:0};
export function locate(p,dest=start) {
  Object.assign(p,{vx:0,vz:0,vy:0,y:0,turn:0,pitch:0,speed:0},dest);
  return p;
}

export function walk(p,input,dt,physics,settings) {
  if (![p.x,p.y,p.z,p.yaw,p.pitch,p.vx,p.vz].every(Number.isFinite) ||
      Math.abs(p.x)>82 || Math.abs(p.z)>82 || p.y < -2 || p.y>6) locate(p);
  const {reduced,sensitivity,speed}=settings;
  const surface=physics.surfaceAt(p.x,p.z);
  const rate=surface==='grass'?16:surface==='gravel'?14:11;
  const a=reduced ? 1 : 1-Math.exp(-dt*rate);
  p.turn+=(input.turn*1.22*sensitivity-p.turn)*a;
  p.yaw+=p.turn*dt+input.lookX*sensitivity;
  p.pitch=limit(p.pitch+input.lookY*sensitivity,-1.24,1.1);
  const dx=input.strafe,dz=input.forward;
  const climbing=physics.steepAt(p.x,p.z);
  const pace=speed*(climbing?.57:surface==='grass'?.88:1)/Math.max(1,Math.hypot(dx,dz));
  const s=Math.sin(p.yaw),c=Math.cos(p.yaw);
  p.vx+=(pace*(dx*c-dz*s)-p.vx)*a;
  p.vz+=(pace*(-dx*s-dz*c)-p.vz)*a;
  const x=p.x,z=p.z;
  physics.move(p,dt*p.vx,dt*p.vz,dt);
  p.speed=dt ? Math.hypot(p.x-x,p.z-z)/dt : 0;
  return surface;
}
