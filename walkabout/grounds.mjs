import * as T from './vendor/three.mjs';
import { randomStream, nursery } from './foliage.mjs';
import { bench } from './attractions/common.mjs';
import { destinations, reserved } from './world.mjs';

const pi = Math.PI, tau = 2 * pi, sides = [-1, 1];
const cream = '#efdfbf', bottle = '#184237', rose = '#ce4468', maize = '#ffd867', lilac = '#ad92ed';
const point = (x, y, z) => new T.Vector3(x, y, z);

// Distances are metres. The central quadrangle connects the four front doors.
// Outlying loops return visitors to the same paved route without dead ends.
export const walks = [
  [[-19, -35], [-19, 34]],
  [[-19, -19], [19, -19], [19, 19], [-19, 19]],
  [[-19, -35], [-39, -35], [-50, -35], [-50, -23], [-43, -15], [-43, -3], [-54, -3]],
  [[-19, -35], [-19, -57], [-31, -57]],
  [[-50, -35], [-63, -41], [-69, -28], [-66, -15], [-62, -3], [-54, -3]],
  [[-43, -3], [-43, 16], [-49, 31], [-49, 42], [-40, 49], [-26, 43], [-19, 34]],
  [[-19, 34], [-37, 34], [-49, 31], [-62, 23], [-70, 36], [-65, 55], [-48, 64], [-40, 49]],
  [[19, -19], [35, -19], [35, -40], [44, -48], [54, -48], [60, -35], [60, -16], [53, -7], [53, 11]],
  [[35, -40], [23, -52], [3, -52], [-19, -57]],
  [[41, 11], [41, 0], [53, 0]],
  [[19, 19], [31, 19], [39, 11], [53, 11], [53, 13]],
  [[53, 37], [53, 42], [43, 55], [36, 55]],
  [[53, 42], [34, 39], [28, 32], [31, 19]],
  [[-26, 43], [-13, 55], [0, 55], [8, 65], [30, 72], [43, 55]],
  [[0, 48], [0, 55]],
];

function ruralBackdrop(b, plants, random) {
  // Pasture rolls away beyond the walkable fence line. The square infield
  // stays level right up to the boundary and has its own ground texture.
  const count = b.quality==='low' ? 28 : 64;
  const hills = new T.PlaneGeometry(424, 424, count, count).rotateX(-pi / 2);
  const position = hills.attributes.position;
  const colors = [];
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    const distance = Math.max(Math.abs(x), Math.abs(z));
    const height = 10 + 5 * Math.sin(x * .055 + z * .043) + 4 * Math.cos(z * .071 - x * .032);
    position.setY(i, -.32 + Math.min(1, Math.max(0, (distance - 89) * .023)) * height);
    const color = new T.Color('#95a861').lerp(new T.Color('#607841'), .5 + .49 * Math.sin(x * .079 - z * .033));
    colors.push(...color.toArray());
  }
  hills.computeVertexNormals();
  hills.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  b.mesh(hills, new T.MeshLambertMaterial({ vertexColors: true }));
  for (const side of sides) {
    // Clipped hedges following the boundary line give a visible end to the estate.
    b.box(side * 82, .77, 0, 1.8, 1.56, 164, 'hedge', true);
    b.box(0, .77, side * 82, 164, 1.56, 1.8, 'hedge', true);
    for (let i = -81; i < 82; i += 4 + random() * 2) {
      plants.tree(side * (85 + random() * 6), i, 1.2, .7 + random() * .84, 0x8aaf85, true);
      plants.tree(i, side * (85 + random() * 6), 1.15, .84 + random() * .7, 0xb6c488, true);
    }
  }
}

