import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PaintedBatch } from '../recovery/world/PaintedBatch';
import { REGIONS, type RegionId } from './WorldRegistry';
import { sampleWorldHeight } from './WorldTerrain';

type XZ = { x: number; z: number };
type Batch = PaintedBatch;
type Ground = (x: number, z: number) => number;
const white = 0xd9ddd7, steel = 0x59646b, graphite = 0x303d48, glass = 0x688798;
const signal = 0xf5b82e, cyan = 0x38bdf8, concrete = 0xbcc8cc, sage = 0x728e69;
const sides = [-1, 1];

// Keep a level bearing under the deck. Span the low side of the footprint
// as well as the centre, with 10 cm of overlap to hide the cut at grade.
function footing(batch: Batch, ground: Ground, color: number,
                 x: number, z: number, w: number, d: number, top: number) {
  let low = ground(x, z);
  for (const i of sides) for (const j of sides)
    low = Math.min(low, ground(x + i*w/2, z + j*d/2));
  const bottom = low - .1;
  if (bottom < top) batch.add('box', color, x, (top+bottom)/2, z, w, top-bottom, d);
}

// Only the silhouette is submitted at long range. Both parts share vertex
// buffers and a single draw call. No proxies belong to the physics scene.
function lake(body: Batch, mid: Batch, ground: Ground) {
  body.add('trunk', white, 0, 15, 0, 11, 32, 11);
  body.add('round', graphite, 0, 30, 0, 17, 3, 17);
  body.add('round', cyan, 0, 34, 0, 11, 6, 11);
  body.add('round', white, 0, 38, 0, 15, 2, 15);
  body.add('spire', steel, 0, 45, 0, 3, 13, 3);
  body.add('hex', signal, 0, 51, 0, 1.6, 3, 1.6);
  mid.add('round', steel, 0, 26, 0, 11, 6, 11);
  mid.add('round', white, 0, 28, 0, 14, 2, 14);
  mid.add('trunk', graphite, 0, 3, 0, 18, 8, 18);
  for (const s of sides) {
    mid.limb([12 * s, ground(12 * s, 0) - 1, 0], [3 * s, 26, 0], 2, steel, 'box');
    mid.add('box', glass, 0, 15, 4.4 * s, 2, 17, 1.2);
    for (const t of sides) mid.add('box', steel, 4 * t, 34, 4 * s, 1, 7, 1);
    mid.add('box', concrete, 17 * s, 2.3, 0, 22, 1.7, 6);
    for (const x of [12, 24]) footing(mid, ground, steel, x * s, 0, 2, 4, 2);
    const x = 29 * s, y = ground(x,-6);
    footing(mid, ground, white, x, -6, 13, 9, y + 7);
    mid.add('box', glass, x, y + 5, -6, 13.5, 2, 9.5);
    mid.add('box', steel, x, y + 8, -6, 15, 1.5, 11, 0, .12);
  }
}

function outpost(body: Batch, mid: Batch, ground: Ground) {
  body.add('box', graphite, 0, 34, 0, 10, 70, 10);
  body.add('box', signal, 0, 61, 0, 5, 45, 5);
  footing(body, ground, concrete, 0, 0, 38, 38, 5);
  body.add('box', steel, 0, 10, 0, 25, 11, 25);
  body.add('box', graphite, 0, 32, 0, 19, 10, 19);
  for (const s of sides) {
    body.add('box', white, 6 * s, 48, 0, 4, 62, 12);
    body.add('box', white, 0, 48, 6 * s, 12, 62, 4);
    body.add('box', signal, 0, 42, 8 * s, 3, 50, 1);
    body.add('box', cyan, 8 * s, 42, 0, 1, 50, 3);
    body.limb([14 * s, 4, 0], [6 * s, 31, 0], 5, concrete, 'box');
    body.limb([0, 4, 14 * s], [0, 31, 6 * s], 5, concrete, 'box');
    for (const t of sides) {
      mid.add('box', graphite, 6 * s, 51, 6 * t, 3.5, 52, 3.5);
      mid.add('box', steel, 8 * s, 31, 8 * t, 5, 12, 5);
      mid.add('box', signal, 8 * s, 34, 8 * t, 5.5, 2, 5.5);
    }
    const hall = ground(20 * s,-14), silo = ground(29 * s,6);
    footing(mid, ground, steel, 20 * s, -14, 24, 14, hall + 11);
    mid.add('box', white, 20 * s, hall + 10, -14, 25, 5, 15);
    mid.add('round', concrete, 29 * s, silo + 11, 6, 8, 24, 8);
    mid.add('round', signal, 29 * s, silo + 20, 6, 8.5, 2.5, 8.5);
  }
  for (const h of [24, 39, 67]) mid.add('box', steel, 0, h, 0, 17, 2, 17);
  body.add('box', graphite, 0, 71, 0, 18, 5, 18);
  body.add('box', signal, 0, 72, 0, 19, 2, 19);
  body.add('box', white, 0, 77, 0, 16.5, 8, 16.5);
  mid.add('box', steel, 0, 82, 0, 8, 3, 8);
  body.add('box', steel, 0, 89, 0, 1.8, 15, 1.8);
}

