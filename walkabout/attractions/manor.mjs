import * as THREE from '../vendor/three.mjs';
import { interiorDetail, bay, columns, doorway, frame, green, hipRoof, pendant, pi, pot, seat, trim } from './common.mjs';

const ruby = '#872f32', gold = '#dfa95c', linen = '#f9e7cb';
const rooms = [
  [-13,  1, 'Drawing room', '#e9c6a0'], [-7,  1, 'Library', '#719583'],
  [  7,  1, 'Dining room', '#abc1c7'], [13,  1, 'Conservatory', '#cadaad'],
  [-13, -1, 'Rose bedroom', '#dcafad'], [-7, -1, 'Study', '#798f86'],
  [  7, -1, 'Kitchen', '#efe1bb'], [13, -1, 'Blue bedroom', '#a1bbc4']
];

function portico(b) {
  for (const side of [-1,1]) {
    for (const x of [2.35,3.6]) columns(b,x*side,11,3.64,.25);
    b.box(3.57*side,1.86,9.24,.67,3.72,.44,'stone',true);
    b.box(2.41*side,2.13,9.22,.29,.58,.32,'iron');
    b.box(2.41*side,2.14,9.37,.21,.42,.25,'glow');
    b.cylinder(2.41*side,2.52,9.34,.046,.255,.22,'iron',false,4);
    pot(b,side*4.8,10.4,1.34);
  }
  b.box(0,3.94,10.35,8.48,.62,2.94,'stone');
  b.box(0,3.65,10.35,8.79,.12,3.07,trim);
  b.box(0,4.26,10.36,8.92,.16,3.15,trim);
  b.label('WRENFIELD HALL',0,3.96,11.84,5.42,.48,green,linen);

  const pediment = new THREE.Shape();
  pediment.moveTo(-4.37,0); pediment.lineTo(4.37,0); pediment.lineTo(0,1.67); pediment.closePath();
  b.mesh(new THREE.ExtrudeGeometry(pediment,{depth:2.99,bevelEnabled:false}),'stone',0,4.31,8.88);
  for(const side of [-1,1]) b.box(side*2.22,5.16,10.42,4.95,.19,3.24,trim).rotation.z = -side*.365;
  b.cylinder(0,4.97,11.91,.53,.53,.14,'brass',false,32).rotation.x=pi/2;
  b.cylinder(0,4.97,12,.43,.43,.08,green,false,32).rotation.x=pi/2;
  for(let i=0;i<8;i++) {
    const t = i*pi/4;
    b.ball(.18*Math.sin(t),4.97+.18*Math.cos(t),12.05,.043,.18,.02,gold).rotation.z=-t;
  }
}