function paths(b) {
  b.box(0, -.12, 0, 186, .23, 186, 'lawn');
  // Separate overlapping courses by a few millimetres. All ground collides
  // at y=0 with the single floor body, including the shallow edging courses.
  for (const [i, route] of walks.entries()) {
    for (let j = 1; j < route.length; j++) {

      const [x1, z1] = route[j - 1], [x2, z2] = route[j];
      const x = (x1 + x2) / 2, z = (z1 + z2) / 2;
      const yaw = Math.atan2(x2 - x1, z2 - z1);
      const village = i < 2;
      const w = village ? 4.3 : 3.55;
      const d = Math.hypot(x1 - x2, z1 - z2) + w * .72;
      const y = -.028 + .001 * (j % 2) + (village ? .005 : 0) + .0002 * i;
      b.box(x, y, z, w, .055, d, village ? 'paving' : 'gravel', false, yaw);
      b.surface(x, z, w, d, village ? 'stone' : 'gravel', yaw);
      if (village) for (const dir of sides) {
        b.box(x + dir * Math.cos(yaw) * w / 2, y + .006, z - dir * Math.sin(yaw) * w / 2,
          .18, .07, d, 'stone', false, yaw);
      }
    }
  }
  for (const [x, z, w, d] of [[0, -.38, 5.9, 47.22], [-.5, 0, 45, 5.9]]) {
    b.box(x, -.022, z, w, .064, d, 'paving');
    b.surface(x, z, w, d, 'stone');
  }
  b.cylinder(0, -.023, 0, 9, 9, .088, 'stone', false, 80);
  b.cylinder(0, -.018, 0, 8.54, 8.54, .091, 'paving', false, 80);
  b.cylinder(0, .015, 0, 3.18, 3.18, .037, 'stone', false, 72);
  b.surface(0, 0, 15, 15, 'stone');
}

function fountain(b) {
  // Turned limestone rim and bowls, each with a real lip and inset waterline.
  function lathe(profile) {
    const geometry = new T.LatheGeometry(profile.map(([r,y]) => new T.Vector2(r,y)), 56);
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 4);
    b.mesh(geometry, 'stone').castShadow = true;
  }
  lathe([[2.1,0],[2.1,.15],[2.02,.19],[1.98,.35],[2.07,.38],[2.07,.48],[1.91,.48],[1.91,.27]]);
  lathe([[.46,.2],[.46,.47],[.31,.54],[.21,.87],[.28,.96],[.81,1.08],[.95,1.27],[.98,1.28],
    [.98,1.36],[.88,1.36],[.8,1.24]]);
  lathe([[.22,1.22],[.17,1.48],[.11,1.66],[.22,1.71],[.44,1.79],[.5,1.92],[.51,1.99],[.42,1.99],[.4,1.87]]);
  for (const [radius, y] of [[1.92,.35],[.9,1.33],[.44,1.96]]) {
    b.cylinder(0,y-.026,0,radius,radius,.052,'water',false,52);
  }
  // A polygonal collider allows walking right around the curved pool edge.
  for (let i = 0; i < 14; i++) {
    const a = i * tau / 14;
    b.solid(2 * Math.sin(a), 2 * Math.cos(a), .96, .22, a);
  }
  const jets = [];
  const stream = new T.MeshStandardMaterial({ color: '#a2d5df', roughness: .18 });
  for (const [count, startR, endR, top, base, rise] of [[8,.91,1.61,1.34,.353,.13],[6,.44,.76,1.97,1.33,.1],[7,.02,.34,1.95,1.96,.39]]) {
    for (let i = 0; i < count; i++) {
      const a = i * tau / count;
      const pos = t => {
        const r = startR + (endR - startR) * t;
        return point(r * Math.cos(a), top + 4 * rise * t * (1 - t) + (base - top) * t * t, r * Math.sin(a));
      };
      const curve = new T.CatmullRomCurve3(Array.from({length: 9}, (_, k) => pos(k / 8)));
      b.mesh(new T.TubeGeometry(curve, b.quality==='low'?8:12, .019, 5), stream);
      jets.push(pos);
    }
  }
  const geometry = new T.BufferGeometry();
  const positions = new T.BufferAttribute(new Float32Array(3 * jets.length * 9), 3);
  geometry.setAttribute('position', positions);
  const foam = new T.Points(geometry, new T.PointsMaterial({ color: 0xe9ffff, size: .034, transparent: true, opacity: .83 }));
  foam.name = 'Fountain spray';
  foam.userData.live = true;
  foam.frustumCulled = false;
  b.group.add(foam);
  b.animate((t, climate, player) => {
    foam.visible = player.x ** 2 + player.z ** 2 < 32 ** 2;
    if (!foam.visible || !climate.motion) { foam.visible = false; return; }
    for (let i = 0; i < positions.count; i++) {
      const p = jets[i % jets.length]((t * 1.22 + i * .618) % 1);
      positions.setXYZ(i, p.x + .017 * Math.sin(i), p.y, p.z + .015 * Math.cos(i * 1.2));
    }
    positions.needsUpdate = true;
  });
}