function farm(body: Batch, mid: Batch, ground: Ground) {
  body.add('trunk', 0xcfb285, 0, 12, 0, 15, 28, 15);
  body.add('spire', 0x864e39, 0, 30, 0, 16, 10, 16);
  body.add('round', steel, 0, 26, 7, 5, 7, 5, 0, Math.PI / 2);
  mid.add('round', 0x72544a, 0, 17, 0, 18, 2, 18);
  mid.add('round', glass, 0, 20, 0, 13, 3, 13);
  mid.add('round', 0x72544a, 0, 3, 0, 16, 7, 16);
  for (let i = 0; i < 4; i++) {
    const a = .62 + i * Math.PI / 2;
    body.add('box', white, 10 * Math.cos(a), 26 + 10 * Math.sin(a), 10, 17, 3.3, 1.2, 0, 0, a);
    mid.add('box', 0x7d483b, 18 * Math.cos(a), 26 + 18 * Math.sin(a), 10, 2.4, 3.6, 1.4, 0, 0, a);
  }
  for (const s of sides) {
    const x = s * 21, z = s * 7, y = ground(x,z);
    footing(mid, ground, 0xc09369, x, z, 16, 22, y + 9);
    mid.add('box', 0xa57f61, x, y + 9, z, 10, 4, 22);
    mid.add('box', 0x6f5544, x, y + 4, z, 6, 8, 23);
    for (const side of sides) {
      mid.add('box', 0x8d4f39, x + side * 4.5, y + 10, z, 11, 2, 25, 0, 0, -.46 * side);
      mid.add('box', 0xf4b45b, x, y + 5, z + side * 11, 10, 2, .6);
    }
    mid.add('box', steel, x + 6, y + 10, z + 5, 2.5, 10, 2.5);
    for (const dx of [-6, 2, 9]) {
      const root = ground(x + dx, z - 17);
      mid.add('trunk', 0x805c46, x + dx, root + 3, z - 17, 2, 8, 2);
      mid.add('canopy', dx === 2 ? 0xe58d33 : 0xb34d34, x + dx, root + 9 - dx / 4, z - 17, 12, 10, 13);
    }
  }
}

function highlands(body: Batch, mid: Batch, ground: Ground) {
  // SKY+ is separated from the ridge by a band of open sky.
  body.add('box', graphite, 0, 61, -6, 40, 5, 25, .17, 0, -.12);
  body.add('box', concrete, 0, 65, -6, 44, 4, 27, .17, 0, -.12);
  body.add('box', glass, -7, 71, -7, 12, 10, 15, .17, 0, -.12);
  body.add('box', white, -7, 77, -7, 14, 3, 17, .17, 0, -.12);
  body.limb([-10, 75, -7], [-7, 92, -7], 2, steel);
  body.add('box', steel, 11, 68, -9, 14, 6, 12, .17, 0, -.12);
  mid.add('box', signal, 12, 68, -9, 3, 7, 13, .17, 0, -.12);
  mid.add('box', graphite, -10, 83, -7, 5, 11, 5, .17, 0, -.12);
  for (const s of sides) {
    body.add('hex', steel, 13 * s, 57 - s, -6, 12, 11, 12);
    body.add('hex', cyan, 13 * s, 51 - s, -6, 10, 2, 10);
    const foot = ground(16 * s,-19);
    mid.add('rock', 0x819293, 16 * s, foot + 5, -19, 38, 36 - s * 6, 41, .12);
    mid.add('rock', sage, 16 * s, foot + 13, -19, 36, 19 - s * 6, 37, .12);
    mid.add('box', steel, -7, 63, -6 + 13 * s, 16, 8, 3, .17, 0, -.12);
    mid.add('box', cyan, -7, 63, -6 + 13 * s, 12, 2, 4, .17, 0, -.12);
    mid.limb([15, 61, -6 + 9 * s], [31, 53 + s * 2, -6 + 9 * s], 2, steel, 'box');
    mid.limb([-15, 61, -6 + 5 * s], [-29, 70, -6 + 7 * s], 3, white, 'box');
    mid.add('hex', graphite, 13 * s, 54 - s, -6, 14, 2, 14);
  }
  // The lookout stands on the eastern rock, not on the meadow below it.
  const rock = ground(16,-19);
  mid.add('box', white, 22, rock + 24, -28, 9, 17, 9);
  mid.add('box', glass, 22, rock + 32, -28, 14, 4, 14);
  mid.add('box', steel, 22, rock + 35, -28, 16, 2, 16);
  mid.add('round', signal, 22, rock + 39, -28, 1.6, 7, 1.6);
}

