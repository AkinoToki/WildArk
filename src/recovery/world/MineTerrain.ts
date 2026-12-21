import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD_CONFIG } from '../sim/types';

const { cavePortal, caveExit } = WORLD_CONFIG.yard;
const run = cavePortal.z - caveExit.z;
const drop = cavePortal.y - caveExit.y;
const angle = Math.atan2(drop, run);
const center = cavePortal.x + .55;
const halfWidth = 1.75;

// The deck sits east of the shaft centre, leaving room for the river on
// the west. All dimensions below are shared by the visible and solid bridge.
export const ramp = {
  start: cavePortal.z, end: caveExit.z, mid: (cavePortal.z + caveExit.z) / 2,
  run, center, halfWidth, angle, length: Math.hypot(run, drop),
  rails: [center - halfWidth + .11, center + halfWidth - .11],
  rotation: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -angle),
};

export function deckY(z: number) {
  return cavePortal.y + (z - ramp.start) * drop / run;
}

function channelX(z: number) {
  return 50.84 + .31 * Math.sin(z * .54) + .14 * Math.sin(z * 1.17);
}

/** Parametric patches with shared vertex normals. Water uses signed lateral
 * coordinates so the current can slow down equally against either bank. */
function patch(rows: number, columns: number, sample: (u: number, v: number) => THREE.Vector3, water = false) {
  const positions: number[] = [], indices: number[] = [], uv: number[] = [];
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= columns; col++) {
      const u = col / columns, v = row / rows;
      sample(u, v).toArray(positions, positions.length);
      uv.push(water ? 2 * u - 1 : u, v);
      if (col === columns || row === rows) continue;
      const a = row * (columns + 1) + col, b = a + columns + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function waterSurface(name: string, geometry: THREE.BufferGeometry, material: THREE.ShaderMaterial) {
  const water = new THREE.Mesh(geometry, material);
  water.name = name;
  return water;
}

export function addCanal(group: THREE.Group, rock: THREE.Material, water: THREE.ShaderMaterial): void {
  // The open cut ends just below the northern edge of the surface apron.
  const ceiling = (z: number) => Math.min(-1.03, deckY(z) + 4.7);
  const roof = new THREE.Mesh(patch(30, 20, (u, v) => {
    const z = -15.68 - v * 10.72, theta = Math.PI * u;
    const chip = .15 * Math.sin(z * 4.4 + u * 31) + .1 * Math.sin(z * 7.2 - u * 48);
    const arch = 1.34 + .23 * Math.sin(v * 13);
    return new THREE.Vector3(53 + (3.7 + chip) * Math.cos(theta),
      ceiling(z) - arch * (1 - Math.sin(theta)) + chip * .32, z);
  }), rock);
  roof.name = '湿润凿岩拱顶';
  const header = new THREE.Mesh(new THREE.BoxGeometry(7.95, 1.09, .56), rock);
  header.position.set(53, -.55, -15.99);
  // A continuous rock shell behind the sculpted surfaces closes the
  // shoulder of the arch. It also blocks the directional light on dynamic
  // props, even if a distant surface building is outside the camera.
  const shell = [
    new THREE.BoxGeometry(17.8,.38,30.6).translate(53,-.34,-30.96),
    new THREE.BoxGeometry(17.8,8.6,.38).translate(53,-4.35,-46.07),
    new THREE.BoxGeometry(.38,8.6,36).translate(44.29,-4.35,-28.14),
    new THREE.BoxGeometry(.38,8.6,9.14).translate(61.71,-4.35,-41.57),
    new THREE.BoxGeometry(.38,8.6,22.86).translate(61.71,-4.35,-21.57),
    new THREE.BoxGeometry(.38,3,4).translate(61.71,-1.5,-35),
  ];
  const cover = new THREE.Mesh(mergeGeometries(shell), rock);
  for (const piece of shell) piece.dispose();
  cover.name = '矿井覆岩与背墙';
  cover.castShadow = true;
  group.add(roof, header, cover);
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(patch(61, 8, (u, v) => {
      const z = ramp.start - v * 22.22;
      const bottom = deckY(z) - 2.7, top = z > -16.25 ? .04 : ceiling(z) - .14;
      const y = THREE.MathUtils.lerp(bottom, top, side > 0 ? u : 1 - u);
      const x = 53 + side * (3.25 + .19 * Math.sin(z * 2.45 + y * 1.45) + .1 * Math.sin(z * 6.55 - y * 5.3));
      return new THREE.Vector3(x, y, z);
    }), rock);
    wall.name = '凿岩渠壁';
    group.add(wall);
  }

  const banks = new THREE.Mesh(patch(66, 8, (u, v) => {
    const z = -4.12 - v * 22.05, channel = channelX(z);
    const x = channel + (u * 2 - 1) * 1.65;
    const bank = Math.max(0, Math.abs(x - channel) - .56);
    return new THREE.Vector3(x, deckY(z) - .91 + bank * .57 + .105 * Math.sin(z * 8.1 + x * 5.2), z);
  }), rock);
  banks.name = '暗河冲刷岩岸';
  const bed = new THREE.Mesh(new THREE.BoxGeometry(7.5, .35, ramp.length + .1), rock);
  bed.position.set(53, deckY(ramp.mid) - 2.26, ramp.mid);
  bed.quaternion.copy(ramp.rotation);
  const sill = new THREE.Mesh(new THREE.BoxGeometry(7.5, 2.5, .39), rock);
  sill.position.set(53, deckY(ramp.end) - 1.2, ramp.end);
  group.add(banks, bed, sill);

  const river = patch(68, 5, (u, v) => {
    const z = -4.05 - v * 22.19;
    const radius = .93 + .12 * Math.sin(z * 1.1) + .08 * Math.sin(z * 2.3);
    return new THREE.Vector3(channelX(z) + (u * 2 - 1) * radius, deckY(z) - .55, z);
  }, true);
  group.add(waterSurface('翡翠暗河', river, water));
}