function shell(b) {
  for(const face of [-1,1]) {
    for(const dir of [-1,1]) {
      for(const x of [5.5,8.5,11.5,14.5]) {
        bay(b,x*dir,9*face,3,4,{facing:face});
        bay(b,x*dir,9*face,3,3.48,{bottom:4,facing:face,solid:false,sill:.64});
      }
      for(const x of [16,4]) {
        b.box(x*dir,3.75,9*face,.49,7.5,.54,'stone');
        for(let i=0;i<15;i++) b.box(x*dir,i*.5+.24,9*face,i%2 ? .83 : .61,.44,.61,trim);
      }
    }
    for (const x of [-2.55,0,2.55]) {
      if (face===-1) bay(b,x,-9,8/3,4,{facing:-1});
      bay(b,x,face*9,8/3,3.48,{bottom:4,facing:face,solid:false,sill:face===1 ? 1.27 : .72,rows:3});
    }
    // The eaves, string course and chimney stacks unify the two wings.
    b.box(0,4,face*9,32.22,.19,.52,trim);
    for (const side of [-1,1]) b.box(side*8.8,.27,face*9,14.4,.38,.47,'stone');
    for (const direction of [-1,1]) {
      const x = direction*12.2;
      b.box(x,9,face*3.1,1.64,3.8,.92,'brick');
      b.box(x,10.93,face*3.1,1.86,.21,1.14,'stone');
      for(const delta of [-.46,0,.46]) {
        b.cylinder(x+delta,11.27,face*3.1,.16,.19,.54,'#99452b');
        b.cylinder(x+delta,11.54,face*3.1,.21,.21,.1,'#77392a');
      }
    }
  }
  doorway(b,9,4,3.2,8);
  for (const dir of [-1,1]) {
    if (dir===1) {
      // The conservatory turns the corner into a full-height glazed east wall.
      b.solid(16,0,.36,18);
      b.box(16,3.75,-3.5,.34,7.5,11,'brick');
      b.box(16,5.55,5.5,.34,3.9,7,'brick');
      b.box(16,.245,5.5,.34,.49,7,'stone');
      b.box(16,2.04,5.5,.05,3.12,7,'glass');
      for(let i=0;i<=10;i++) b.box(16,2.04,2+.7*i,.19,3.13,i%2 ? .055 : .105,trim);
      for(let i=0;i<=4;i++) b.box(16,.49+.777*i,5.5,.17,i%2 ? .052 : .098,7,trim);
    } else b.box(-16,3.75,0,.34,7.5,18,'brick',true);
    b.box(dir*16,4,0,.52,.19,18,trim);
    for(const z of [-6,0,6]) for(const floor of [0,3.8]) {
      if(dir===1 && z===6 && floor===0) continue;
      b.box(dir*16.2,2+floor,z,.09,2.24,1.82,trim);
      b.box(dir*16.26,2+floor,z,.05,2.06,1.68,'#34545d');
      for(const offset of [-.55,0,.55]) b.box(dir*16.31,2+floor+offset,z,.08,.056,1.68,trim);
      b.box(dir*16.31,2+floor,z,.08,2.08,.07,trim);
      b.box(dir*16.3,.87+floor,z,.38,.16,2.1,'stone');
    }
    b.box(dir*10,4,0,12,.18,18,'plaster');
    b.box(dir*10,.01,0,12,.11,18,'oak');
  }
  b.box(0,.01,0,8,.11,18,'tile');
  hipRoof(b,33,19,7.72,2.95,5.8);
  portico(b);
}

