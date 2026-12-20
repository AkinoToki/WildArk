import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PhysicsWorld, SandboxBody } from '../../physics/PhysicsWorld';
import { WORLD_CONFIG } from '../sim/types';
import { PaintedBatch } from './PaintedBatch';

/** Approach positions along the two paths, kept clear of the physical counters. */
export const GARDEN_POINTS = {
  field: { x: 54.6, y: 0, z: 16.1 },
  maple: { x: 51.55, y: 0, z: 19.3 },
  hive: { x: 56.8, y: 0, z: 19.7 },
  kitchen: { x: 60.15, y: 0, z: 16.6 },
} as const;

export interface GardenView {
  unlocked: boolean;
  /** Growth fraction, or -1 for a felled tree. */
  tree: number;
  crop: number;
  water: number;
  hive: boolean;
  pollinating: boolean;
  tapped: boolean;
  meals: number;
}

const LOCKED: GardenView = {
  unlocked: false, tree: 1, crop: 0, water: 0, hive: false, pollinating: false, tapped: false, meals: 0,
};
const BARK = 0x72503a, WOOD = 0xad8154, BIRCH = 0xd5b786, FRAME = 0x364d4b;
const GOLD = 0xfbc147, IRON = 0x627877, COPPER = 0x527e72;
const { lerp, smoothstep, clamp } = THREE.MathUtils;
const BED_X = 54.65, BED_Z = 17.53;
const { seedbed } = WORLD_CONFIG.yard;
const CHANNEL = [
  new THREE.Vector2(seedbed.x + .4, seedbed.z + 1.18), new THREE.Vector2(seedbed.x + .4, 15.2),
  new THREE.Vector2(53.22, 15.59), new THREE.Vector2(53.22, 16.63),
];
const HIVE_ENTRANCE = new THREE.Vector3(GARDEN_POINTS.hive.x, .8, GARDEN_POINTS.hive.z + .035);
const ROWS = [16.91, 17.31, 17.74, 18.14];

function sequence(seed: number) {
  return () => (seed = seed * 16807 % 2147483647) / 2147483647;
}

function channel(batch: PaintedBatch, color: number, y: number, width: number, depth: number) {
  for (let i = 1; i < CHANNEL.length; i++) {
    const a = CHANNEL[i - 1], b = CHANNEL[i];
    batch.add('box', color, (a.x + b.x) / 2, y, (a.y + b.y) / 2,
      width, depth, a.distanceTo(b) + width * .65, Math.atan2(b.x - a.x, b.y - a.y));
  }
}

const SIGNS = [
  { title: 'PRTS  /  S3', text: '复苏苗圃', x: 57.35, y: 1.42, z: 15.04, w: 1.85, h: .47 },
  { title: '01  /  NURSERY', text: '花谷苗床', x: 55.51, y: .55, z: 16.48, w: .7, h: .24 },
  { title: '02  /  MAPLE', text: '采汁枫', x: 50.48, y: .88, z: 18.13, w: .81, h: .27 },
  { title: '03  /  APIARY', text: '蜂箱', x: 57.44, y: .83, z: 19.82, w: .68, h: .24 },
  { title: '04  /  FIELD KITCHEN', text: '野外厨房', x: GARDEN_POINTS.kitchen.x, y: 2.3, z: 16.83, w: 1.73, h: .43 },
];

