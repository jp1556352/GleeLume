import * as THREE from '../vendor/three.mjs';
import { batch } from '../batch.mjs';

export const trim = '#eedfc0', green = '#174941', ink = '#152936';
export const pi = Math.PI;
const cream = '#fff4d5';

// Keep small indoor furnishings in a separate batch. Hide them only once
// distant enough to be indistinguishable through the windows. Colliders stay
// registered, so map travel never needs to rebuild a room before entry.
export function interiorDetail(b, extent, draw) {
  // Fixed glazing has one tint and unit-cube geometry. Instance it without
  // touching live door leaves, which have their own animated parent groups.
  const panes=b.group.children.filter(o=>o.isMesh && o.material===b.mat('glass') &&
    o.geometry.type==='BoxGeometry');
  if(panes.length>1) {
    const windows=new THREE.InstancedMesh(panes[0].geometry,panes[0].material,panes.length);
    panes.forEach((pane,i)=>{
      pane.updateMatrix();
      windows.setMatrixAt(i,pane.matrix);
      pane.removeFromParent();
    });
    windows.receiveShadow=true;
    windows.name='Fixed windows';
    b.group.add(windows);
  }
  const start=b.group.children.length;
  draw(b);
  const group=new THREE.Group();
  group.name='Interior detail';
  group.add(...b.group.children.slice(start));
  b.group.add(group);
  batch(group);
  group.userData.live=true;
  const reach=extent+({low:8,medium:12,high:20})[b.quality];
  b.animate((time,weather,visitor)=>{
    const {x,z}=b.group.position;
    const range=(reach+(group.visible ? 2 : 0))*b.group.scale.x;
    group.visible=(visitor.x-x)**2+(visitor.z-z)**2<range*range;
  });
}

// Draw the roof as four planes with a continuous ridge. Distances double as
// texture coordinates so slate keeps its scale between the eaves and cap.
export function hipRoof(b, w, d, base, rise, inset, material = 'slate') {
  const corner = [[-w/2,d/2], [w/2,d/2], [w/2,-d/2], [-w/2,-d/2]];
  const ridge = w / 2 - inset;
  const points = [], uv = [];
  for (let i = 0; i < 4; i++) {
    const a = corner[i], c = corner[(i + 1) % 4];
    const side = i % 2;
    const length = side ? d : w;
    const slope = Math.hypot(side ? inset : d/2, rise);
    const high = i < 2 ? ridge : -ridge;
    points.push(a[0],0,a[1], c[0],0,c[1], high,rise,0);
    uv.push(0,0, length/3,0, (side ? d/2 : w-inset)/3,slope/3);
    if (!side && ridge) {
      points.push(a[0],0,a[1], high,rise,0, -high,rise,0);
      uv.push(0,0, (w-inset)/3,slope/3, inset/3,slope/3);
    }
  }
  const roof = new THREE.BufferGeometry();
  roof.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  roof.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  roof.computeVertexNormals();
  b.mesh(roof,material,0,base,0);
  b.box(0,base-.12,0,w,.23,d,trim);
  if (ridge) b.box(0,base+rise,0,ridge*2+.15,.14,.22,material);
}

// Sash windows sit in actual openings. A single collision strip covers a bay,
// including its glass and low sill, independent of fine glazing bars.
export function bay(b, x, z, width, height, {
  bottom = 0, sill = .78, top = height - .65, pane = width * .60,
  frame = trim, wall = 'brick', columns = 3, rows = 4, solid = true, facing = 1
} = {}) {
  if (solid) b.solid(x,z,width,.36);
  const h = top - sill;
  const y = bottom + sill + h/2;
  const post = (width - pane)/2;
  for (const side of [-1,1]) {
    b.box(x+side*(width-post)/2,bottom+height/2,z,post,height,.32,wall);
    b.box(x+side*pane/2,y,z,.12,h,.38,frame);
  }
  b.box(x,bottom+sill/2,z,pane,sill,.32,wall);
  b.box(x,bottom+(height+top)/2,z,pane,height-top,.32,wall);
  b.box(x,y,z,pane,.999*h,.045,'glass');
  for (let k=1;k<columns;k++) b.box(x+pane*(k/columns-.5),y,z,.044,h,.12,frame);
  for (let k=1;k<rows;k++) b.box(x,bottom+sill+h*k/rows,z,pane,k*2===rows ? .075 : .043,.12,frame);
  for (const offset of [sill, top]) b.box(x,bottom+offset,z+facing*.055,pane+.36,.135,.52,frame);
  if (wall === 'brick') {
    b.box(x,bottom+top+.13,z+facing*.19,pane+.23,.11,.12,'stone');
    b.box(x,bottom+top+.14,z+facing*.25,.25,.3,.11,trim);
  }
}