function stairs(b) {
  // One continuous slope follows the carpet. The treads remain visible
  // without moving the camera in twenty abrupt increments.
  b.slope(0,-4.58,4.5,5.6,4.1,pi);
  b.slope(0,-8.19,8,1.62,0,0,4.1);
  b.surface(0,-5.39,7.8,7.22,'wood');
  for(let i=0;i<20;i++) {
    const y=.065+(i+1)*.2, z=-1.92-i*.28;
    b.box(0,(y+.05)/2,z,4.5,y-.05,.33,'walnut');
    b.box(0,y,z,4.58,.055,.38,'oak');
    b.box(0,y+.03,z,2.6,.03,.38,ruby);
    b.box(0,y-.08,z+.171,2.6,.2,.02,ruby);
    for(const sign of [-1,1]) {
      b.box(sign*1.17,y+.052,z,.055,.016,.375,gold);
      b.cylinder(sign*2.12,y+.46,z,.032,.061,.92,trim,false,8);
    }
  }
  for(const sign of [-1,1]) {
    b.solid(sign*2.2,-4.42,.36,5.28);
    b.solid(sign*3.15,-1.09,1.94,.18);
    b.solid(sign*3.89,-4.95,.24,7.82);
    b.slope(sign*3.1,-4.24,1.84,6.35,0,0,4.1);
    b.box(sign*2.12,3.09,-4.58,.16,.14,6.87,'walnut').rotation.x=Math.atan(.2/.28);
    b.box(sign*2.12,.68,-1.86,.26,1.28,.26,'walnut');
    b.ball(sign*2.12,1.37,-1.86,.17,.17,.17,'brass');
    b.box(sign*3.15,4,-4.95,1.76,.2,7.83,'oak');
    b.box(sign*3.15,5.02,-1.07,1.77,.13,.13,'walnut');
    b.box(sign*2.36,5.02,-4.07,.13,.13,6.05,'walnut');
    b.box(sign*2.36,4,-4.8,.14,.25,7.52,trim);
    for(let i=0;i<19;i++) b.cylinder(sign*2.36,4.54,-1.31-.32*i,.048,.062,.91,trim,false,8);
    b.box(sign*3.15,2.04,-1.13,1.76,3.87,.13,'plaster');
    b.box(sign*3.15,2.23,-1.04,1.25,1.25,.05,'brass');
    b.picture(sign<0?'harbour.webp':'garden.webp',sign*3.15,2.23,-1,1.14,1.14);
    for(const support of [-2.64,-5.6]) {
      b.box(sign*3.49,3.56,support,1,.19,.2,'walnut').rotation.z=sign*-.72;
      b.box(sign*3.1,3.86,support,1.77,.18,.23,'walnut');
    }
    for(let i=0;i<6;i++) b.cylinder(sign*(2.4+.29*i),4.54,-1.07,.052,.075,.89,trim,false,8);
  }
  b.box(0,4,-8.19,4.56,.19,1.64,'oak');
  for(const side of [-1,1]) {
    // Framed landscapes are visible from the upstairs viewing gallery.
    for(const [i,file] of ['manor.webp','harbour.webp','garden.webp'].entries()){
      const z=-2.26-i*2.46;
      b.box(side*3.825,5.68,z,.12,1.67,1.67,'walnut');
      b.box(side*3.75,5.68,z,.033,1.57,1.57,'brass');
      b.picture(file,side*3.72,5.68,z,1.49,1.49,-side*pi/2);
    }
  }
  // Keep both ends of the gallery clear above the foyer.
  for(const sign of [-1,1]) {
    for(const y of [3.89,7.19]) b.box(sign*3.89,y,0,.25,.18,17.75,trim);
    b.box(sign*3.87,2.19,5.26,.089,2.53,2.53,'walnut');
    b.box(sign*3.81,2.19,5.26,.062,2.46,2.46,'brass');
    b.picture(sign===1?'garden.webp':'harbour.webp',sign*3.76,2.19,5.26,2.32,2.32,-sign*pi/2);
    b.box(sign*15.79,1.96,0,.113,2.36,2.36,'walnut');
    b.picture('manor.webp',sign*15.72,1.96,0,2.21,2.21,-sign*pi/2);
  }

  // Brass and opal glass chandelier hanging in the double-height stair hall.
  b.cylinder(0,5.6,3.8,.04,.04,4,'brass');
  b.ball(0,3.58,3.8,.26,.35,.26,'brass');
  b.mesh(new THREE.TorusGeometry(1.19,.038,6,32),'brass',0,3.7,3.8).rotation.x=pi/2;
  for(let i=0;i<10;i++) {
    const a = i*pi/5, x=1.19*Math.sin(a), z=1.19*Math.cos(a);
    b.cylinder(x,3.82,3.8+z,.075,.055,.26,'brass');
    b.ball(x,4.02,3.8+z,.13,.21,.13,'glow');
    if(i%2===0) b.box(x/2,3.7,3.8+z/2,.06,.05,1.2,'brass',false,a);
  }
  rug(b,0,4.47,3.3,7.7,ruby);
}

function rug(b,x,z,w,d,colour) {
  // Traditional diamond medallions, contrasting keyline and corner borders.
  const field = new THREE.Color(colour).multiplyScalar(.5).getHex();
  for(const [index,m] of [field,gold,field,linen,field].entries()) {
    b.box(x,.073+.004*index,z,w-index*.14,.006,d-index*.14,m);
  }
  for(const side of [-1,1]) {
    for(let k=0;k<16;k++) {
      b.box(x+(k-7.5)*(w-.84)/15,.094,z+side*(d/2-.42),.12,.008,.12,k%2 ? gold : linen,false,pi/4);
      b.box(x+side*(w/2-.42),.094,z+(k-7.5)*(d-.84)/15,.12,.008,.12,k%2 ? gold : linen,false,pi/4);
    }
  }
  for(const offset of [-1,0,1]) {
    const cz=z+offset*d*.22;
    for(const [i,m] of [gold,field,linen,colour].entries()) {
      const span=(.88-.185*i)*(offset ? .68 : 1);
      b.box(x,.096+.004*i,cz,span,.004,span,m,false,pi/4);
    }
    for(const side of [-1,1]) b.box(x+side*.815,.096,cz,.17,.004,.17,gold,false,pi/4);
  }
}

