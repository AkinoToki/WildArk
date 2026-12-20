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
  water.onBeforeRender = () => {
    material.uniforms.seconds.value = (performance.now() / 1000) % 600;
  };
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
  const cover = new THREE.Mesh(new THREE.BoxGeometry(7.95, .38, 10.79), rock);
  cover.position.set(53, -.34, -21.15);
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
    return new THREE.Vector3(x, deckY(z) - 1.88 + bank * .57 + .105 * Math.sin(z * 8.1 + x * 5.2), z);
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
    return new THREE.Vector3(channelX(z) + (u * 2 - 1) * radius, deckY(z) - 1.49, z);
  }, true);
  group.add(waterSurface('翡翠暗河', river, water));
}

export function addCavern(group: THREE.Group, rock: THREE.Material, water: THREE.ShaderMaterial): void {
  const vault = patch(46, 29, (u, v) => {
    const theta = u * Math.PI, z = -25.84 - v * 19.55;
    const radius = 7.98 + .28 * Math.sin(z * .73 + u * 9) + .16 * Math.sin(z * 2.7 + u * 31);
    const side = Math.sign(Math.cos(theta)) * Math.abs(Math.cos(theta)) ** .59;
    const rise = Math.sin(theta) ** .77;
    const height = 5.94 + .35 * Math.sin(z * .63 + u * 16) + .21 * Math.sin(z * 2.01 + u * 29);
    return new THREE.Vector3(53 + radius * side, caveExit.y - .18 + rise * height, z);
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
    return new THREE.Vector3(x, caveExit.y + .014 + ripple + edge * .1, z);
  }), rock);
  floor.name = '晶洞石灰沉积地面';
  group.add(roof, north, floor);

  const pool = patch(18, 33, (u, v) => {
    const x = 46.1 + u * 13.8;
    const shore = -42 + .28 * Math.sin(x * .83) + .15 * Math.sin(x * 2.4);
    return new THREE.Vector3(x, caveExit.y + .07, THREE.MathUtils.lerp(shore, -45.49, v));
  }, true);
  group.add(waterSurface('晶洞北侧翡翠水潭', pool, water));
}