export function doorway(b,z,h,opening,width,material='walnut',surround='brick',frame=trim) {
  const lintel = 2.8;
  b.box(0,(h+lintel)/2,z,width,h-lintel,.34,surround);
  for (const side of [-1,1]) {
    const post = (width - opening)/2;
    b.box(side*(width-post)/2,lintel/2,z,post,lintel,.34,surround,true);
    b.box(side*opening/2,lintel/2,z,.18,lintel,.54,frame);
    b.box(side*opening/2,lintel,z,.35,.18,.64,frame);
  }
  b.box(0,lintel+.06,z,opening+.42,.2,.51,frame);
  b.label('Exit to courtyard',0,lintel+.32,z-.27,2.28,.35,green,cream,pi);
  b.door(0,z,opening,lintel,material);
}

export function columns(b,x,z,h,r=.23,material='stone') {
  b.solid(x,z,r*2.8,r*2.8);
  b.cylinder(x,h/2,z,r*.82,r,h-.38,material);
  for (const side of [0,1]) {
    const y = side ? h : 0, dir = side ? -1 : 1;
    b.box(x,y+dir*.11,z,r*2.9,.22,r*2.9,material);
    b.cylinder(x,y+dir*.25,z,r*1.24,r*1.24,.12,trim);
    b.cylinder(x,y+dir*.36,z,r*1.04,r*1.04,.075,trim);
  }
}

export function pendant(b,x,z,y=3.1,ceiling=4) {
  b.cylinder(x,(ceiling+y)/2,z,.017,.017,ceiling-y,'iron',false,8);
  b.cylinder(x,y+.05,z,.11,.28,.17,'brass');
  b.ball(x,y-.08,z,.21,.17,.21,'glow');
}

export function pot(b,x,z,scale=1) {
  b.solid(x,z,.58*scale,.58*scale);
  b.cylinder(x,.32*scale,z,.34*scale,.21*scale,.56*scale,'#a85a38');
  b.cylinder(x,.6*scale,z,.38*scale,.38*scale,.09*scale,'#b46944');
  b.cylinder(x,.65*scale,z,.33*scale,.33*scale,.02*scale,'#533b24');
  for (let j=0;j<11;j++) {
    const a = j*2.4, r = (.04+.025*j)*scale;
    const leaf = b.ball(x+Math.sin(a)*r,(1.15-j*.03)*scale,z+Math.cos(a)*r,
      .095*scale,.5*scale,.055*scale,['#3c6f39','#628943','#215037'][j%3]);
    leaf.rotation.set(.11*j,a,0,'YXZ');
  }
}

export function frame(b,file,x,y,z,w,puzzle=false,facing=1) {
  b.box(x,y,z,w+.2,w+.2,.106,'walnut');
  b.box(x,y,z+facing*.066,w+.13,w+.13,.036,'brass');
  b.picture(file+'.webp',x,y,z+facing*.09,w,w,facing===1 ? 0 : pi);
  if (puzzle) for (const offset of [-.25,0,.25]) {
    b.box(x+offset*w,y,z+facing*.101,.018,w,.02,ink);
    b.box(x,y+offset*w,z+facing*.102,w,.018,.02,ink);
  }
}

export function seat(b,x,z,face,colour,width=1.32) {
  b.solid(x,z,width,.85);
  for (const side of [-1,1]) {
    for (const end of [-1,1]) b.cylinder(x+side*(width/2-.14),.19,z+end*.29,.055,.041,.32,'walnut',false,8);
    b.box(x+side*(width/2-.11),.61,z,.19,.37,.82,colour);
    b.ball(x+side*(width/2-.11),.78,z,.125,.12,.43,colour);
  }
  b.box(x,.39,z,width,.21,.8,'walnut');
  b.box(x,.55,z,width-.24,.18,.79,colour);
  b.box(x,.81,z-face*.35,width,.74,.22,colour).rotation.x=-.1*face;
  for(let i=-1;i<=1;i++) b.ball(x+i*width*.23,.91,z-face*.23,.026,.026,.026,'brass');
}

export function bench(b,x,z,face=1,width=3.5) {
  b.solid(x,z,width,.84);
  for (const dir of [-1,1]) {
    const cx=x+dir*(width*.5-.25);
    for (const side of [-1,1]) b.box(cx,.27,z+side*.27,.085,.51,.09,'iron');
    b.box(cx,.48,z,.11,.075,.76,'iron');
    b.box(cx,.81,z-face*.35,.08,.68,.085,'iron');
  }
  for(let i=0;i<4;i++) {
    b.box(x,.55,z+(i-1.5)*.175,width,.065,.15,'oak');
    b.box(x,.69+.147*i,z-face*.32,width,.12,.06,'oak');
  }
}