function lamp(b, x, z) {
  (b.group.userData.lamps ??= []).push([x,3.09,z]);
  b.solid(x, z, .44, .44);
  b.cylinder(x,.16,z,.2,.24,.32,'iron');
  b.cylinder(x,.5,z,.105,.14,.47,'iron');
  b.cylinder(x,1.76,z,.047,.069,2.14,'iron');
  for (const y of [.71,2.59,2.74]) b.cylinder(x,y,z,.096,.096,.055,'brass');
  b.cylinder(x,2.81,z,.22,.09,.15,'iron',false,6);
  b.cylinder(x,3.09,z,.28,.2,.45,'glow',false,6);
  b.cylinder(x,3.4,z,.05,.34,.19,'iron',false,6);
  b.ball(x,3.54,z,.06,.085,.06,'brass');
  for (let k = 0; k < 6; k++) {
    const a = tau * k / 6;
    b.box(x + .24 * Math.sin(a), 3.09, z + .24 * Math.cos(a), .029, .48, .026, 'iron')
      .rotation.set(.17, a, 0, 'YXZ');
  }
}

// Text is legible from both sides of a post. Arrow directions are written
// from the perspective of the person looking at the front (+Z).
function post(b,x,z,rows) {
  b.cylinder(x,1.28,z,.065,.103,2.56,'iron',true);
  b.solid(x,z,2.32,.16);
  b.ball(x,2.63,z,.093,.108,.093,'brass');
  rows.forEach(([name, arrow], i) => {
    const y = 2.23 - i * .366;
    b.box(x,y,z,2.32,.35,.16,cream);
    for (const side of sides) {
      const direction = side > 0 ? arrow : ({'↑':'↓','↓':'↑','←':'→','→':'←'})[arrow];
      b.label(`${direction}   ${name}`,x,y,z+side*.083,2.26,.32,bottle,'#fff7df',side === 1 ? 0 : pi);
    }
  });
}

function parterre(b, plants, random, x, z, w, d, color) {
  b.box(x,.103,z,w,.2,d,'stone',true);
  b.box(x,.184,z,w-.19,.1,d-.19,'#56372a');
  plants.contact(x,z,w*1.64,d*1.64);
  for (let a = .32; a < w-.1; a += .41) {
    for (let c = .28; c < d-.09; c += .38) {
      const center = a > .54 && a < w-.54 && c > .54 && c < d-.54;
      plants.tuft(x - w / 2 + a,z - d / 2 + c,.75, (center ? .56 : .25) + .16 * random(),
        center ? color : '#fff2d9',.215);
    }
  }
}

function formalGardens(b, plants, random) {
  for (const sx of sides) for (const sz of sides) {
    const color = sx * sz > 0 ? rose : lilac;
    parterre(b,plants,random,4.25*sx,13*sz,2.03,6.55,color);
    parterre(b,plants,random,12.9*sx,4.15*sz,6.62,1.87,maize);
    parterre(b,plants,random,9.5*sx,9.35*sz,4.26,2.1,color);
    lamp(b,7.18*sx,7.18*sz);
    lamp(b,3.6*sx,16.23*sz);
    bench(b,10*sx,6.57*sz,-sz,2.94);
    plants.contact(10*sx,6.57*sz,4.17,1.83,.031);
    plants.tree(12.71*sx,11.04*sz,1.05,1.06,0xc2d095);
    plants.tree(6.41*sx,14.55*sz,.43,1.08,0x77a883);
    plants.tree(15.28*sx,6.81*sz,.52,.89,0x8db281);
    for (let i = 0; i < 8; i++) {
      const x = sx * (7.6 + i * 1.24);
      b.ball(x,.58,15.61*sz,.87,.66 + random() * .19,.67,'hedge');
      plants.tuft(x,15*sz,1.43,1.09,'leaf',.09,0x97ba7e);
    }
    b.solid(11.94*sx,15.61*sz,10.1,1.35);
    for (let j = 0; j < 3; j++) {
      const x = sx * (7 + 4.51 * j);
      b.cylinder(x,.36,sz*12.8,.64,.34,.71,'stone',true);
      b.cylinder(x,.69,sz*12.8,.69,.71,.15,cream);
      b.ball(x,1.15,sz*12.8,.69,.68,.69,'hedge');
      plants.tuft(x,sz*12.8,1.67,1.44,'leaf',.51,0x9ebc88);
    }
  }
  const arrows={north:'↑',south:'↓',east:'→',west:'←'};
  const signs=destinations.slice(0,4).map(site=>[site.sign,arrows[site.direction]]);
  post(b,4.12,8.05,signs);
  post(b,-4.12,-8.05,signs);
  post(b,-15.23,-22.18,[['Orchard','←'],['Shop lane','↓']]);
  post(b,-16.6,-54,[['Territory gardens','←']]);
  post(b,-15.38,22.14,[['Woodland','↓'],['Courtyard','↑']]);
  post(b,23.13,-16.1,[['Lily pond','→'],['Viewpoint','→']]);
  post(b,23.41,16.05,[['Lake walk','→'],['Courtyard','←']]);
}

