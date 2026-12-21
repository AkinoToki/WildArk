import * as THREE from 'three';
import { ironMaterial } from './MineMaterials';
import { bulbColors, mineBulbs, wallLights, workLights } from '../../visuals/MineLighting';
import { deckY, ramp } from './MineTerrain';

const steel = 0x383d3e, edge = 0x626764, brass = 0x9d7530;
const up = new THREE.Vector3(0, 1, 0);
const exitSigns = [
  { y: -2.42, z: -18.76 },
  { y: -4.11, z: -24.65 },
];

interface Member {
  position: THREE.Vector3;
  scale: THREE.Vector3;
  color: number;
  rotation?: THREE.Quaternion;
}

function box(x: number, y: number, z: number, w: number, h: number, d: number,
             color: number, rotation?: THREE.Quaternion): Member {
  return { position: new THREE.Vector3(x, y, z), scale: new THREE.Vector3(w, h, d), color, rotation };
}

function beam(from: THREE.Vector3, to: THREE.Vector3, width: number, color: number, depth = width): Member {
  const delta = new THREE.Vector3().subVectors(to, from);
  return {
    position: from.clone().lerp(to, .5),
    scale: new THREE.Vector3(width, delta.length(), depth),
    rotation: new THREE.Quaternion().setFromUnitVectors(up, delta.normalize()),
    color,
  };
}

function assemble(name: string, pieces: Member[], material: THREE.Material, round = false) {
  const geometry = round ? new THREE.CylinderGeometry(.5,.5,1,8) : new THREE.BoxGeometry();
  const mesh = new THREE.InstancedMesh(geometry, material, pieces.length);
  mesh.name = name;
  const transform = new THREE.Matrix4(), identity = new THREE.Quaternion(), tint = new THREE.Color();
  pieces.forEach(({ position, rotation, scale, color }, i) => {
    mesh.setMatrixAt(i, transform.compose(position, rotation ?? identity, scale));
    mesh.setColorAt(i, tint.setHex(color));
  });
  mesh.computeBoundingSphere();
  return mesh;
}

function addExitSign(group: THREE.Group, x: number, y: number, z: number) {
  const paint = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 1.05, .32) });
  const board = new THREE.Mesh(new THREE.BoxGeometry(.62, .44, .09), new THREE.MeshBasicMaterial({ color: 0x291b15 }));
  board.position.set(x, y, z);
  board.name = '避难出口方向标';
  const arrows: Member[] = [];
  // The two faces give opposite directions of travel.
  for (const side of [-1, 1]) {
    const point = (dx: number, dy: number) => new THREE.Vector3(x + dx, y + dy, z + side * .049);
    arrows.push(
      beam(point(-.2, -.105 * side), point(0, .1 * side), .05, 0xffffff, .019),
      beam(point(.2, -.105 * side), point(0, .1 * side), .05, 0xffffff, .019),
      beam(point(-.08, -.13 * side), point(.08, -.13 * side), .021, 0xffffff, .019)
    );
  }
  group.add(board, assemble('琥珀色出口箭头', arrows, paint));
}

function deck(frame: Member[], lights: Member[]) {
  const paint = [0x424849, 0x505453, 0x3b4141, 0x4c5150];
  for (let i = 0; i < 68; i++) {
    const z = ramp.start - (i + .5) * ramp.run / 68;
    frame.push(box(ramp.center, deckY(z) + .014, z, 3.45, .045, .279, paint[i % 4], ramp.rotation));
    if (i % 2 === 1) {
      for (const x of ramp.rails) {
        frame.push(box(x + Math.sign(ramp.center - x)*.16,deckY(z)+.045,z,.084,.021,.084,edge,ramp.rotation));
      }
    }
    if (i % 5 === 2) {
      for (const x of ramp.rails) frame.push(box(x, deckY(z) + .041, z, .145, .025, .219, brass, ramp.rotation));
    }
  }

  for (const x of ramp.rails) {
    for (const [height, width, color] of [[1.04, .083, edge], [.54, .047, steel], [-.19, .16, steel]]) {
      frame.push(box(x, deckY(ramp.mid) + height, ramp.mid, width, width, ramp.length, color, ramp.rotation));
    }
    for (let i = 0; i <= 11; i++) {
      const z = ramp.start - i * 2, y = deckY(z);
      frame.push(box(x, y + .53, z, .075, 1.12, .085, steel), box(x, y + .045, z, .19, .07, .18, edge));
      if (i === 0 || i === 11) continue;
      const side = Math.sign(x - ramp.center);
      frame.push(
        beam(new THREE.Vector3(x, y - .15, z), new THREE.Vector3(x + side * .86, y - 1.38, z + .42), .1, steel),
        box(x, y - .7, z, .1, 1.25, .1, steel),
        box(x, y + .83, z, .12, .05, .14, edge)
      );
      lights.push(box(x, y + .89, z, .1, .072, .106, 0xffb948));
    }
  }
}