function signAtlas(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128 * SIGNS.length;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  SIGNS.forEach(({ title, text }, i) => {
    const offset = i * 128, kitchen = i === 4;
    ctx.fillStyle = kitchen ? '#f4ba50' : '#203b34';
    ctx.fillRect(0, offset, 512, 128);
    ctx.fillStyle = kitchen ? '#634019' : '#eec26b';
    ctx.fillRect(14, offset + 15, 6, 98);
    ctx.font = '700 23px monospace';
    ctx.fillText(title, 35, offset + 43);
    ctx.fillStyle = kitchen ? '#2d291d' : '#fff4d6';
    ctx.font = '700 51px sans-serif';
    ctx.fillText(text, 33, offset + 102);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** S3 nursery beyond the service yard. Simulation time and stocks are owned by
 * RecoveryController. Only swaying plants, bees, water and fire use frame time. */
export class GardenYard {
  private readonly root = new THREE.Group();
  private readonly painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .86 });
  private readonly soilMaterial = new THREE.MeshStandardMaterial({ color: 0x826452, roughness: 1 });
  private readonly furrowMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  private readonly waterMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true, color: 0x7bbab5, roughness: .24, metalness: .14, emissive: 0x0b392f, emissiveIntensity: .3,
  });
  private readonly glow = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .55, emissive: 0xff6e24, emissiveIntensity: .15,
  });
  private readonly drySoil = new THREE.Color(0x826452);
  private readonly wetSoil = new THREE.Color(0x422f25);
  private readonly skyWater = new THREE.Color(0xa8e0cf);
  private readonly deepWater = new THREE.Color(0x478d83);
  private readonly dummy = new THREE.Object3D();
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly trunks = new THREE.Group();
  private readonly leaves = new THREE.Group();
  private readonly stump = new THREE.Group();
  private readonly tap = new THREE.Group();
  private readonly hive = new THREE.Group();
  private readonly meals = new THREE.Group();
  private readonly colliders: SandboxBody[] = [];
  private water!: THREE.Mesh;
  private flowers!: THREE.InstancedMesh;
  private stalks!: THREE.InstancedMesh;
  private grain!: THREE.InstancedMesh;
  private bees!: THREE.InstancedMesh;
  private wings!: THREE.InstancedMesh;
  private sapDrop!: THREE.Mesh;
  private coals!: THREE.Mesh;
  private time = 0;

  constructor(private readonly physics: PhysicsWorld) {
    this.root.name = 'recovery_s3_garden_yard';
  }

  mount(): void {
    if (!this.root.children.length) {
      this.buildPaths();
      this.buildField();
      this.buildMaple();
      this.buildHive();
      this.buildKitchen();
      this.buildSigns();
    }
    if (this.root.parent !== this.physics.scene) this.physics.scene.add(this.root);
    // The controller can remount either side of a complete physics reset.
    for (const body of this.colliders) {
      if (this.physics.bodies.includes(body)) this.physics.retireBody(body);
    }
    this.colliders.length = 0;
    this.collision(BED_X, .098, BED_Z, 1.62, .098, .94, '复苏苗圃 · 苗床');
    this.collision(GARDEN_POINTS.hive.x, .3, 20.2, .63, .3, .38, '复苏苗圃 · 蜂箱架');
    this.collision(GARDEN_POINTS.kitchen.x, .48, 17.44, 1.62, .48, .34, '复苏苗圃 · 厨房案台');
    this.collision(GARDEN_POINTS.kitchen.x - 1.23, .9, 19.23, .49, .9, .43, '复苏苗圃 · 炉台');
    this.time = 0;
    this.update(LOCKED, 0);
  }

  private collision(x: number, y: number, z: number, hx: number, hy: number, hz: number, label: string) {
    this.colliders.push(this.physics.addStaticBox(
      new THREE.Vector3(x, y, z), new THREE.Vector3(hx, hy, hz), new THREE.Group(), label
    ));
  }

  private mesh(batch: PaintedBatch, parent: THREE.Group, name: string, castShadow = false, material = this.painted) {
    const mesh = new THREE.Mesh(batch.bake(), material);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private instance(batch: PaintedBatch, count: number, name: string) {
    const mesh = new THREE.InstancedMesh(batch.bake(), this.painted, count);
    mesh.name = name;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Covers the entire hive-to-flower commute, even before the first update.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(BED_X + 1, .8, BED_Z), 3.5);
    mesh.receiveShadow = true;
    this.root.add(mesh);
    return mesh;
  }

  private buildPaths() {
    const batch = new PaintedBatch(), rand = sequence(7667);
    const paths = [
      [[55.3, 14.34], [55.14, 15.23], [56.8, 16.02], [57.65, 17.5], [57.89, 19.06], [58.38, 20.85]],
      [[51.72, 14.65], [51.33, 16.05], [51.66, 17.42], [52.29, 18.45], [52.72, 20.75]],
    ];
    for (const points of paths) {
      const spline = new THREE.SplineCurve(points.map(([x, z]) => new THREE.Vector2(x, z)));
      for (const p of spline.getSpacedPoints(18)) {
        batch.add('rock', 0x8f826a, p.x, -.005, p.y, 1.5 + rand() * .4, .05, .8, rand() * 6.28);
        for (const side of [-1, 1]) {
          const color = [0xa19177, 0xc5ac88, 0xad967b, 0xd1bc96][Math.floor(rand() * 4)];
          batch.add('rock', color, p.x + side * (.25 + .13 * rand()), .017, p.y + rand() * .13,
            .59 + rand() * .33, .06, .49 + rand() * .25, rand() * 6.28);
        }
      }
    }
    channel(batch, FRAME, .067, .27, .13);
    channel(batch, 0x776f56, .134, .22, .014);
    for (const z of [13.56, 14.45, 15.05]) batch.add('box', COPPER, CHANNEL[0].x, .13, z, .32, .18, .07);
    for (let i = 0; i < 35; i++) {
      const angle = rand() * Math.PI * 2, r = .75 + rand() * .54;
      const x = GARDEN_POINTS.maple.x + Math.cos(angle) * r, z = GARDEN_POINTS.maple.z + Math.sin(angle) * r * .74;
      batch.add('rock', [WOOD, 0xa49c75, 0xb28758][i % 3], x, .042, z, .1 + rand() * .27, .075, .12 + rand() * .22, angle);
    }
    this.mesh(batch, this.root, 'garden flagstones and irrigation channel');
    channel(batch, 0xf2ffef, .147, .17, .006);
    for (let z = 13.59; z < 15.08; z += .16) {
      batch.add('box', 0xffffff, CHANNEL[0].x + .02 * Math.cos(z * 70), .152, z, .05, .006, .052);
    }
    this.water = this.mesh(batch, this.root, 'garden running water', false, this.waterMaterial);
  }

  private buildField() {
    const box = new PaintedBatch();
    for (const x of [BED_X - 1.57, BED_X + 1.57]) box.add('box', BARK, x, .13, BED_Z, .13, .25, 1.99);
    for (const z of [BED_Z - .96, BED_Z + .96]) box.add('box', WOOD, BED_X, .14, z, 3.26, .28, .13);
    for (const x of [BED_X - 1.59, BED_X + 1.59]) for (const z of [BED_Z - .96, BED_Z + .96]) {
      box.add('box', FRAME, x, .28, z, .21, .08, .2);
      box.add('round', IRON, x, .326, z, .06, .022, .06);
    }
    for (let i = 0; i < 10; i++) box.add('rock', 0x9a7962, 53.28 + i * .296, .199, BED_Z - .57, .105, .035, .046, i);
    this.mesh(box, this.root, 'nursery timber and fixtures', true);
    const soil = new THREE.Mesh(new THREE.BoxGeometry(3.01, .155, 1.82), this.soilMaterial);
    soil.name = 'nursery soil';
    soil.position.set(BED_X, .123, BED_Z);
    soil.receiveShadow = true;
    this.root.add(soil);
    for (const z of ROWS) {
      box.add('rock', 0xcccccc, BED_X - .06, .209, z, 3.14, .065, .28);
      box.add('rock', 0xe7e7e7, BED_X + .05, .207, z + .063, 2.98, .05, .23, .014);
    }
    this.mesh(box, this.root, 'nursery raised rows', false, this.furrowMaterial);

    const plant = new PaintedBatch();
    plant.limb([0, 0, 0], [.06, .64, .02], .035, 0x41633c);
    for (const side of [-1, 1]) {
      plant.add('rock', side < 0 ? 0x86a84f : 0x59834b, .025 + side * .095,
        side < 0 ? .23 : .4, .01, .24, .055, .105, .3 * side, 0, side * .46);
    }
    this.stalks = this.instance(plant, 22, 'garden green stalks');
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4;
      plant.add('rock', i % 2 ? 0xf7ad2f : 0xffd957, .061 + .075 * Math.cos(angle), .66,
        .02 + .075 * Math.sin(angle), .14, .067, .097, -angle);
    }
    plant.add('rock', 0xda7e27, .061, .685, .02, .12, .09, .12);
    this.flowers = this.instance(plant, 22, 'garden marigold blossoms');
    plant.limb([0, 0, 0], [-.025, .68, 0], .025, 0xa8954f);
    for (let i = 0; i < 10; i++) {
      const angle = i * 2.4;
      plant.add('rock', i % 2 ? 0xe9c36f : 0xb39045, -.025 + .031 * Math.cos(angle),
        .5 + i * .032, .034 * Math.sin(angle), .046, .105, .046, angle, 0, -.28);
    }
    this.grain = this.instance(plant, 22, 'garden grain');
  }

  private buildMaple() {
    const { x, z } = GARDEN_POINTS.maple;
    const tree = new PaintedBatch(), crown = new PaintedBatch(), roots = new PaintedBatch();
    const stump = new PaintedBatch(), tap = new PaintedBatch(), rand = sequence(4019);
    tree.limb([0, 0, 0], [.09, 1.19, 0], .52, 0x684637);
    tree.limb([.09, 1.12, 0], [-.08, 2.22, .15], .38, BARK);
    tree.limb([-.08, 2.13, .15], [.12, 3.22, .18], .25, WOOD);
    tree.limb([.12, 3.17, .18], [.35, 4.18, .4], .16, BARK);
    const colors = [0xc6a746, 0xcaa950, 0xda904c, 0x9caa57, 0xd5b75b, 0xa8ac58, 0xc47643];
    for (let i = 0; i < 7; i++) {
      const angle = i * 2.39996, radius = 1.2 + rand() * .47;
      const dx = Math.cos(angle) * radius, dz = Math.sin(angle) * radius, y = 2.94 + rand() * 1.09;
      tree.limb([.04, y - 1.5, .1], [dx * .61, y - .53, dz * .57], .2 - .01 * i, BARK);
      tree.limb([dx * .59, y - .56, dz * .55], [dx, y, dz], .105, WOOD);
      for (let j = 0; j < 6; j++) {
        const yaw = j * 2.39996 + angle, offset = .23 + rand() * .42;
        crown.add('canopy', colors[(i + j * 3) % colors.length], dx + offset * Math.cos(yaw),
          y + .3 + .39 * rand(), dz + offset * Math.sin(yaw),
          .91 + .42 * rand(), .46 + .41 * rand(), .82 + .58 * rand(), yaw, .14 * rand());
      }
    }
    for (let i = 0; i < 7; i++) {
      const angle = i * 2.4, dx = Math.cos(angle), dz = Math.sin(angle);
      crown.add('canopy', colors[i], .39 + .54 * dx, 4.27 + rand() * .43,
        .18 + .58 * dz, 1.15, .61 + rand() * .29, .84, angle, .25);
      roots.limb([0, .17, 0], [.66 * dx, .018, .53 * dz], .19, BARK);
      stump.limb([0, .16, 0], [.36 * dx, .022, .33 * dz], .11, BARK);
    }
    stump.add('trunk', 0x78543d, 0, .155, 0, .54, .32, .49);
    for (const [width, y, color] of [
      [.35, .318, 0xbd925e], [.28, .326, 0x8f6340], [.23, .331, 0xb18155], [.12, .335, 0xcca674],
    ]) stump.add('round', color, 0, y, 0, width, .008, width);
    tap.limb([.037, .96, -.19], [.08, .92, -.45], .065, COPPER, 'round');
    tap.limb([.08, .92, -.43], [.08, .85, -.43], .054, COPPER, 'round');
    tap.add('round', IRON, .08, .37, -.46, .38, .43, .35);
    tap.add('round', 0xa5b5a7, .08, .59, -.46, .4, .042, .37);
    tap.add('round', 0xc99343, .08, .616, -.46, .32, .016, .29);
    const drop = new PaintedBatch();
    drop.add('rock', 0xd39343, 0, 0, 0, .045, .075, .045);
    this.sapDrop = this.mesh(drop, this.tap, 'garden falling sap');
    this.mesh(roots, this.trunks, 'maple exposed roots', true);
    this.mesh(tree, this.trunks, 'garden branching maple', true);
    this.mesh(crown, this.leaves, 'garden maple canopy', true);
    this.mesh(stump, this.stump, 'garden maple stump', true);
    this.mesh(tap, this.tap, 'garden copper sap tap and pail', true);
    this.trunks.add(this.leaves);
    for (const group of [this.trunks, this.tap, this.stump]) {
      group.position.set(x, 0, z);
      this.root.add(group);
    }
  }

  private buildHive() {
    const { x, z } = GARDEN_POINTS.hive;
    const batch = new PaintedBatch();
    for (const dx of [-.49, .49]) for (const dz of [-.3, .3]) {
      batch.add('box', BARK, x + dx, .28, z + .5 + dz, .11, .56, .11);
    }
    batch.add('box', WOOD, x, .56, z + .5, 1.26, .14, .79);
    batch.add('box', FRAME, x, .38, z + .5, 1.07, .09, .08);
    this.mesh(batch, this.root, 'garden apiary stand', true);
    for (let i = 0; i < 3; i++) {
      const y = .72 + .21 * i;
      batch.add('box', i === 1 ? GOLD : 0xe2ac62, x, y, z + .47, .99, .18, .63);
      batch.add('box', WOOD, x, y, z + .151, .35, .052, .04);
    }
    batch.add('box', FRAME, x, .79, z + .145, .5, .062, .055);
    batch.add('box', BIRCH, x, .727, z + .075, .66, .044, .24);
    batch.add('box', COPPER, x, 1.23, z + .47, 1.14, .11, .77, 0, .12);
    batch.add('box', WOOD, x + .04, 1.08, z + .114, .57, .25, .04);
    for (let i = 0; i < 7; i++) {
      const angle = (i - 1) * Math.PI / 3;
      const dx = i === 0 ? 0 : .092 * Math.cos(angle), dy = i === 0 ? 0 : .092 * Math.sin(angle);
      batch.add('hex', 0xfbc958, x + .04 + dx, 1.075 + dy, z + .086, .102, .02, .102, 0, Math.PI / 2);
      batch.add('hex', 0x956237, x + .04 + dx, 1.075 + dy, z + .072, .058, .02, .058, 0, Math.PI / 2);
    }
    this.mesh(batch, this.hive, 'garden honeycomb hive', true);
    this.root.add(this.hive);

    batch.add('rock', 0x322b29, 0, 0, .058, .071, .068, .07);
    batch.add('rock', 0xf0b63d, 0, 0, -.019, .113, .099, .166);
    for (const dz of [-.035, .026]) batch.add('rock', 0x372d25, 0, 0, dz, .119, .103, .036);
    this.bees = this.instance(batch, 8, 'garden bees');
    for (const side of [-1, 1]) {
      batch.add('rock', 0xe6efdc, side * .063, .053, -.012, .094, .017, .065, side * .35, 0, side * .19);
    }
    this.wings = this.instance(batch, 8, 'garden bee wings');
  }

  private buildKitchen() {
    const { x } = GARDEN_POINTS.kitchen;
    const batch = new PaintedBatch(), counter = 17.44, stove = 19.25;
    for (let i = 0; i < 13; i++) {
      batch.add('box', [0xbb936b, 0xa48060, 0xc0966e][i % 3], x + (i - 6) * .276, .037, 18.46, .264, .075, 2.76);
    }
    for (const side of [-1, 1]) {
      const post = x + side * 1.56;
      for (const z of [17.16, 19.57]) {
        batch.add('box', BARK, post, 1.21, z, .17, 2.45, .18);
        batch.add('box', FRAME, post, .11, z, .21, .21, .21);
      }
      batch.limb([post, 1.94, 17.16], [post - side * .47, 2.4, 17.16], .12, WOOD, 'box');
    }
    for (let i = 0; i < 12; i++) {
      const panel = x + (i - 5.5) * .335;
      batch.add('box', [GOLD, 0xefae42, 0xffd078, 0xe6aa43][i % 4], panel, 2.52, 18.38, .328, .085, 3.04, 0, -.17);
      batch.add('box', i % 3 ? 0xc5832d : 0xe2a53f, panel - .166, 2.566, 18.38, .031, .044, 3.06, 0, -.17);
      batch.add('box', i % 2 ? 0xf8c552 : 0xf3de95, panel, 2.16, 16.886, .33, .228, .055, 0, .08);
    }
    batch.add('box', WOOD, x, 2.32, 16.91, 4.06, .135, .14);
    batch.add('box', BARK, x, .88, counter, 3.32, .16, .71);
    batch.add('box', BIRCH, x, .977, counter, 3.42, .13, .8);
    for (let i = 0; i < 15; i++) {
      batch.add('box', [0x876347, 0xaa8056, 0x95704d, 0xbe9663][i % 4],
        x + (i - 7) * .21, .46, 17.22, .198, .8, .18);
    }
    for (const y of [.24, .74]) batch.add('box', WOOD, x, y, 17.09, 3.28, .09, .095);
    batch.add('box', BARK, x + .48, .75, 19.48, 2.14, 1.42, .18);
    batch.add('box', BIRCH, x + .51, 1.47, 19.38, 2.11, .096, .49);
    for (let i = 0; i < 5; i++) {
      const jar = x - .13 + i * .33;
      batch.add('round', i % 2 ? COPPER : 0xad7d4d, jar, 1.609, 19.42, .18, .22, .18);
      batch.add('round', 0xd5a55c, jar, 1.73, 19.42, .194, .054, .19);
    }
    const hearth = x - 1.23;
    for (let row = 0; row < 5; row++) for (let col = 0; col < 4; col++) {
      const brick = hearth + (col - 1.5) * .235 + (row % 2 ? .045 : 0);
      batch.add('box', [0x7e5744, 0x9b6b56, 0xa77963, 0x856755][(row + col) % 4],
        brick, .15 + row * .172, stove, .23, .159, .84);
    }
    batch.add('box', FRAME, hearth, .948, stove, 1.03, .13, .94);
    batch.add('box', 0x222d2e, hearth, .47, 18.8, .57, .35, .07);
    batch.add('round', FRAME, hearth + .27, 1.91, 19.51, .23, 2.04, .23);
    batch.add('round', IRON, hearth + .27, 2.94, 19.51, .36, .088, .36);
    batch.add('round', 0x293935, hearth, 1.142, 19.08, .44, .29, .44);
    batch.add('round', COPPER, hearth, 1.3, 19.08, .48, .056, .48);
    batch.add('round', BARK, hearth, 1.348, 19.08, .085, .058, .085);
    batch.add('box', WOOD, x + .91, 1.053, counter - .075, .6, .063, .45, .09);
    this.mesh(batch, this.root, 'garden timber field kitchen and brick stove', true);
    for (let i = 0; i < 6; i++) {
      batch.add('rock', [0xf5a246, 0xf16d2c, 0x9c452e][i % 3],
        hearth + (i - 2.5) * .067, .39 + .035 * (i % 2), 18.757, .105, .072, .045, i);
    }
    this.coals = this.mesh(batch, this.root, 'garden glowing coals', false, this.glow);
    for (const [dx, dz, width] of [[-.61, .035, .33], [.05, -.12, .26], [.46, .04, .2]]) {
      batch.add('round', 0xe4cfa7, x + dx, 1.057, counter + dz, width, .036, width);
      batch.add('rock', 0xc18a41, x + dx, 1.104, counter + dz, width * .79, .095, width * .71);
      batch.add('rock', 0x788d45, x + dx + .055, 1.14, counter + dz - .035, .079, .025, .084);
    }
    this.mesh(batch, this.meals, 'garden plated field rations');
    this.root.add(this.meals);
  }

  private buildSigns() {
    const batch = new PaintedBatch(), map = signAtlas();
    const signs = SIGNS.map(({ x, y, z, w, h }, i) => {
      batch.add('box', i === 4 ? BARK : FRAME, x, y, z + .05, w + .045, h + .045, .09);
      if (i < 4) for (const dx of i === 0 ? [-w * .41, w * .41] : [0]) {
        batch.add('box', WOOD, x + dx, y * .48, z + .07, .08, y + .07, .08);
      }
      const plane = new THREE.PlaneGeometry(w, h);
      const uv = plane.getAttribute('uv');
      for (let j = 0; j < uv.count; j++) {
        uv.setY(j, (SIGNS.length - 1 - i + uv.getY(j) * .97 + .015) / SIGNS.length);
      }
      return plane.rotateY(Math.PI).translate(x, y, z);
    });
    const labels = new THREE.Mesh(mergeGeometries(signs), new THREE.MeshStandardMaterial({
      map, color: map ? 0xfff8e8 : 0x315047, roughness: .84, emissive: 0x262518, emissiveIntensity: .16,
    }));
    labels.name = 'garden PRTS labels';
    this.root.add(labels);
    for (const sign of signs) sign.dispose();
    this.mesh(batch, this.root, 'garden PRTS wayfinding boards');
  }

  update(view: GardenView, dt: number): void {
    if (!this.water) return;
    this.time += clamp(dt, 0, .1);
    const moisture = view.unlocked ? clamp(view.water, 0, 1) : 0;
    const crop = view.unlocked ? clamp(view.crop, 0, 1) : 0;
    this.soilMaterial.color.copy(this.drySoil).lerp(this.wetSoil, moisture);
    this.furrowMaterial.color.copy(this.soilMaterial.color);
    this.water.visible = moisture > 0;
    if (this.water.visible) {
      const wave = .09 * Math.sin(3.5 * this.time) + .075 * Math.sin(6.8 * this.time);
      this.waterMaterial.color.copy(this.deepWater).lerp(this.skyWater, .25 + moisture * .45 + wave);
      this.waterMaterial.emissiveIntensity = .08 + moisture * .16;
    }
    const tree = view.unlocked ? clamp(view.tree, 0, 1) : .66;
    this.trunks.visible = view.tree >= 0;
    this.stump.visible = view.tree < 0;
    const width = lerp(.115, 1, tree);
    this.trunks.scale.set(width, lerp(.18, 1, tree), width);
    this.leaves.scale.setScalar(lerp(.65, 1, tree));
    this.leaves.rotation.z = Math.sin(this.time * .78) * .008 * tree;
    this.tap.visible = view.unlocked && view.tapped && tree >= 1;
    if (this.tap.visible) {
      const t = this.time * .95 % 1;
      this.sapDrop.position.set(.08, lerp(.84, .627, t ** 2), -.43);
    }
    this.hive.visible = view.unlocked && view.hive;
    this.meals.visible = view.unlocked && view.meals > 0;
    this.coals.visible = view.unlocked;
    if (this.coals.visible) this.glow.emissiveIntensity = .19 + .066 * Math.sin(8 * this.time);
    this.updateCrops(crop);
    this.updateBees(view.unlocked && view.pollinating && crop > 0, this.hive.visible, crop);
  }

  private updateCrops(crop: number) {
    this.stalks.visible = this.grain.visible = crop > 0;
    this.flowers.visible = crop > .32;
    if (!this.stalks.visible) return;
    const height = lerp(.15, 1, smoothstep(crop, 0, .92));
    const width = lerp(.33, 1, smoothstep(crop, 0, .78));
    this.setPlants(this.stalks, height, width, 0);
    this.setPlants(this.grain, height, width, 2);
    if (this.flowers.visible) this.setPlants(this.flowers, height, width, 0);
  }

  private setPlants(plants: THREE.InstancedMesh, height: number, width: number, row: number) {
    for (let i = 0; i < plants.count; i++) {
      const col = i % 11, z = ROWS[row + Math.floor(i / 11)], variation = Math.cos(i * 2.38 + row) * .12;
      const x = BED_X + (col - 5) * .263 + variation * .36;
      this.dummy.position.set(x, .222, z + variation * .5);
      this.dummy.scale.set(width, height * (1 + variation), width);
      this.dummy.rotation.set(.06 * Math.sin(this.time * 1.65 + col * .4), i * 2.4,
        .09 * Math.sin(this.time * 2.1 + col * .33 + z));
      this.dummy.updateMatrix();
      plants.setMatrixAt(i, this.dummy.matrix);
    }
    plants.instanceMatrix.needsUpdate = true;
  }

  private updateBees(active: boolean, built: boolean, crop: number) {
    this.bees.visible = this.wings.visible = active;
    if (!active) return;
    this.bees.count = this.wings.count = built ? 8 : 4;
    for (let i = 0; i < this.bees.count; i++) {
      const cycle = this.time * (.205 + i % 3 * .021) + i / this.bees.count;
      const t = (1 - Math.cos(cycle * Math.PI * 2)) * .5, phase = this.time * 2.2 + i * 2.4;
      this.to.set(BED_X + (i / 7 - .5) * 2.74, lerp(.46, .96, crop), ROWS[i % 3]);
      if (built) this.from.copy(HIVE_ENTRANCE);
      else this.from.set(this.to.x - .55, 1.23, this.to.z + .35);
      this.dummy.position.copy(this.from).lerp(this.to, t);
      this.dummy.position.x += .13 * Math.sin(phase);
      this.dummy.position.y += .28 * Math.sin(t * Math.PI) + .06 * Math.cos(phase * 1.66);
      this.dummy.position.z += .1 * Math.cos(phase);
      const yaw = Math.atan2(this.to.x - this.from.x, this.to.z - this.from.z) + (cycle % 1 > .5 ? Math.PI : 0);
      this.dummy.rotation.set(.13 * Math.sin(phase), yaw, .18 * Math.sin(phase));
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      this.bees.setMatrixAt(i, this.dummy.matrix);
      this.dummy.scale.x += .23 * Math.sin(this.time * 63 + i);
      this.dummy.rotation.z += .48 * Math.sin(this.time * 48 + i * 4);
      this.dummy.updateMatrix();
      this.wings.setMatrixAt(i, this.dummy.matrix);
    }
    this.bees.instanceMatrix.needsUpdate = this.wings.instanceMatrix.needsUpdate = true;
  }
}