function terrace(b, plants) {
  // A continuous row of village frontages around the grocer. These are
  // secondary scenery, with recessed glazing and no interactive entrances.
  const names = ['The Old Bakery', 'Ferns & Flowers', 'Bluebell Books', 'The Tea Rooms', 'Village Post', 'Willow Cottage'];
  const paints = ['#243554', '#315249', '#592e2c'];
  const ivory = '#f9efdb';
  // The panes on secondary shopfronts sit against solid backing. A single
  // opaque material can be batched and still pick up evening window light.
  const panes = new T.MeshStandardMaterial({color: '#42535d', roughness: .28, emissive: '#ffb25e'});
  b.animate((t, climate) => { panes.emissiveIntensity = .38 * (1 - (climate.daylight ?? 1)); });
  let index = 0;
  for (const side of sides) {
    b.box(-22, -.021, side*19.9, 2.1, .061, 21.16, 'paving');
    b.surface(-22, side*19.9, 2.1, 21.16, 'stone');
    for (let i = 0; i < 3; i++, index++) {
      const z = side * (12.7 + i * 7.03), h = [5.82,6.63,6.15][(index + i) % 3];
      const color = paints[(index + 1) % 3];
      const brick = i === 1 ? 'stone' : index === 0 || index === 5 ? 'plaster' : 'brick';
      b.box(-27.25,h/2,z,8.5,h,7,brick,true);
      b.box(-27.25,h-.11,z,8.75,.21,7.12,cream);
      for (const dir of sides) {
        b.box(-27.25 + dir * 2.24,h+.95,z,5.05,.19,7.19,'slate').rotation.z = -.439 * dir;
      }
      const gable = new T.BufferGeometry();
      gable.setAttribute('position',new T.Float32BufferAttribute([-4.33,0,0, 4.33,0,0, 0,2.05,0],3));
      gable.setAttribute('uv',new T.Float32BufferAttribute([0,0,4.33,0,2.165,1.025],2));
      gable.computeVertexNormals();
      b.mesh(gable,brick,-27.25,h,z+3.5);
      b.mesh(gable,brick,-27.25,h,z-3.5).rotation.y = pi;
      b.box(-27.25,h+1.99,z,.34,.22,7.15,'stone');
      b.box(-28.3,h+1.81,z-2.6,.68,2.35,.94,'brick');
      b.box(-28.3,h+3.01,z-2.6,.81,.19,1.07,cream);
      for (const k of sides) b.cylinder(-28.3,h+3.39,z-2.6+.24*k,.14,.18,.64,'#bc7253');
      function window(cy, cz, w, height, cols, rows) {
        b.box(-22.946,cy,cz,.15,height+.19,w+.19,ivory);
        b.box(-22.814,cy,cz,.088,height,w,panes);
        for (let j = 1; j < cols; j++) b.box(-22.76,cy,cz+w*(j/cols-.5),.061,height,.045,ivory);
        for (let j = 1; j < rows; j++) b.box(-22.755,cy+height*(j/rows-.5),cz,.076,.046,w,ivory);
        b.box(-22.82,cy-height/2-.13,cz,.49,.15,w+.41,'stone');
        b.box(-22.89,cy+height/2+.13,cz,.38,.13,w+.39,cream);
      }
      for (const dx of [-2.27,0,2.27]) window(4.44,z+dx,1.27,1.79,3,4);
      b.box(-22.99,1.5,z,.06,3.03,6.41,color);
      // The woodland trail passes the quieter backs of the terraces.
      for (const offset of sides) {
        for (const y of [1.61,4.48]) {
          b.box(-31.56,y,z+offset*1.71,.18,1.8,1.47,ivory);
          b.box(-31.66,y,z+offset*1.71,.054,1.63,1.32,'#314952');
          b.box(-31.71,y,z+offset*1.71,.066,.058,1.32,ivory);
          b.box(-31.71,y,z+offset*1.71,.062,1.66,.059,ivory);
          b.box(-31.63,y-.93,z+offset*1.71,.4,.19,1.65,'stone');
        }
      }
      b.box(-32.43,.54,z,1.31,1.09,6.96,'hedge',true);
      for (let k=-4;k<=4;k++) plants.tuft(-32.79,z+.78*k,1.7,1.39,'leaf',.1,0x98ae71);
      for (const dx of sides) {
        window(1.45,z+dx*1.95,1.91,1.6,3,2);
        b.box(-22.65,1.45,z+dx*3.12,.34,2.91,.25,color);
        b.box(-22.63,.24,z+dx*3.12,.43,.42,.4,cream);
        b.box(-22.61,2.63,z+dx*3.12,.47,.23,.42,cream);
        b.box(-22.44,.44,z+dx*1.95,.6,.44,2.2,'walnut',true);
        for (let n = -2; n <= 2; n++) plants.tuft(-22.36,z+dx*1.95+.39*n,.66,.58,index%2 ? rose : maize,.62);
      }
      b.box(-22.69,1.26,z,.15,2.43,1.49,'walnut');
      for (const dir of sides) {
        b.box(-22.58,1.77,z+.29*dir,.041,.96,.45,panes);
        b.box(-22.58,.61,z+.29*dir,.041,.73,.45,'oak');
      }
      b.ball(-22.52,1.11,z+.47,.074,.074,.074,'brass');
      b.box(-22.56,2.89,z,.53,.64,6.63,color);
      b.label(names[index],-22.284,2.9,z,4.58,.53,color,ivory,pi/2);
      b.box(-22.56,3.25,z,.79,.12,6.8,cream);
      b.solid(-22.8,z,.56,6.72);
    }
    lamp(b,-21.51,side*9.22);
    lamp(b,-21.51,side*23.5);
    lamp(b,-16.39,side*31.24);
    if(side>0) plants.tree(-15.21,side*28.15,.74,.91,0xb6be77);
  }
}