function crossBridgeAndRibs(frame: Member[]) {
  // A transverse maintenance bridge crosses the shaft above the main ramp.
  frame.push(box(53, -.04, -13.35, 6.35, .24, 1.08, steel), box(53, .105, -13.35, 6.28, .055, .95, edge));
  for (const z of [-13.83, -12.88]) {
    frame.push(box(53, .96, z, 6.25, .081, .08, edge));
    for (const x of [50.04, 51.5, 53, 54.5, 55.96]) frame.push(box(x, .53, z, .069, .9, .075, steel));
  }

  // Abutment above the first arch. A shallow flashing and bolts keep
  // the lintel distinct from rock when the camera is under the crossing.
  frame.push(box(53,-.59,-15.65,6.34,.91,.1,0x343b3a));
  for (const y of [-1.05,-.11]) frame.push(box(53,y,-15.56,6.39,.09,.19,edge));
  for (let i=0;i<11;i++) {
    const x = 50.1+i*.58;
    frame.push(box(x,-.58,-15.55,.062,.92,.12,steel));
    for (const dy of [-.27,.27]) frame.push(box(x,-.58+dy,-15.47,.11,.12,.04,edge));
  }
  for (const z of [-16.2, -18.76, -21.6, -24.65]) {
    const crown = Math.min(-1.06, deckY(z) + 4.64);
    const arch = (angle: number) => new THREE.Vector3(
      53 + 3.08 * Math.cos(angle), crown - 1.42 * (1 - Math.sin(angle)), z
    );
    for (let i = 0; i < 10; i++) {
      frame.push(beam(arch(i * Math.PI / 10), arch((i + 1) * Math.PI / 10), .115, edge, .17));
    }
    for (const x of [49.94, 56.06]) {
      frame.push(box(x, (crown - 1.38 + deckY(z)) / 2, z, .14, crown - 1.38 - deckY(z), .2, steel));
    }
  }
  for (const { y, z } of exitSigns) {
    frame.push(box(55.96, y, z, .48, .09, .072, steel), box(55.86, y - .67, z, .054, 1.37, .068, edge));
  }
}

// Every run is batched into one instanced cylinder mesh, including the
// thin catenaries. Keep services behind the rails and drip loops over water.
function services(frame: Member[], wires: Member[]) {
  const pipe = 0x55342a, patina = 0x315355;
  const cable = 0x242329;
  const span = (a: THREE.Vector3, b: THREE.Vector3, radius: number, sag: number, color: number) => {
    let last = a;
    for (let k = 1; k <= 9; k++) {
      const t = k / 9;
      const end = a.clone().lerp(b,t);
      end.y -= 4 * sag * t * (1-t);
      wires.push(beam(last, end, radius * 2, color));
      last = end;
    }
  };
  for (const [x, h, width, color] of [[50.28,.11,.24,pipe],[50.26,.35,.10,patina],
                                      [55.76,1.4,.15,patina],[55.79,.96,.078,pipe]]) {
    const at = (z: number) => new THREE.Vector3(x,deckY(z)+h,z);
    wires.push(beam(at(-7.2),at(-26.1),width,color));
    const side = Math.sign(x - 53);
    for (let i=0; i<=8; i++) {
      const z = -7.55 - i*2.22;
      wires.push(beam(at(z-.064),at(z+.064),width*1.34,edge));
      if (i%2) continue;
      frame.push(box(x+side*.23,deckY(z)+h-.088,z,.53,.069,.11,steel));
    }
    const outlet = at(-7.2);
    wires.push(beam(outlet,new THREE.Vector3(x+side*.82,outlet.y+.1,-6.98),width,color));
  }

  // Run the feeder tight along the west rib. A loop hanging out over
  // the river crosses the orbit between the lens and the operator.
  const anchor = (z: number) => new THREE.Vector3(50.07, z > -15.8 ? -.17 : Math.min(-1.61, deckY(z)+4.02),z);
  const anchors = [-7,workLights[0].z,-13.35,workLights[1].z,-19.4,workLights[2].z,-24.1,-26.1].map(anchor);
  for (let i=1; i<anchors.length; i++) {
    const a = anchors[i-1], b = anchors[i];
    span(a,b,.028,.25+.13*(i%3),cable);
    const shift = new THREE.Vector3(.057,-.085,.03);
    span(a.clone().add(shift),b.clone().add(shift),.017,.48+.35*(i%2),pipe);
    if (i>2) {
      const right = new THREE.Vector3(55.78,a.y-.16,a.z);
      const next = new THREE.Vector3(55.78,b.y-.16,b.z);
      frame.push(box(55.98,right.y,right.z,.97,.05,.073,steel));
      span(right,next,.022,.42,pipe);
      span(right,next,.013,.76,cable);
    }
  }
  // A short service catwalk and ladder above the culvert on the west
  // wall. Both terminate at the transverse bridge, off the playable deck.
  for (const end of [-12.89,-13.79]) {
    for (const x of [50.26,50.88]) {
      wires.push(beam(new THREE.Vector3(x,.19,end),new THREE.Vector3(x,-3.66,end),.074,edge));
    }
    for (let k=0;k<12;k++) frame.push(box(50.57,.01-k*.31,end,.69,.046,.071,steel));
  }
  for (let i=0;i<4;i++) {
    const z = -17.31-i*2.36;
    const y = deckY(z);
    const a = new THREE.Vector3(50.11,y+1.84,z);
    frame.push(box(50.14,y+1.22,z-.85,1.17,.069,.1,steel));
    span(a,new THREE.Vector3(50.14,y+1.22,z-.85),.023,.65,cable);
    frame.push(box(50.16,y+1.8,z,.83,.07,.13,steel));
    frame.push(box(50.57,y+1.86,z,.19,.24,.26,pipe));
  }
  for (const z of [-9.4,-12.88,-13.84]) {
    const y = z < -12 ? .04 : -.09;
    frame.push(box(50.28,y,z,.62,.28,.24,pipe), box(50.28,y+.05,z,.76,.06,.28,brass));
  }
}

