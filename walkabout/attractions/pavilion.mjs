import * as THREE from '../vendor/three.mjs';
import { interiorDetail, bay, columns, doorway, frame, green, ink, pendant, pi, pot, seat, trim } from './common.mjs';

const copper = '#367668', cream='#ffeabf';
const tesserae = ['#2f6879','#cf7846','#328c82','#eac473','#883b46','#e5b694','#255263'];

// The skipped tile and shifted rows recall the sliding pictures.
function mosaic(b, cx, y, z, count, rows, pitch, yaw=0) {
  const sin=Math.sin(yaw), cos=Math.cos(yaw);
  for(let row=0;row<rows;row++) for(let col=0;col<count;col++) {
    if(row===1 && col===count-2) continue;
    const u=(col-(count-1)/2)*pitch;
    const colour=tesserae[(col+row*3+(col>count/2?1:0))%tesserae.length];
    b.box(cx+u*cos,y+pitch*row,z-u*sin,pitch*.94,pitch*.94,.06,colour,false,yaw);
  }
}

function roof(b) {
  b.box(0,4.846,0,19.4,.18,17.31,trim);
  // A single hipped copper roof with tapered ribs following the four seams.
  const corners = [[-1,1],[1,1],[1,-1],[-1,-1]];
  const eave = corners.map(([x,z]) => new THREE.Vector3(9.7*x,4.927,8.65*z));
  const ridge = corners.map(([x,z]) => new THREE.Vector3(4.47*x,6.54,2.48*z));
  const profile = [], uv = [];
  for(let i=0;i<4;i++) {
    const next = (i+1)%4;
    for(const p of [eave[i], eave[next], ridge[next], ridge[next], ridge[i], eave[i]]) {
      profile.push(p.x,p.y,p.z);
      uv.push(p.x*.1,p.z*.1);
    }
    for(let k=0;k<10;k++) {
      const a=eave[i].clone().lerp(eave[next],k/10);
      const c=ridge[i].clone().lerp(ridge[next],k/10);
      const rib=b.cylinder((a.x+c.x)/2,(a.y+c.y)/2,(a.z+c.z)/2,.038,.041,
        a.distanceTo(c),'brass',false,6);
      rib.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),c.sub(a).normalize());
    }
  }
  const panels=new THREE.BufferGeometry();
  panels.setAttribute('position',new THREE.Float32BufferAttribute(profile,3));
  panels.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  panels.computeVertexNormals();
  b.mesh(panels,copper);
  for(const side of [-1,1]) {
    b.box(0,4.72,side*8.32,18.89,.22,.43,ink);
    b.box(side*9.3,4.72,0,.46,.22,16.87,ink);
  }
  // Square lantern with a patinated copper cupola.
  b.box(0,6.59,0,9.15,.21,5.03,trim);
  b.box(0,7.13,0,8.54,1.02,4.52,'glass');
  for(const sign of [-1,1]) {
    for(let i=-6;i<=6;i++) b.box(i*.706,7.13,sign*2.26,.074,1.04,.127,trim);
    for(let i=-3;i<=3;i++) b.box(sign*4.26,7.13,i*.727,.127,1.04,.076,trim);
  }
  b.box(0,7.69,0,9.11,.19,5.03,ink);
  b.mesh(new THREE.SphereGeometry(1,32,12,0,pi*2,0,pi/2),copper,0,7.78,0).scale.set(4.45,2,2.46);
  b.cylinder(0,10.11,0,.049,.178,.82,'brass');
  b.ball(0,10.58,0,.164,.164,.164,'brass');
}

function facade(b) {
  doorway(b,8,4.73,3,4,'glass','stone',ink);
  b.box(0,2.34,-8,18,4.68,.32,'plaster',true);
  for(const side of [-1,1]) {
    b.box(side*9,2.34,0,.32,4.68,16,'stone',true);
    bay(b,side*5.5,8,7,4.68,{sill:.63,top:3.65,wall:'stone',pane:5.9,rows:3,columns:5,frame:ink});
    mosaic(b,side*5.5,4.05,8.19,23,2,.281);
    for(const x of [2.08,8.77]) columns(b,side*x,8.47,4.65,.23);
    for(const z of [-6,-2,2,6]) {
      b.box(side*9.18,2.19,z,.12,3.51,3.47,ink);
      mosaic(b,side*9.26,.69,z,10,10,.336,side*pi/2);
    }
    pot(b,side*3.41,9.06,1.47);
    b.box(side*5.59,4.31,0,.21,.93,16,'oak');
    for(const z of [-4,2,6]) pendant(b,side*5.59,z,3.46,4.17);
  }
  b.box(0,3.69,8.57,5.85,.92,.23,ink);
  for(const y of [3.23,4.17]) b.box(0,y,8.59,5.99,.084,.28,'brass');
  b.label('Puzzle Pavilion',0,3.7,8.697,5.24,.74,ink,cream);
  b.box(0,3.19,8.34,5.84,.09,.6,ink);
  roof(b);
}

function gallery(b) {
  for(let i=-8;i<=8;i++) for(let j=-7;j<=7;j++) {
    if(Math.abs(i)!==7 && Math.abs(j)!==6 && Math.hypot(i,j)>3.4) continue;
    b.box(i,.063,j,.65,.01,.65,tesserae[(i*i+j*j)%7],false,pi/4);
  }
  // Large completed pictures, surrounded by the original enamel relief.
  for(const [x,file] of [[-5.5,'garden'],[0,'manor'],[5.5,'harbour']]) {
    frame(b,file,x,2.15,-7.72,3.24,true);
    mosaic(b,x,4.26,-7.77,13,1,.31);
  }
  for(const sign of [-1,1]) {
    for(const z of [-3.8,3.8]) {
      b.box(sign*8.78,2.33,z,.13,3.85,4.12,green);
      mosaic(b,sign*8.68,.7,z,10,10,.36,-sign*pi/2);
      seat(b,sign*6.34,z,-Math.sign(z),'#39746d',2.31);
    }
    // A second pair of pictures occupies the spaces between the mosaic walls.
    const artX=sign*8.78;
    b.box(artX,2.1,0,.11,3.18,3.18,'walnut');
    b.picture(sign<0?'board.webp':'games.webp',artX-sign*.064,2.1,0,3,3,-sign*pi/2);
    for(const offset of [-.75,0,.75]) {
      b.box(artX-sign*.084,2.1,offset,.021,3,.019,trim);
      b.box(artX-sign*.084,2.1+offset,0,.021,.019,3,trim);
    }
    const x=sign*4.6;
    b.cylinder(x,.51,0,.87,1.02,.94,'stone',true,8);
    b.cylinder(x,1.01,0,.995,.995,.13,'brass',false,8);
    const knot=new THREE.TorusKnotGeometry(.67,.112,90,9,sign===1?2:3,sign===1?3:4);
    b.mesh(knot,sign===1?'brass':copper,x,2.04,0);
  }
  pendant(b,0,0,3.51,4.81);
}

export function pavilion(b) {
  facade(b);
  b.box(0,.008,0,18,.102,16,'tile');
  interiorDetail(b,12.1,gallery);
}