function partitions(b) {
  for(const sign of [-1,1]) {
    for(const x of [-10,-4,4,10]) {
      b.box(x,2,5.31*sign,.2,4,7.38,'plaster',true);
      b.box(x,.52,5.31*sign,.24,.89,7.36,'walnut');
      b.box(x,1,5.31*sign,.32,.095,7.36,'oak');
    }
    b.box(sign*4,3.57,0,.27,1.13,3.37,'plaster');
    b.box(sign*4,5.71,0,.26,3.65,18,'plaster');
    for(const end of [-1,1]) columns(b,sign*4,1.58*end,3.06,.16);
    b.label('Courtyard',sign*4.16,3.31,.01,2.1,.4,green,linen,sign*pi/2);
  }
  for(const [x,face,name,colour] of rooms) {
    const z = 1.7*face;
    for(const side of [-1,1]) {
      b.box(x+side*2.09,1.98,z,1.82,3.96,.2,colour,true);
      b.box(x+side*2.09,.51,z,1.82,.88,.245,'walnut');
      b.box(x+side*2.09,1,z,1.82,.109,.31,'oak');
      b.box(x+side*1.18,1.41,z,.14,2.82,.32,trim);
    }
    b.box(x,3.35,z,6,1.14,.22,colour);
    b.box(x,2.81,z,2.74,.17,.34,trim);
    b.label(name,x,3.13,z-face*.16,2.31,.42,green,linen,face>0?pi:0);
    pendant(b,x,5*face);
    pendant(b,x,0);
    if(name!=='Kitchen' && name!=='Conservatory') rug(b,x,5*face,4.83,4.6,colour);
  }
}

function shelves(b,x,z) {
  b.solid(x,z,.54,3.7);
  b.box(x-.23,1.42,z,.1,2.8,3.7,'walnut');
  for(const s of [-1,1]) b.box(x,1.42,z+1.83*s,.46,2.8,.1,'walnut');
  for(let j=0;j<7;j++) {
    const y=.21+j*.425;
    b.box(x,y,z,.53,.074,3.72,'walnut');
    if (j===6) continue;
    for(let k=0;k<30;k++) {
      const colour = [green,'#794048','#2b4665','#ac7444','#644847'][((k+j)*(k+2)+j)%5];
      const h = .24+((k*7+j)%9)*.012;
      b.box(x+.054,y+h/2+.04,z-1.68+k*.116,.29,h,.104,colour);
      if(k%2) b.box(x+.202,y+.12,z-1.68+k*.116,.008,.025,.097,gold);
    }
  }
}

function table(b,x,z,w,d,material='walnut') {
  b.solid(x,z,w,d);
  b.box(x,.88,z,w,.105,d,material);
  for(const sign of [-1,1]) for(const end of [-1,1]) {
    b.cylinder(x+sign*(w/2-.12),.46,z+end*(d/2-.12),.075,.045,.79,'walnut',false,8);
  }
}

function hearth(b,x,z) {
  b.solid(x,z,.83,2.78);
  b.box(x,.81,z,.56,1.52,2.68,'stone');
  b.box(x+.29,.68,z,.05,1.19,1.82,'iron');
  b.box(x+.09,1.58,z,.88,.15,2.92,'walnut');
  b.box(x+.15,.15,z,.92,.16,2.64,'slate');
  for(const side of [-1,1]) b.box(x+.32,.89,z+side*1.09,.22,1.4,.32,trim);
  // Warm embers behind a wrought-iron grate, under a brass mantel clock.
  const ember = new THREE.MeshStandardMaterial({color:0xa63814,emissive:0xf05914,emissiveIntensity:1.3});
  for(let i=0;i<8;i++) {
    const p=z-.62+i*.177;
    b.ball(x+.36,.34,p,.108,.085,.127,ember);
    b.cylinder(x+.34,.45,p,.008,.083,.173+(i%3)*.11,ember,false,6).rotation.x=.21*(i%3-1);
    b.box(x+.451,.43,p,.027,.38,.026,'iron');
  }
  b.box(x+.451,.55,z,.052,.079,1.59,'iron');
  b.cylinder(x,1.99,z,.32,.32,.2,'brass',false,24).rotation.z=pi/2;
  b.cylinder(x+.11,1.99,z,.25,.25,.03,linen,false,24).rotation.z=pi/2;
  for(let i=0;i<12;i++) {
    const a=i*pi/6;
    b.box(x+.134,1.99+.202*Math.cos(a),z+.202*Math.sin(a),.02,.044,.011,'iron').rotation.x=a;
  }
  b.box(x+.14,2.07,z,.017,.18,.02,'iron');
  b.box(x+.14,1.99,z-.063,.017,.022,.141,'iron');
}