function suspendedLamps(frame: Member[], lights: Member[], wires: Member[]) {
  workLights.forEach(({x,y,z}, i) => {
    const bracket = Math.max(y+.36,z > -15.8 ? -.07 : Math.min(-1.38,deckY(z)+4.22));
    const paint = i === 2 ? 0xa1fff2 : 0xffbb68;
    wires.push(beam(new THREE.Vector3(x,y+.07,z), new THREE.Vector3(x,y+.22,z),.54,steel));
    wires.push(beam(new THREE.Vector3(x,y+.06,z), new THREE.Vector3(x,y+.09,z),.6,edge));
    wires.push(beam(new THREE.Vector3(x,y-.136,z), new THREE.Vector3(x,y-.16,z),.38,steel));
    for (let k=0;k<8;k++) {
      const dx = Math.cos(k * Math.PI/4), dz = Math.sin(k * Math.PI/4);
      wires.push(beam(new THREE.Vector3(x+.21*dx,y+.07,z+.21*dz),
        new THREE.Vector3(x+.174*dx,y-.15,z+.174*dz),.018,steel));
    }
    lights.push(box(x,y-.04,z,.24,.19,.24,paint));
    frame.push(box(x,y+.21,z,.26,.11,.21,steel));
    frame.push(beam(new THREE.Vector3(49.31,bracket,z),new THREE.Vector3(x+.23,bracket,z),.12,steel));
    for (const side of [-1,1]) {
      wires.push(beam(new THREE.Vector3(x+.11*side,y+.21,z),new THREE.Vector3(x+.16*side,bracket,z),.025,edge));
    }
  });
  wallLights.forEach(({x,y,z},i) => {
    frame.push(box(x+.36,y,z,.69,.58,.48,steel),box(x+.054,y,z,.13,.68,.33,edge));
    lights.push(box(x-.034,y,z,.115,.52,.22,i===1 ? 0xffa93e : 0x8affd8));
    for(const dy of [-.19,0,.19]) frame.push(box(x-.089,y+dy,z,.06,.022,.26,steel));
  });
}

// A depth-tested veil around each fixture, clipped by rock, posts and
// the operator. Local scatter works without the optional bloom pass.
function lightMist() {
  const material = new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: `
      varying vec2 offset;
      varying vec3 glow;
      void main() {
        offset = uv*2.-1.;
        vec4 origin = modelViewMatrix*instanceMatrix[3];
        glow = instanceColor*smoothstep(.24,1.6,-origin.z);
        origin.xy += position.xy*2.93;
        origin.z += .14;
        gl_Position = projectionMatrix * origin;
      }`,
    fragmentShader: `
      varying vec2 offset;
      varying vec3 glow;
      void main() {
        float r = dot(offset,offset);
        float fog = (.24*exp(-r*7.) + .55*exp(-r*47.))*(1.-smoothstep(.46,.98,r));
        gl_FragColor = vec4(glow,fog);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(),material,mineBulbs.length);
  const m = new THREE.Matrix4();
  mineBulbs.forEach((v,i) => {
    halos.setMatrixAt(i, m.makeTranslation(v.x,v.y-.04,v.z));
    halos.setColorAt(i, new THREE.Color().setFromVector3(bulbColors[i]));
  });
  halos.computeBoundingSphere();
  halos.boundingSphere!.radius += 1.5;
  halos.name = '工作灯近雾';
  return halos;
}

export function addMineBridge(group: THREE.Group): void {
  const iron = ironMaterial(), frame: Member[] = [], lights: Member[] = [];
  deck(frame, lights);
  crossBridgeAndRibs(frame);
  const pipes: Member[] = [];
  suspendedLamps(frame, lights, pipes);
  services(frame, pipes);
  group.add(assemble('泵站管线与弧垂电缆',pipes,iron,true), lightMist());
  group.add(assemble('钢制暗河步道和检修桥', frame, iron));
  group.add(assemble('琥珀色笼式工作灯', lights,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3.39, 2.4, 2.05) })));
  for (const { y, z } of exitSigns) addExitSign(group, 55.86, y, z);
}