function glasshouse(b,plants) {
  const x = -54, z = -11, frame = '#305b50';
  b.box(x,-.026,z,8,.083,10,'tile');
  b.surface(x,z,8,10,'tile');
  b.box(x,-.025,-4.5,3,.058,3,'gravel');
  b.surface(x,-4.5,3,3,'gravel');
  for (const side of sides) {
    const wall = x + side*4;
    b.box(wall,.28,z,.22,.56,10,'brick');
    b.box(wall,1.63,z,.048,2.3,10,'glass');
    b.solid(wall,z,.21,10);
    for (const h of [.6,1.8,2.8]) b.box(wall,h,z,.11,.09,10.21,frame);
    for (let i = -5; i <= 5; i++) {
      b.box(wall,1.64,z+i,.09,2.39,.09,frame);
      b.box(x+side*2,3.52,z+i,4.45,.089,.09,frame).rotation.z = -side*.345;
    }
    b.box(x+side*2,3.52,z,4.28,.042,10,'glass').rotation.z = -side*.345;
    b.box(x+side*2.69,1.4,z+5,2.64,2.8,.065,'glass',true);
    for (const d of [1.39,2.68]) b.box(x+side*d,1.4,z+5,.09,2.8,.1,frame);
    for (const n of [-3,0,3]) {
      b.box(x+side*3,.34,z+n,1.56,.68,2.9,'oak',true);
      b.box(x+side*3,.68,z+n,1.43,.04,2.8,'#513522');
      for(let j = 0;j < 13;j++) plants.tuft(x+side*(2.64+(j%2)*.7),z+n+(j-6)*.2,.91,1.1,
        n === 0 ? rose : n < 0 ? maize : lilac,.71);
    }
    b.box(x,2.8,z+5*side,8,.09,.09,frame);
    for (let i = -4; i <= 4; i++) {
      const h = 1.44 - .34 * Math.abs(i);
      b.box(x+i,2.8+h/2,z+5*side,.065,h,.09,frame);
    }
  }
  const panes = new T.BufferGeometry();
  panes.setAttribute('position',new T.Float32BufferAttribute([-4,0,0,4,0,0,0,1.44,0],3));
  panes.computeVertexNormals();
  for (const side of sides) b.mesh(panes,'glass',x,2.8,z+side*5);
  b.box(x,4.24,z,.18,.14,10.4,frame);
  b.box(x,1.4,z-5,8,2.8,.066,'glass',true);
  for (let i = -3; i <= 3; i++) b.box(x+i,1.4,z-5,.08,2.8,.09,frame);
  b.label('The glasshouse',x,2.79,z+5.17,2.9,.44,frame);
  b.label('Garden exit',x,2.79,z+4.83,2.34,.44,frame,cream,pi);
  bench(b,-58,0,-1,3.12);
}

