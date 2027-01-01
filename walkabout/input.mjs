const movement=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
export function controls(canvas,active,interrupt) {
  const keys=new Set(),touches=new Map();
  let drag=null,lookX=0,lookY=0;
  function clear() {
    keys.clear(); touches.clear(); drag=null;lookX=lookY=0;
  }
  addEventListener('blur',clear);
  addEventListener('keydown',e=>{
    if(!active()||e.ctrlKey||e.metaKey||e.altKey||!movement.includes(e.code)) return;
    e.preventDefault();
    interrupt();
    keys.add(e.code);
  });
  addEventListener('keyup',e=>keys.delete(e.code));
  canvas.addEventListener('pointerdown',e=>{
    if(!active()||drag||e.button!==0) return;
    canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,id:e.pointerId};
  });
  canvas.addEventListener('pointermove',e=>{
    if(!active()||e.pointerId!==drag?.id) return;
    interrupt();
    const factor=2.9/Math.max(550,Math.min(innerWidth,innerHeight));
    lookX+=(drag.x-e.clientX)*factor;
    lookY+=(drag.y-e.clientY)*factor;
    drag.x=e.clientX;drag.y=e.clientY;
  });
  canvas.addEventListener('lostpointercapture',e=>{if(e.pointerId===drag?.id) drag=null;});
  for(const b of document.querySelectorAll('[data-key]')) {
    b.addEventListener('pointerdown',e=>{
      if(!active()) return;
      e.preventDefault();interrupt();
      touches.set(e.pointerId,b.dataset.key);
      b.setPointerCapture(e.pointerId);
    });
    b.addEventListener('lostpointercapture',e=>touches.delete(e.pointerId));
    b.addEventListener('contextmenu',e=>e.preventDefault());
    b.addEventListener('keydown',e=>{
      if(['Enter',' '].includes(e.key)) {interrupt();keys.add(b.dataset.key);}
    });
    b.addEventListener('keyup',()=>keys.delete(b.dataset.key));
    b.addEventListener('blur',()=>keys.delete(b.dataset.key));
  }
  function read(dt,reduced) {
    const down=(...codes)=>Number(codes.some(c=>keys.has(c)||[...touches.values()].includes(c)));
    const amount=reduced?1:1-Math.exp(-dt*32);
    const move={forward:down('KeyW','ArrowUp')-down('KeyS','ArrowDown'),strafe:down('KeyD')-down('KeyA'),
      turn:down('ArrowLeft')-down('ArrowRight'),lookX:lookX*amount,lookY:lookY*amount};
    lookX-=move.lookX;lookY-=move.lookY;
    return move;
  }
  return {read,clear};
}