function quarry(body: Batch, mid: Batch, ground: Ground) {
  for (const s of sides) {
    for (const t of sides) {
      body.limb([14 * s, ground(14 * s,11 * t) - 2, 11 * t], [5 * s, 25, 6 * t], 4.2, steel, 'box');
    }
    body.limb([-13, 23, 3 * s], [0, 55, 3 * s], 3, white, 'box');
    body.limb([10, 23, 3 * s], [0, 55, 3 * s], 3, white, 'box');
    body.limb([-5, 28, 3 * s], [45, 64, 3 * s], 3, concrete, 'box');
    mid.limb([-9, 34, 3 * s], [41, 70, 3 * s], 1.6, white, 'box');
    for (let i = 0; i < 7; i++) {
      const lo = i % 2 ? 1 : 0;
      mid.limb([i * 7 - 5 - lo * 4, i * 5 + 28 + lo * 6, 3 * s],
        [i * 7 - 2 + lo * 4, i * 5 + 39 - lo * 6, 3 * s], 1.6, steel, 'box');
    }
    mid.add('box', steel, 0, 6, 10 * s, 37, 4, 6);
    footing(mid, ground, concrete, 0, 10 * s, 41, 9, 4.5);
    mid.limb([-25, 26, 3 * s], [0, 55, 3 * s], 1, graphite);
    mid.limb([0, 55, 3 * s], [45, 64, 3 * s], 1, graphite);
    mid.limb([44, 63, 3 * s], [44, 32, s], .9, steel);
    const y = ground(18 * s,-21);
    footing(mid, ground, concrete, 18 * s, -21, 22, 13, y + 9);
    mid.add('box', steel, 18 * s, y + 9, -21, 23, 3, 14);
  }
  body.add('box', graphite, -6, 24, 0, 43, 6, 16);
  body.add('box', signal, -23, 27, 0, 13, 11, 17);
  body.add('box', signal, 0, 54, 0, 7, 5, 11);
  body.add('box', signal, 45, 64, 0, 7, 5, 11);
  mid.add('box', glass, 10, 30, 0, 12, 7, 12);
  mid.add('trunk', graphite, 44, 29, 0, 7, 7, 10);
  mid.limb([41, 70, 0], [45, 64, 0], 5, signal, 'box');
}

// Stamp each floor in the tilted tower's frame so the exposed slabs, glass
// curtain and service core shear together. Vines still hang vertically.
function ruin(body: Batch, mid: Batch, ground: Ground, x: number, z: number, h: number, tilt: number, width = 1) {
  const sin = Math.sin(tilt), cos = Math.cos(tilt);
  const base = ground(x,z);
  function slab(batch: Batch, tint: number, dx: number, y: number, dz: number, w: number, height: number, depth: number) {
    const u = dx * width;
    batch.add('box', tint, x + u * cos - y * sin, base + y * cos + u * sin, z + dz, w * Math.abs(width), height, depth, 0, 0, tilt);
  }
  slab(body, concrete, -4, h * .5 - 2, 0, 13, h + 6, 17);
  slab(body, glass, -3, h * .43, 0, 7, h * .9, 18);
  slab(body, steel, 5, h * .33, 0, 7, h * .73, 14);
  slab(body, white, 9, h * .34, 0, 3, h * .74, 17);
  slab(body, concrete, -8, h + 2, -3, 6, 12, 9);
  slab(mid, white, 1, h * .66, 0, 2.5, h * .71, 19);
  slab(mid, glass, -10, h * .52, -2, 1.6, h * .82, 10);
  slab(mid, steel, -3, h * .44, 0, 7, h * .08, 18.5);
  slab(mid, steel, -3, h * .75, 0, 7, h * .06, 18.5);
  for (let i = 0; i < 6; i++) {
    const y = h * (.58 + i * .078);
    slab(mid, concrete, 5 - Math.max(0, i - 3), y, 0, 13 - Math.max(0, i - 3) * 3, 1.6, 19);
  }
  for (const s of sides) {
    slab(mid, steel, 4, h * .8, s * 6, 1.4, h * .36, 1.4);
    const crown = x - h * sin - 5 * width;
    mid.add('canopy', sage, crown, base + h * cos, z + s * 5, 11, 7, 11);
    mid.add('trunk', sage, crown, base + h * cos - 5, z + s * 9, 3, 13, 3, 0, 0, Math.PI);
    mid.add('canopy', sage, x - h * .7 * sin + 8 * width, base + h * .7 * cos, z + s * 7, 8, 4, 10);
  }
}