function waterGarden(b, plants, random, x, z, rx, rz, crossing) {
  const size = 76;
  const pond = new T.CircleGeometry(1, size).rotateX(-pi/2).scale(rx,1,rz);
  const tex = pond.attributes.uv;
  for(let i=0;i<tex.count;i++) tex.setXY(i,tex.getX(i)*rx,tex.getY(i)*rz);
  b.mesh(pond,'water',x,.04,z);
  // Approximate the shore with short, tangent collision strips. Leave the
  // full width of both bridge approaches and the continuous timber deck free.
  for (let i = 0; i < size; i++) {
    const a = i / size * tau;
    const dx = Math.sin(a) * rx, dz = Math.cos(a) * rz;
    if (crossing && Math.abs(dx) < 2.27) continue;
    const angle = Math.atan2(Math.sin(a)*rz,Math.cos(a)*rx);
    const w = Math.hypot(Math.cos(a)*rx,Math.sin(a)*rz) * tau / size;
    b.solid(x+dx,z+dz,w+.29,.36,angle);
    if (i % 5 && random() > .16) {
      plants.tuft(x+dx,z+dz,1.43,.58+random()*.87);
      if(i%4===1) for(let k=-1;k<=1;k++) {
        const u=x+dx+k*.16, v=z+dz+k*.11, h=.95+random()*.44;
        b.cylinder(u,h/2,v,.015,.021,h,'#697a3a',false,5);
        b.cylinder(u,h,v,.034,.049,.29,'#723a1c',false,6);
      }
      plants.tuft(x+dx*1.044,z+dz*1.044,.91,.58, i%3 ? 'grass' : lilac);
    }
    if (i % 3) b.ball(x+dx,.036,z+dz,.52+random()*.24,.15+random()*.17,.37+random()*.13,'stone');
    if (i%6===0) {
      for (let j=0;j<7;j++) {
        const u = x + dx * .78 + (random()-.5)*1.4, v = z + dz * .78 + (random()-.5)*1.2;
        b.cylinder(u,.067+j*.002,v,.181,.188,.023,'#53723e',false,9);
        if (j%4===0) for (let k=0;k<5;k++) {
          const angle = k*tau/5;
          b.ball(u+.064*Math.sin(angle),.12,v+.064*Math.cos(angle),.046,.045,.07,'#ffe2ec').rotation.y=angle;
        }
      }
    }
  }
}

function bridge(b) {
  const x = 53, z = 25;
  const level = n => .78 * Math.min(1,(12-Math.abs(n)) / 10);
  for (const side of sides) {
    b.slope(x,z+side*7,4,10,.78,side<0 ? 0 : pi);
    b.solid(x+side*2,z,.16,24);
    for(let n=-12;n<=12;n+=2) {
      b.box(x+side*2,level(n)+.48,z+n,.16,1.26,.16,'walnut');
      b.box(x+side*2,level(n)+1.11,z+n,.22,.096,.22,cream);
    }
    for(const n of [-7,0,7]) {
      const len = n ? 10.06 : 4;
      for(const dy of [-.04,.47,.98]) b.box(x+side*2,level(n)+dy,z+n,.145,.13,len,'oak')
        .rotation.x = Math.sign(n)*Math.atan(.078);
    }
  }
  for(let n=-11.75;n<12;n+=.5) {
    b.box(x,level(n)-.043,z+n,4.05,.129,.489,'oak')
      .rotation.x = Math.abs(n)>2 ? Math.sign(n)*Math.atan(.078) : 0;
  }
  b.slope(x,z,4,4,0,0,.78);
  b.surface(x,z,4,24,'wood');
  for(const side of sides) {
    lamp(b,50.25,z+side*12);
    lamp(b,55.75,z+side*12);
  }
  bench(b,47,8,1,3.52);
  bench(b,59,38,-1,3.52);
}


function appleRows(b, plants, random) {
  const fruit = [];
  for (const x of [-60,-55,-45]) {
    for(const z of [-44,-39,-31,-26]) {
      if (nearWalk(x,z,2.6)) continue;
      plants.tree(x,z,.68,.58 + random()*.073,0xd4d876);
      for(let i=0;i<29;i++) {
        const angle = i*2.4, offset = .98+random()*.79;
        fruit.push(point(x+offset*Math.cos(angle),2.11+random()*1.34,z+offset*Math.sin(angle)));
      }
    }
  }
  const apples = new T.InstancedMesh(new T.SphereGeometry(.091,5,4),b.mat('#bc402c'),fruit.length);
  b.animate((t,climate,player) => {
    apples.visible = (player.x+52)**2+(player.z+35)**2 < (b.quality==='low' ? 33 : 55)**2;
  });
  fruit.forEach((p,i)=>apples.setMatrixAt(i,new T.Matrix4().makeTranslation(p.x,p.y,p.z)));
  apples.userData.live=true;
  apples.receiveShadow = true;
  b.group.add(apples);
  bench(b,-54.8,-22.6,-1,2.93);
  post(b,-46.1,-24,[['Orchard','↑'],['Glasshouse','↓']]);
}

