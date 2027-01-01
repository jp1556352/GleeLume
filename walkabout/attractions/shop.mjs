import { CanvasTexture, CylinderGeometry, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from '../vendor/three.mjs';
import { interiorDetail, bay, doorway, green, hipRoof, ink, pendant, pi, trim } from './common.mjs';

const gold='#e1bc70', cream='#fff2cf', red='#a63b2f';

function frontage(b) {
  b.box(0,.008,0,16,.1,14,'tile');
  doorway(b,7,4.3,3,4,green,green,gold);
  for(const dir of [-1,1]) {
    bay(b,dir*5,7,6,4.3,{sill:.59,top:3.04,pane:5.52,wall:green,frame:green,rows:2,columns:4});
    b.box(dir*8,2.15,0,.32,4.3,14,'brick',true);
    b.box(dir*8,3.9,0,.48,.33,14.5,trim);
    b.box(dir*7.86,2.18,7.25,.46,4.34,.46,green,true);
    for(const y of [.34,3.61,4.16]) b.box(dir*7.86,y,7.25,.59,.115,.59,gold);
    for(let j=0;j<14;j++) {
      const x=dir*(2.05+(j+.5)*.392), stripe=j%2?cream:green;
      b.box(x,3.08,7.99,.394,.097,1.95,stripe).rotation.x=.31;
      b.box(x,2.66,8.91,.393,.23,.086,stripe);
      b.cylinder(x,2.54,8.91,.194,.194,.086,stripe).rotation.x=pi/2;
    }
    for(let i=0;i<3;i++) b.box(dir*(3.2+1.94*i),.35,7.19,1.7,.33,.09,'#0b372d');
  }
  b.box(0,2.16,-7,16,4.32,.32,'brick',true);
  b.box(0,3.9,7.21,16.19,.94,.39,green);
  for(const y of [3.48,4.29]) b.box(0,y,7.45,16.34,.087,.11,gold);
  b.label('MARKET BASKET',0,3.9,7.424,6.55,.73,green,cream);
  b.label('Fruit & veg',-5.5,3.91,7.424,2.65,.48,green,gold);
  b.label('Village grocer',5.5,3.91,7.424,3.13,.48,green,gold);
  hipRoof(b,16.93,14.93,4.54,2.58,3.66);
  b.box(-5.39,6.09,-2.87,1.1,2.3,.74,'brick');
  b.box(-5.39,7.25,-2.87,1.28,.19,.93,'stone');
  for(const x of [-5.62,-5.16]) b.cylinder(x,7.62,-2.87,.17,.2,.56,'#a6482e');
  for(const x of [-4.5,0,4.5]) for(const z of [-4.5,0,4.5]) pendant(b,x,z,3.17,4.36);
}

const produce=[
  ['Apples   60p', '#a92427'],['Oranges   45p', '#f28416'],
  ['Pears   50p', '#a3b242'],['Lemons   30p', '#efd340']
];

function crate(b,x,z,kind) {
  const [text,colour]=produce[kind];
  b.box(x,.45,z,2.1,.88,1.02,'walnut',true);
  for(let y=.2;y<1.08;y+=.18) b.box(x,y,z+.5,2.14,.145,.05,'oak');
  for(const d of [-1,1]) b.box(x+d*1.03,.55,z,.075,1.06,1.05,'oak');
  b.box(x,.95,z-.49,2.16,.22,.065,'oak');
  for(let i=0;i<7;i++) for(let row=0;row<3;row++) {
    const cx=x-.81+.27*i, cz=z-.29+row*.28;
    const cy=1.003+((row*3+i)%5)*.012;
    b.ball(cx,cy,cz,.139,.131,.138,colour);
    if(kind===2) b.ball(cx,cy+.087,cz,.094,.097,.089,colour);
    if(kind%2===0) b.ball(cx+.025,cy+.14+(kind===2 ? .029 : 0),cz,.057,.016,.031,'#3e732b').rotation.z=.42;
  }
  b.label(text,x,.71,z+.545,1.46,.36,ink,cream);
}

const stock=[
  ['Pantry', ['#a13f38','#da9c3f','#ddc89f','#74928b'], 'Oats   £1.20'],
  ['Preserves', ['#5f1c29','#6e3e2c','#bb5722','#8f3321'], 'Jam   £1.40'],
  ['Baking', ['#e2b866','#af7b57','#b9c5d7','#759687'], 'Flour   95p'],
  ['Drinks', ['#e4b84e','#d66a29','#9a4d53','#89a740'], 'Juice   £1.30']
];

// Sixteen original pack designs share one small texture and one material.
// These faces are batched with the shelves and culled outside the shop.
function packaging(b) {
  const names=[
    ['Oats','Pasta','Rice','Tea'],
    ['Plum','Fig','Orange','Berry'],
    ['Flour','Cocoa','Sugar','Cornflour'],
    ['Lemon','Orange','Apple','Pear']
  ];
  const faces=[];
  let map=null;
  if(typeof document!=='undefined') {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=b.quality==='low'?512:1024;
    const g=canvas.getContext('2d');
    g.scale(canvas.width/1024,canvas.height/1024);
    for(const [row,items] of names.entries()) for(const [col,name] of items.entries()){
      g.save();
      g.translate(256*col,256*row);
      const colour=stock[row][1][col];
      const top=g.createLinearGradient(0,0,256,0);
      top.addColorStop(0,'#00000048');top.addColorStop(.32,'#ffffff15');top.addColorStop(.8,'#ffffff00');top.addColorStop(1,'#0000003a');
      g.fillStyle=colour;g.fillRect(0,0,256,256);
      g.fillStyle=cream;g.fillRect(0,42,256,111);
      g.fillStyle=green;g.fillRect(0,35,256,6);g.fillRect(0,153,256,6);
      g.textAlign='center';g.font='bold 18px "Atkinson Hyperlegible", sans-serif';
      g.fillText('VILLAGE GROCER',128,70);
      g.font='bold 55px Georgia, serif';g.fillText(name,128,128,227);
      if(row===1 || row===3) {
        for(const x of [108,145]) {
          g.fillStyle=cream;g.beginPath();g.arc(x,208,25,0,2*pi);g.fill();
          g.fillStyle=green;g.beginPath();g.ellipse(x+11,180,14,6,-.54,0,2*pi);g.fill();
        }
      } else {
        g.fillStyle=cream;
        for(const x of [92,128,164]) {
          g.fillRect(x-2,173,4,62);
          for(let i=0;i<3;i++) for(const s of [-1,1]) {
            g.beginPath();g.ellipse(x+s*7,181+i*16,9,4,s*.83,0,2*pi);g.fill();
          }
        }
      }
      g.fillStyle=top;g.fillRect(0,0,256,256);
      g.restore();
    }
    map=new CanvasTexture(canvas);
    map.colorSpace=SRGBColorSpace;
    map.anisotropy=4;
  }
  const print=new MeshStandardMaterial({map,roughness:.62});
  return (row,col,x,y,z,side,width,height)=>{
    const index=row*4+col;
    if(!faces[index]) {
      // Follow the jar or bottle surface so labels stay attached from the side.
      const geo=row%2 ? new CylinderGeometry(1,1,1,8,1,true,-.73,1.46) : new PlaneGeometry(1,1);
      const uv=geo.attributes.uv;
      for(let i=0;i<uv.count;i++) {
        uv.setXY(i,(col+.02+uv.getX(i)*.96)/4,(3-row+.02+uv.getY(i)*.96)/4);
      }
      faces[index]=geo;
    }
    const front=b.mesh(faces[index],print,x,y,z);
    front.scale.set(width,height,row%2?width:1);
    front.rotation.y=side>0?0:pi;
    front.castShadow=false;
  };
}

function shelf(b,x,z,kind,print) {
  const [name, colours, cost]=stock[kind];
  b.solid(x,z,3.51,1.05);
  b.box(x,.95,z,3.4,1.73,.055,'walnut');
  for(const sign of [-1,1]) b.box(x+sign*1.7,.91,z,.094,1.68,.99,'oak');
  for(let j=0;j<=4;j++) {
    const y=.21+.38*j;
    b.box(x,y,z,3.55,.07,1.05,'oak');
    if(j===4) continue;
    for(const side of [-1,1]) for(let col=0;col<10;col++) {
      const px=x-1.43+col*.316,pz=z+(.286+.017*Math.sin(4*col+j))*side;
      const variant=(j+Math.floor(col/3))%4,m=colours[variant];
      if(kind===1) {
        b.cylinder(px,y+.151,pz,.117,.117,.23,m,false,10);
        b.cylinder(px,y+.155,pz,.12,.12,.105,cream,false,10);
        b.cylinder(px,y+.276,pz,.113,.113,.034,'brass',false,10);
        print(kind,variant,px,y+.155,pz,side,.122,.11);
      } else if(kind===3) {
        b.cylinder(px,y+.144,pz,.102,.107,.207,m,false,12);
        b.cylinder(px,y+.269,pz,.053,.102,.047,m,false,12);
        b.cylinder(px,y+.308,pz,.056,.056,.037,green,false,12);
        print(kind,variant,px,y+.15,pz,side,.109,.143);
      } else {
        const w=.236+variant*.013,h=.296-variant*.019;
        b.box(px,y+.036+h/2,pz,w,h,.295,m);
        print(kind,variant,px,y+.036+h/2,pz+.149*side,side,w,h);
      }
    }
  }
  for(const dx of [-.72,.72]) b.box(x+dx,1.83,z,.065,.18,.072,'brass');
  b.label(name,x,2.06,z+.072,1.94,.36,green,cream);
  b.box(x,2.06,z,1.98,.36,.132,green);
  b.label(cost,x,.97,z+.551,1.32,.18,cream,ink);
}

function chillers(b) {
  b.solid(0,-6.25,10.14,1.23);
  b.box(0,1.44,-6.74,10,2.71,.16,trim);
  for(const x of [-5,-2.5,0,2.5,5]) b.box(x,1.43,-6.24,.084,2.74,1.14,ink);
  for(let row=0;row<4;row++) {
    const y=.25+row*.54;
    b.box(0,y,-6.26,10,.098,1.21,trim);
    for(let i=0;i<32;i++) {
      const x=-4.84+i*.312;
      b.cylinder(x,y+.25,-6.07,.096,.113,.39,cream,false,8);
      const band=['#44765b','#42669a','#b5522d','#8d6fa9'][Math.floor(i/8)];
      b.cylinder(x,y+.24,-6.07,.113,.113,.145,band,false,8);
      b.cylinder(x,y+.47,-6.07,.066,.066,.062,band,false,8);
    }
  }
  b.box(0,1.32,-5.7,9.96,2.43,.027,'glass');
  b.box(0,2.53,-6.25,10,.47,1.24,green);
  b.box(0,2.28,-5.71,9.85,.066,.074,'glow');
  b.label('Dairy',0,2.53,-5.61,2.25,.38,green,cream);
}

function checkout(b) {
  b.box(4.7,.55,4.96,3.88,1.03,1.31,green,true);
  b.box(4.7,1.09,4.96,4,.124,1.46,'oak');
  b.box(5.17,1.17,4.96,2.67,.056,1.08,ink);
  b.label('Checkout',4.7,.77,5.63,2.02,.43,green,cream);
  b.box(3.34,1.28,4.96,.79,.25,.76,ink);
  b.box(3.34,1.57,4.96,.73,.39,.41,'iron');
  b.box(3.34,1.6,5.179,.59,.22,.043,'#6b917e');
  for (let i=0;i<4;i++) {
    const y=.34+i*.115;
    b.cylinder(-2.76,y,5.33,.413,.33,.45,'oak',false,24);
    b.cylinder(-2.76,y+.22,5.33,.428,.428,.066,'walnut',false,24);
    if(i===3) {
      b.cylinder(-2.76,y+.253,5.33,.39,.39,.011,'#573b23');
      for(let k=0;k<12;k++) b.box(-2.76+.39*Math.cos(k*pi/11),y+.24+.33*Math.sin(k*pi/11),5.33,.121,.043,.06,'walnut').rotation.z=pi/2+k*pi/11;
    }
  }
  b.solid(-2.76,5.33,.84,.84);
}

export function shop(b) {
  frontage(b);
  for(let i=0;i<4;i++) {
    const side=i<2?-1:1;
    crate(b,side*(3.61+(i%2)*2.39),8.24,i);
  }
  interiorDetail(b,11,()=>{
    const print=packaging(b);
    for(let i=0;i<4;i++) shelf(b,i<2 ? -4.42 : 4.42,i%2===0 ? -2.82 : .78,i,print);
    crate(b,-5.55,5.44,1);
    chillers(b);
    checkout(b);
  });
}