// Cluster the loose rock where quartz meets the wall. Low flakes feather
// the rim without putting a false step on the smooth central walkway.
function talus(material: THREE.Material) {
  const stone = new THREE.IcosahedronGeometry(1);
  const position = stone.getAttribute('position');
  for(let i=0;i<position.count;i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const s = 1. + .17*Math.sin(z*3.2+x*4.7+y*3.9);
    position.setXYZ(i,x*s+y*.13,y*s,z*s);
  }
  stone.computeVertexNormals();
  const stones = new THREE.InstancedMesh(stone,material,700);
  const pose = new THREE.Object3D();
  let seed = 17913, i=0;
  const next = () => (seed = (seed*16807)%2147483647) / 2147483647;
  const place = (x:number,y:number,z:number,w:number,h:number,d:number) => {
    pose.position.set(x,y,z);
    pose.rotation.set(.4*(next()-.5),next()*6.28,.31*(next()-.5));
    pose.scale.set(w,h,d);
    pose.updateMatrix();
    stones.setMatrixAt(i++,pose.matrix);
  };
  for (const side of [-1,1]) {
    for(let j=0;j<214;j++) {
      const z = -27.-next()*17.95;
      const edge = next()**1.45;
      const reach = 4.62+edge*2.91 + .49*Math.sin(z*1.17);
      const r = (.11+next()**1.76*.84) * (.39+.91*edge);
      const h = (.29+next()*.65) * r * (.37+edge);
      if(side!==1 || Math.abs(z+35)>2.45) place(53+side*reach,-7.19,z,r,h,r*.94);
    }
  }
  for (let j=0;j<91;j++) {
    const r=.07+next()**2*.73;
    place(46.62+next()*12.77,-7.18,-43.46-next()*1.44,r,r*1.37,r*.87);
  }
  // Short tips connect the hanging beds to the roof rather than leaving
  // an uninterrupted ellipse above the forest.
  for (let j=0; j<165; j++) {
    const dx=(next()-.5)*12.85, z=-28.-next()*16.94;
    const u=Math.acos(Math.sign(dx)*(Math.abs(dx)/7.98)**(1/.59))/Math.PI;
    const height=5.94+.35*Math.sin(z*.63+u*16)+.21*Math.sin(z*2.01+u*29);
    const base=-7.38+Math.sin(Math.PI*u)**.77*height;
    const r=.115+next()**1.5*.32;
    place(53+dx,base+.21,z,r*.81,r*(.9+next()*2.1)+.08,r);
  }
  stones.count = i;
  stones.name = '沉积碎石与垂悬岩床';
  stones.computeBoundingSphere();
  return stones;
}

export function addCavern(group: THREE.Group, rock: THREE.Material, water: THREE.ShaderMaterial): void {
  const vault = patch(46, 29, (u, v) => {
    const theta = u * Math.PI, z = -25.84 - v * 19.55;
    const radius = 7.98 + .28 * Math.sin(z * .73 + u * 9) + .16 * Math.sin(z * 2.7 + u * 31);
    const side = Math.sign(Math.cos(theta)) * Math.abs(Math.cos(theta)) ** .59;
    const rise = Math.sin(theta) ** .77;
    const height = 5.94 + .35 * Math.sin(z * .63 + u * 16) + .21 * Math.sin(z * 2.01 + u * 29);
    // Raise only the eastern spring of the arch over the service adit.
    const gap=1-THREE.MathUtils.smoothstep(Math.abs(z+35),2.05,2.96);
    const throat=gap*(1-THREE.MathUtils.smoothstep(u,0,.33));
    return new THREE.Vector3(53 + radius * side,
      caveExit.y - .18 + rise*height + 4.84*throat, z);
  });
  const lintel = new THREE.BoxGeometry(16.8, 2.02, .68).translate(53, -1.6, -26.08);
  const roof = new THREE.Mesh(mergeGeometries([vault, lintel]), rock);
  vault.dispose();
  lintel.dispose();
  roof.name = '赭石穹窿与围岩';
  const north = new THREE.Mesh(patch(14, 30, (u, v) => {
    const x = 44.12 + u * 17.76, y = -7.62 + v * 7.06;
    const z = -44.87 + .29 * Math.sin(x * 1.68 + y * .96) + .18 * Math.sin(x * 4.3 - y * 4.85);
    return new THREE.Vector3(x, y, z);
  }), rock);
  north.name = '晶洞北侧岩层';
  const floor = new THREE.Mesh(patch(37, 30, (u, v) => {
    const x = 45.08 + u * 15.85, z = -25.8 - v * 19.88;
    const edge = Math.max(0, Math.abs(x - 53) - 4.68);
    const ripple = .027 * Math.sin(x * 4.1 + z * 3.6) + .021 * Math.sin(x * 7.47 - z * 5.58);
    return new THREE.Vector3(x, caveExit.y + .014 + ripple + edge * .1*THREE.MathUtils.smoothstep(Math.abs(z+35),1.9,2.7), z);
  }), rock);
  floor.name = '晶洞石灰沉积地面';
  group.add(roof, north, floor, talus(rock));

  const pool = patch(18, 33, (u, v) => {
    const x = 46.1 + u * 13.8;
    const shore = -42 + .28 * Math.sin(x * .83) + .15 * Math.sin(x * 2.4);
    return new THREE.Vector3(x, caveExit.y + .07, THREE.MathUtils.lerp(shore, -45.49, v));
  }, true);
  group.add(waterSurface('晶洞北侧翡翠水潭', pool, water));
}