function scenicStops(b, plants) {
  // Raised beds, a low stone overlook and resting places at intervals along
  // the longest country walks. Leave the view towards the pond open.
  for (const [x,z,dir] of [[49.8,-45.1,1],[41,-21.18,-1],[57,6,1],[-45,40,1],[-51,54,-1],
    [-32,37,-1],[-13,-61,1],[5,51,1],[26,35,-1],[-63,18,1]]) {
    bench(b,x,z,dir,3.43);
    plants.contact(x,z,4.78,1.88);
  }
  b.box(51,-.018,-48,10,.068,7,'paving');
  b.surface(51,-48,10,7,'stone');
  b.box(49.44,.28,-44.49,6.9,.58,.35,'stone',true);
  b.box(49.44,.58,-44.49,7.06,.11,.45,cream);
  for(const x of [46.13,52.75]) {
    b.box(x,.44,-44.49,.52,.89,.51,'stone');
    b.ball(x,.98,-44.49,.19,.19,.19,cream);
  }
  for(const [x,z] of [[32,-16],[33,-38],[46,-50.89],[58,-29],[-46,31],[-51.99,43],
    [-63,57],[-43,-19],[-40.11,11],[28,24],[34,36],[37,9],[-22,-39],[3.4,51]]) {
    if (!nearWalk(x,z,2)) lamp(b,x,z);
  }
  // Reserve the two meadows for future attractions. No blocked-off gaps.
  for(const {x,z} of reserved) {
    for(const side of sides) {
      for(let i=-3;i<=3;i++) {
        plants.tuft(x+side*9.8,z+i*2.71,2.1,.66,'grass');
        plants.tuft(x+i*3.13,z+side*8.82,1.16,.61,maize);
      }
    }
  }
}

function nearWalk(x,z,distance) {
  for(const route of walks) {
    for(let i=1;i<route.length;i++) {
      const [u,v] = route[i-1], dx = route[i][0]-u, dz = route[i][1]-v;
      const t = Math.min(1,Math.max(0,((x-u)*dx + (z-v)*dz)/(dx*dx+dz*dz)));
      if ((x-u-t*dx)**2 + (z-v-t*dz)**2 < distance**2) return true;
    }
  }
  return false;
}

// Keep perennial trees, paths and colliders identical across all presets.
// Additional far canopy and ground cover are visual detail only.
function woodland(b,plants,random) {
  function clear(x,z) {
    if(Math.abs(x)<2.6 || Math.abs(x)<39 && Math.abs(z)<44) return false;
    if(x<-37 && x>-63 && z<1 && z>-47) return false;
    if(Math.abs(x+33)<11 && Math.abs(z+57)<10) return false;
    if(reserved.some(r=>Math.abs(x-r.x)<r.width/2+1 && Math.abs(z-r.z)<r.depth/2+1)) return false;
    if(Math.abs(x-53)<16 && Math.abs(z-25)<14 || Math.abs(x-46)<11 && Math.abs(z+30)<12) return false;
    if(Math.abs(x-51)<8 && Math.abs(z+48)<6 || Math.abs(x+49)<5 && Math.abs(z-42)<5) return false;
    if(Math.abs(x)<16 && z>40 && z<52) return false;
    return !nearWalk(x,z,3.6);
  }
  const leaves=[0xb9c487,0xc4bc72,0x84b683,0xa7b577,0x719b80];
  const grown=[];
  for(let i=0;i<290;i++) {
    const forest=i<96;
    const x = forest ? -76 + random()*52 : (random()-.5)*153;
    const z = forest ? 19 + random()*53 : (random()-.5)*153;
    if(!clear(x,z) || grown.some(([u,v])=>Math.hypot(x-u,z-v)<4.35)) continue;
    const width = .66 + random()*.77;
    plants.tree(x,z,width,.78+random()*.82,leaves[i%leaves.length]);
    grown.push([x,z]);
  }
  const count = { low: 260, medium: 910, high: 1800 }[b.quality];
  for(let i=0;i<count;i++) {
    const x=(random()-.5)*157, z=(random()-.5)*157;
    if(!clear(x,z)) continue;
    plants.tuft(x,z,.97+random()*.76,.33+random()*.43,i%5 ? 'grass' : maize);
  }
  for (const [x,z] of [[-8,-46],[12,-47],[26,-13],[25,13],[-36,10],[-36,-14],[17.3,39],[-16,39]]) {
    plants.tree(x,z,.94,1.06,0xb3c684);
  }
}