function singularity(body: Batch, mid: Batch, ground: Ground) {
  ruin(body, mid, ground, -28, 3, 79, .19);
  ruin(body, mid, ground, 29, -2, 63, -.26, -1.24);
  for (const s of sides) {
    body.add('box', concrete, 23 * s, 31, 0, 25, 5, 13, 0, 0, s * .21);
    body.add('bud', 0x4175ab, 9 * s, 11, 0, 13, 32, 11, 0, .23, -.37 * s);
    mid.add('bud', cyan, 6 * s, 8, 6, 8, 25, 7, 0, .2, -.22 * s);
    mid.add('box', steel, 21 * s, 27, 0, 25, 2, 8, 0, 0, s * .21);
  }
  body.add('bud', 0x41b6e3, 0, 20, 0, 14, 48, 13, 0, -.15, .12);
}

function whitecove(body: Batch, mid: Batch, ground: Ground) {
  ruin(body, mid, ground, -34, -9, 48, .29, -.9);
  ruin(body, mid, ground, 0, -12, 94, .27, 1.42);
  ruin(body, mid, ground, 28, 2, 70, -.11, -.93);
  const plaza = ground(-7,16);
  footing(body, ground, glass, -7, 16, 23, 18, plaza + 35);
  body.add('box', white, -7, plaza + 34, 16, 27, 4, 21);
  body.add('canopy', sage, -10, plaza + 39, 16, 24, 12, 20);
  for (const s of sides) {
    mid.add('box', white, -7 + 11 * s, plaza + 17, 16, 2, 36, 20);
    mid.add('box', concrete, -7, plaza + 18 + 8 * s, 16, 24, 2, 20);
  }
  for (let i = 0; i < 5; i++) {
    const x = i * 13 - 28, z = 35 - (i % 2) * 4, y = ground(x,z) + i * 2.5;
    footing(mid, ground, concrete, x, z, 12, 12, y + 7.5);
    mid.add('box', 0xd59e62, x, y + 5, z, 12.5, 2.4, 12.5);
    mid.add('box', steel, x, y + 9, z, 13, 2, 14, 0, .18);
  }
}

const builders: Record<RegionId, (body: Batch, mid: Batch, ground: Ground) => void> = {
  frostlake: lake, outpost07: outpost, maplevale: farm, highlands, quarry04: quarry, singularity, whitecove,
};

