import * as THREE from '../vendor/three.mjs';
import { bench, columns, green, ink, pi, pot, trim } from './common.mjs';

export const squareSize = 2.2;
export function squareAt(row,col) {
  return row*10 + (row%2 ? 10-col : col+1);
}

// One diffuse map, one draw call, with legible numerals in alternating
// directions along the rows. The visitor enters from the +Z end.
function enamel(b) {
  const colours=['#9bd9c3','#f9ce6e','#94c5d9','#efaa95','#b7b5d9'];
  b.box(0,.012,0,22.28,.096,22.28,ink);
  if (typeof document==='undefined') return;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = b.quality==='low' ? 1024 : 2048;
  const ctx = canvas.getContext('2d');
  const unit=canvas.width/10;
  ctx.fillStyle=ink;
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.scale(unit,unit);
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  for(let row=0;row<10;row++) for(let col=0;col<10;col++) {
    const n=squareAt(row,col);
    ctx.fillStyle=colours[(col+2*row)%5];
    ctx.fillRect(col+.006,9-row+.006,.988,.988);
    ctx.strokeStyle='#ffffffb0';
    ctx.lineWidth=.012;
    ctx.strokeRect(col+.045,9-row+.045,.91,.91);
    ctx.fillStyle='#fff6dc';
    ctx.beginPath();
    ctx.arc(col+.5,9.5-row,.307,0,pi*2);
    ctx.fill();
    ctx.fillStyle='#121f38';
    ctx.font='bold 1px "Atkinson Hyperlegible", Arial, sans-serif';
    ctx.save();
    ctx.translate(col+.5,9.519-row);
    const scale=n===100 ? .294 : .415;
    ctx.scale(scale,scale);
    ctx.fillText(String(n),0,0,1.82);
    ctx.restore();
  }
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  b.mesh(new THREE.PlaneGeometry(22,22),new THREE.MeshStandardMaterial({
    map,roughness:.69
  }),0,.067,0).rotation.x=-pi/2;
}

// Flush relief set in the tile borders. No rail or coil covers a numeral
// and none is a physics obstacle.
function snake(b,x,start,end,colour) {
  const points=[];
  for(let k=0;k<=32;k++) {
    points.push(new THREE.Vector3(x+.19*Math.sin(k*pi/4),.073,start+(end-start)*k/32));
  }
  const curve=new THREE.CatmullRomCurve3(points);
  b.mesh(new THREE.TubeGeometry(curve,80,.151,10,false),colour);
  for(let k=0;k<22;k++) {
    const p=curve.getPoint((k+.5)/22);
    b.ball(p.x,.219,p.z,.067,.018,.071,'#ffda80');
  }
  b.ball(x,.141,start,.287,.145,.346,colour);
  for(const dx of [-.12,.12]) {
    b.ball(x+dx,.246,start+.119,.079,.062,.093,trim);
    b.ball(x+dx,.30,start+.139,.037,.024,.044,ink);
  }
  b.box(x,.104,start+.391,.048,.035,.22,'#b23335');
}

function ladder(b,x,z,length) {
  for(const sign of [-1,1]) b.box(x+sign*.286,.121,z,.094,.095,length,'walnut');
  for(let k=0;k<=Math.floor(length/.46);k++) {
    b.cylinder(x,.159,z+.19-length/2+k*.45,.041,.041,.586,'brass',false,8).rotation.z=pi/2;
  }
}

export function board(b) {
  enamel(b);
  snake(b,-6.6,-.18,-8.87,'#28663f');
  snake(b,-2.2,9.36,2.1,'#81364c');
  snake(b,2.2,1.19,-8.67,'#255e7a');
  snake(b,6.6,7.17,-1.71,'#9a341d');
  for(const [x,z,length] of [[-8.8,4,8],[-4.4,-3.6,7],[0,4.3,6],[4.4,-4.2,8],[8.8,5.5,6]]) {
    ladder(b,x,z,length);
  }
  for(const side of [-1,1]) {
    columns(b,side*3.39,12.5,3.1,.173);
    pot(b,side*4.45,12.5,1.32);
    b.die(8*side,12.56,1.24);
    bench(b,side*5.46,-12.66,1,3.88);
    for(const z of [-8,-4,4,8]) pot(b,12.52*side,z,1.62);
  }
  b.box(0,3.56,12.5,7.75,.93,.28,green);
  b.box(0,4.06,12.5,7.97,.11,.49,'brass');
  b.label('Rise & Roll',0,3.57,12.652,5.12,.79,green,trim);
  b.label('Courtyard',0,3.57,12.348,4.31,.76,green,trim,pi);
}