function verges(b, plants, random) {
  // Low, irregular wildflowers soften the gravel edges. Keep a broad
  // centre line clear and avoid placing sprigs across adjoining paths.
  for(const route of walks.slice(2)) for(let i=1;i<route.length;i++) {
    const [x,z]=route[i-1], [u,v]=route[i];
    const yaw=Math.atan2(u-x,v-z), length=Math.hypot(u-x,v-z);
    for(const side of sides) for(let m=.4;m<length;m+=.53+random()*.79) {
      const x0=x+(u-x)*m/length + side*Math.cos(yaw)*(1.83+random()*.5);
      const z0=z+(v-z)*m/length - side*Math.sin(yaw)*(1.83+random()*.5);
      if(nearWalk(x0,z0,1.71) || Math.abs(x0-53)<3 && Math.abs(z0-25)<15) continue;
      if(Math.abs(x0-51)<5 && Math.abs(z0+48)<4) continue;
      if(b.quality==='low' && random()<.5) continue;
      const patches = b.quality==='high' ? 3 : 2;
      for(let k=0;k<patches;k++){
        plants.tuft(x0+random()*.38-.19,z0+random()*.38-.19,.77+random()*.45,
          .15+random()*.31,random()>.91 ? maize : 'grass');
      }
    }
  }
  // Single trees, coppices and drifts of undergrowth frame the water.
  for(const [x,z] of [[39,-37],[54,-23],[56,-38],[33,-32],[41,-14],[61,-12],
    [69,20],[66,34],[43,34],[42,17],[63,13],[-36,26],[-36,17],[-40,24],[-36,-21],[-39,-15]]) {
    if(nearWalk(x,z,2.75)) continue;
    plants.tree(x,z,1.14,.9+random()*.39,0xb6c587);
    plants.contact(x,z,4,4);
    for(let i=0;i<21;i++) {
      const a=i*2.4,r=.53+random()*1.49;
      const u=x+r*Math.cos(a),v=z+r*Math.sin(a);
      plants.tuft(u,v,1.34,.6+random()*.7,i%4?'leaf':'grass',-.08,0xa7bd77);
    }
  }
}

// Only static terrain batches are culled here. Instanced vegetation, spray
// and fruit have separate limits. Capture extents after the builder has merged
// the meshes and only revisit visibility when the observer or fog range moves.
function cullGrounds(b) {
  let batches, lastX, lastZ, lastDistance;
  const defaultRange = {low:66, medium:96, high:146}[b.quality];
  b.animate((t,climate,p,distance = defaultRange) => {
    if (distance===lastDistance && Math.abs(p.x-lastX)+Math.abs(p.z-lastZ)<1) return;
    lastX = p.x;
    lastZ = p.z;
    lastDistance = distance;
    if (!batches) batches = b.group.children.filter(o=>o.isMesh && !o.userData.live).map(mesh=>{
      const geo=mesh.geometry;
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      mesh.updateMatrix();
      const {center,radius}=geo.boundingSphere.clone().applyMatrix4(mesh.matrix);
      const detail = mesh.material.isMeshBasicMaterial || mesh.material.transparent;
      return {mesh, center, radius, detail};
    });
    for (const {mesh,center,radius,detail} of batches) {
      const range = detail && b.quality==='low' ? Math.min(distance,44) : distance;
      mesh.visible = (p.x-center.x)**2+(p.z-center.z)**2 < (range+radius+1)**2;
    }
  });
}

export function grounds(b) {
  const plants = nursery(b);
  paths(b);
  fountain(b);
  formalGardens(b, plants, randomStream(110));
  terrace(b, plants);
  glasshouse(b, plants);
  appleRows(b, plants, randomStream(229));
  waterGarden(b, plants, randomStream(81), 53, 25, 14, 10, true);
  waterGarden(b, plants, randomStream(82), 46, -30, 8, 7, false);
  bridge(b);
  scenicStops(b, plants);
  woodland(b, plants, randomStream(93));
  verges(b, plants, randomStream(802));
  ruralBackdrop(b, plants, randomStream(100));
  plants.finish();
  cullGrounds(b);
}