// Two continuous, closed ridgelines beyond the corners of the playable map.
// The same angular samples run down each slope, with displaced foothills so
// highlights read as broad strokes rather than a row of repeating triangles.
function ridges() {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const count = 256;
  const foothill = new THREE.Color(0x507d81), rock = new THREE.Color(0x5d87b8);
  const snow = new THREE.Color(0xcfdfeb), tint = new THREE.Color();
  for (const layer of [0, 1]) {
    for (let row = 0; row <= 4; row++) {
      const start = positions.length / 3;
      for (let i = 0; i < count; i++) {
        const angle = i * 2 * Math.PI / count, a = angle + layer;
        const ridge = .48 * Math.sin(6*a) + .28 * Math.sin(13*a) + .17 * Math.cos(34*a) + .07 * Math.cos(73*a);
        const peak = (layer ? 184 : 78) * (1 + .64 * ridge);
        const fraction = row / 4;
        const r = 985 + 197 * layer + 143 * fraction + 36 * Math.sin(28*a + fraction);
        const y = row === 0 ? -135 : peak * (fraction + .07 * Math.sin(47*a + row));
        positions.push(Math.cos(angle) * r, y, Math.sin(angle) * r);
        tint.copy(foothill).lerp(rock, THREE.MathUtils.smoothstep(y, 0, 85))
          .lerp(snow, THREE.MathUtils.smoothstep(y, 171, 257))
          .multiplyScalar((layer ? 1 : .72) * (1 + .14 * Math.sin(43*a + 2*fraction)));
        colors.push(tint.r, tint.g, tint.b);
        if (row > 0) {
          const v = start + i, w = start + (i + 1) % count;
          indices.push(v - count, w - count, v, v, w - count, w);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    .setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    .setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Use the live fog colour, with a longer falloff than the original yard.
// Lighting, sky wash and valley mist are all evaluated per vertex.
function atmosphere(haze: THREE.Color, mountain = false, sun?:THREE.Vector3) {
  return new THREE.ShaderMaterial({
    vertexColors: true,
    transparent: !mountain,
    uniforms: { uCrystalSun:{value:sun??new THREE.Vector3()}, haze: { value: haze }, fade: { value: 1 }, ridge: { value: mountain ? 1 : 0 } },
    vertexShader: `
      uniform vec3 haze, uCrystalSun;
      uniform float ridge;
      varying vec3 tint;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.);
        float day = smoothstep(.05, .53, haze.g);
        float light = .62 + .64 * max(0., dot(normal, vec3(-.65,.53,-.54))) + .16 * abs(normal.z);
        vec3 albedo = color * light * mix(haze * 1.4, vec3(1.), day);
        float crystal=smoothstep(.14,.3,color.b-color.r)*smoothstep(.04,.16,color.g-color.r);
        float reverse=smoothstep(.1,.9,dot(normalize(eye.xyz),mat3(viewMatrix)*uCrystalSun));
        albedo+=color*vec3(.33,.59,1.)*(crystal*reverse*day);
        float height = smoothstep(0., 36. + ridge * 40., position.y);
        float fog = smoothstep(60., 1120., length(eye.xyz));
        float wash = mix(.045 + .45 * fog, .26 + .22 * fog, ridge);
        tint = mix(albedo, haze, wash + (1. - height) * .17);
        gl_Position = projectionMatrix * eye;
      }
    `,
    fragmentShader: `
      uniform float fade;
      varying vec3 tint;
      void main() {
        gl_FragColor = vec4(tint, fade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

type SkylineMesh = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

export class Landmarks {
  readonly root = new THREE.Group();
  private readonly haze = new THREE.Color(0xa7c2dc);
  private readonly sectors: { mesh: SkylineMesh; silhouette: number }[] = [];
  private readonly mountains = new THREE.Mesh(ridges(), atmosphere(this.haze, true));

  constructor(private readonly scene: THREE.Scene,sun?:THREE.Vector3) {
    this.root.name = 'world-landmarks';
    this.mountains.name = 'world-ridges';
    this.root.add(this.mountains);
    for (const { id, anchor } of REGIONS) {
      const body = new PaintedBatch(), mid = new PaintedBatch();
      const [x,,z] = anchor;
      // Survey once in absolute metres. SKY+ retains its authored flight datum.
      const base = id === 'highlands' ? anchor[1] : sampleWorldHeight(x,z);
      builders[id](body, mid, (u,v) => sampleWorldHeight(x+u,z+v) - base);
      const coarse = body.bake(), detail = mid.bake();
      const mesh = new THREE.Mesh(mergeGeometries([coarse, detail]), atmosphere(this.haze,false,id==='singularity'?sun:undefined));
      mesh.name = 'landmark-' + id;
      mesh.position.set(x,base,z);
      this.sectors.push({ mesh, silhouette: coarse.index!.count });
      this.root.add(mesh);
      coarse.dispose();
      detail.dispose();
    }
    scene.add(this.root);
  }

  /** A replay must not change the live visibility, material or LOD range. */
  shotGeometry(id:RegionId) {
    const source=this.sectors.find(s=>s.mesh.name==='landmark-'+id)!;
    const copy=source.mesh.geometry.clone();
    copy.setDrawRange(0,copy.index!.count);
    return copy;
  }

  update(player: XZ, origin: XZ, liveMill=false) {
    this.root.position.set(-origin.x, 0, -origin.z);
    if (this.scene.fog) this.haze.copy(this.scene.fog.color);
    for (const { mesh, silhouette } of this.sectors) {
      const distance = Math.hypot(mesh.position.x - player.x, mesh.position.z - player.z);
      // Hand over to the authored interactive district before players arrive.
      mesh.visible = distance > 140 && !(liveMill && mesh.name==='landmark-maplevale');
      mesh.material.uniforms.fade.value = THREE.MathUtils.smoothstep(distance, 140, 175);
      mesh.geometry.setDrawRange(0, distance >= 650 ? silhouette : mesh.geometry.index!.count);
    }
  }

  dispose() {
    this.root.removeFromParent();
    for (const mesh of this.root.children as SkylineMesh[]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.root.clear();
    this.sectors.length = 0;
  }
}