function interiors(b) {
  // West wing, entered from the full-width cross corridor.
  hearth(b,-15.45,5.1);
  seat(b,-12.68,7.17,-1,ruby,2.8);
  seat(b,-11.04,4.06,1,'#5d845f');
  frame(b,'harbour',-11.43,1.91,1.86,1.53);
  shelves(b,-9.53,5.17);
  seat(b,-6.91,7.5,-1,'#8d5340',1.68);
  pot(b,-4.74,7.83,1.3);
  table(b,-5.23,4.09,1.42,.86);
  for(let i=0;i<3;i++) b.box(-5.14,.99+.09*i,4.1,.58,.086,.37,[green,ruby,'#485079'][i],false,i*.24);
  shelves(b,-9.53,-5.54);
  table(b,-6.47,-5.67,2.81,1.19);
  b.box(-6.47,.95,-5.67,1.66,.04,.86,green);
  b.cylinder(-7.48,1.25,-5.67,.036,.063,.6,'brass');
  b.ball(-7.48,1.56,-5.67,.29,.16,.18,green);
  seat(b,-6.46,-7.07,1,'#724430');
  frame(b,'manor',-5.52,1.93,-1.86,1.47,false,-1);

  for(const side of [-1,1]) {
    const x=13*side;
    b.box(x,.36,-7.01,2.47,.56,3.27,'walnut',true);
    b.box(x,.72,-7.01,2.38,.32,3.23,linen);
    b.box(x,.93,-6.45,2.44,.14,2.2,side===1?'#54718c':ruby);
    b.box(x,1,-8.59,2.51,1.53,.15,'walnut');
    for(const i of [-1,1]) {
      b.ball(x+.57*i,.98,-7.92,.54,.17,.41,linen);
      table(b,x+1.88*i,-7.97,.91,.86);
      b.ball(x+1.88*i,1.13,-7.97,.135,.2,.135,'brass');
      b.cylinder(x+1.88*i,1.46,-7.97,.15,.28,.37,'glow');
    }
  }
  // East wing, with a tiled kitchen and sun room.
  table(b,7,5.72,3.8,1.22);
  for(const face of [-1,1]) for(const x of [5.7,7,8.3]) {
    seat(b,x,5.72+1.15*face,-face,'#517a76',.93);
    b.cylinder(x,.955,5.72+.31*face,.215,.17,.04,linen);
    b.cylinder(x+.33,1.055,5.72+.24*face,.066,.052,.21,'brass');
  }
  b.box(13,.065,5.28,5.7,.034,6.97,'tile');
  seat(b,13,7.34,-1,'#748647',2.19);
  for(const side of [-1,1]) for(let i=0;i<3;i++) pot(b,13+2.13*side,3.24+i*2.13,1.16+i*.29);
  b.box(7,.065,-5.28,5.7,.034,6.97,'tile');
  for(let i=0;i<5;i++) {
    const z=-7.81+1.12*i;
    b.box(4.64,.56,z,.94,.95,1.09,green,true);
    b.box(4.64,1.07,z,1.04,.12,1.12,trim);
    b.box(5.14,.79,z,.08,.06,.43,'brass');
    b.cylinder(4.44,1.95,z,.23,.21,.18,'#ae663f').rotation.z=pi/2;
    b.box(4.4,2.27,z,.079,.5,.074,'iron');
  }
  b.box(4.37,2.52,-5.58,.11,.08,5.22,'brass');
  b.box(9.19,.65,-6.95,1.21,1.17,2.37,'iron',true);
  for(const z of [-7.53,-6.37]) {
    b.box(8.56,.63,z,.07,.79,.96,'walnut');
    b.box(8.49,.94,z,.07,.068,.73,'brass');
    b.cylinder(9.17,1.37,z,.31,.25,.28,'#ae663f');
  }
}

export function manor(b) {
  shell(b);
  partitions(b);
  interiorDetail(b,18.5,()=>{
    stairs(b);
    interiors(b);
  });
}
