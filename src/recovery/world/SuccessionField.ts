import { siteRegion } from '../../world/WorldRegistry';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { PhysicsWorld } from '../../physics/PhysicsWorld';
import { builtTiles, span } from '../sim/architecture';
import { halfSize, stations, type HomesteadState, type Location } from '../sim/homestead';
import { successionRules as rules, type SuccessionSite } from '../sim/succession';
import type { Vec3Like } from '../sim/types';
import { PaintedBatch } from './PaintedBatch';

const TAU = Math.PI * 2;
const down = new THREE.Vector3(0, -1, 0);
const { smoothstep, lerp } = THREE.MathUtils;
const nearbyLimit = 10;
const groups = 5,
  groupSize = 4,
  saplingCount = 2,
  beeCount = 3;
type Spot = Vec3Like & { phase: number; scale: number; yaw: number; delay: number };
type Patch = { tufts: Spot[]; flowers: Spot[]; trees: Spot[] };
type Clearance = Vec3Like & { halfX: number; halfZ: number };
type Point = [number, number, number];

function sequence(at: Location) {
  // A patch retains its silhouette and visiting flock after a save or a world swap.
  let seed = Math.round((at.x + 48) * 4129 + (at.z + 48) * 12113 + at.y * 653) + 1;
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

// The central fold catches skylight above the two flanks. Length runs from
// the stem at local X=0 to the point at X=1, for blades, petals and primaries.
function foldedLeaf() {
  const leaf = new THREE.BufferGeometry()
    .setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [
          0, 0, 0, 0.34, 0.02, 0.48, 0.74, 0.11, 0.41, 1, -0.055, 0, 0.74, 0.11, -0.41, 0.34, 0.02, -0.48, 0.52,
          0.26, 0,
        ],
        3,
      ),
    )
    .setIndex([0, 1, 6, 1, 2, 6, 2, 3, 6, 3, 4, 6, 4, 5, 6, 5, 0, 6]);
  leaf.computeVertexNormals();
  return leaf;
}

function pioneer(leaf: THREE.BufferGeometry) {
  const b = new PaintedBatch();
  const colors = [0x338865, 0x77ad4b, 0x598f39, 0xb3c951, 0x669c53, 0x447754];
  // Cushions of moss hold the stems together on exposed stone and paving.
  b.add('rock', 0x365d46, 0.05, -0.012, 0.013, 0.43, 0.073, 0.38, 0.6);
  b.add('rock', 0x477743, -0.095, -0.005, -0.044, 0.27, 0.082, 0.24, -0.34);
  for (let i = 0; i < 4; i++) {
    b.add(leaf, i % 2 ? 0x85a74b : 0x4b8b48, 0, 0.024, 0, 0.29, 0.066, 0.15, 1.5 * i, 0, 0.12);
  }
  for (let i = 0; i < 19; i++) {
    const a = i * 2.4,
      radial = 0.07 + (i % 3) * 0.056;
    const x = Math.cos(a) * radial,
      z = Math.sin(a) * radial;
    b.add(
      leaf,
      colors[i % colors.length],
      x,
      -0.015,
      z,
      0.23 + (0.18 * ((i * 7) % 13)) / 13,
      0.18,
      i % 4 === 0 ? 0.145 : 0.066,
      -a,
      0,
      0.48 + (i % 5) * 0.216,
    );
  }
  // Taller, wind-bent seed spikes give the first season a readable silhouette.
  for (const side of [-1, 1]) {
    const x = side * 0.098,
      y = side > 0 ? 0.46 : 0.39;
    b.limb([x * 0.4, -0.01, 0.008], [x, y, 0.04], 0.012, 0x7e9b43, 'box');
    b.add('bud', side > 0 ? 0xf8cf68 : 0xd6be67, x, y, 0.04, 0.05, 0.13, 0.055, 0, 0.12, -0.18 * side);
  }
  return b.bake();
}

function wildflowers(leaf: THREE.BufferGeometry) {
  const b = new PaintedBatch();
  // Milk-white stars, coral cups and a violet spike at three different heights.
  for (const [x, y, z, petals, radius, color] of [
    [-0.12, 0.49, 0.08, 8, 0.109, 0xfff8d4],
    [0.115, 0.362, 0.11, 6, 0.088, 0xff7751],
    [0.042, 0.582, -0.11, 5, 0.085, 0xbb9afa],
    [0.073, 0.7, -0.115, 5, 0.062, 0x91beff],
  ]) {
    b.limb([x * 0.28, -0.016, z * 0.5], [x, y, z], 0.014, 0x477845, 'box');
    for (let k = 0; k < 3; k++) {
      b.add(
        leaf,
        k === 0 ? 0x3d8964 : 0x86bb56,
        x * 0.65,
        y * (0.26 + 0.13 * k),
        z * 0.7,
        0.16,
        0.086,
        0.064,
        k * 2.4 + z * 34,
        0,
        0.5,
      );
    }
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * TAU;
      b.add(
        leaf,
        color,
        x,
        y,
        z,
        radius,
        radius * 0.52,
        radius * 0.65,
        a,
        0,
        0.24 + Math.sin(a) * 0.24 + (petals === 6 ? 0.22 : 0),
      );
    }
    b.add('rock', 0xffbe39, x, y + 0.015, z, 0.081, 0.053, 0.079);
  }
  return b.bake();
}

function sapling(leaf: THREE.BufferGeometry) {
  const b = new PaintedBatch();
  const colors = [0x2a7459, 0x388a62, 0x55964d, 0x9dbf49, 0xcbd058];
  const elbow: Point = [-0.055, 0.52, 0.025];
  b.limb([0, -0.026, 0], elbow, 0.078, 0x674535);
  b.limb(elbow, [0, 1.08, 0], 0.048, 0x97603b);
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4,
      length = i === 7 ? 0 : 0.31 - i * 0.017;
    const x = Math.cos(a) * length,
      z = Math.sin(a) * length,
      y = 0.54 + i * 0.078;
    const fork: Point = [x * 0.72, y - 0.11, z * 0.72];
    if (i < 7) {
      b.limb([-0.031, y - 0.24, 0.01], fork, 0.035, 0x75543a);
      b.limb(fork, [x, y, z], 0.024, 0xa67648);
    }
    for (let k = 0; k < 7; k++) {
      const yaw = k * 2.4 + a,
        height = 0.24 + 0.15 * (k % 4);
      b.add(
        leaf,
        colors[Math.min(4, Math.floor((i + (k % 4)) / 2))],
        x,
        y - 0.023,
        z,
        0.16 + 0.064 * Math.cos(yaw),
        0.1,
        0.125,
        yaw,
        0,
        height,
      );
    }
    if (i % 2) {
      for (let j = 0; j < 3; j++) {
        b.add('rock', j === 2 ? 0xfac54c : 0xf17935, x + j * 0.034, y - j * 0.022, z, 0.059, 0.069, 0.063);
      }
    }
  }
  return b.bake();
}

function bee() {
  const b = new PaintedBatch();
  b.add('rock', 0xffc442, 0, 0, -0.011, 0.095, 0.093, 0.164);
  for (const z of [-0.053, 0.004]) b.add('hex', 0x502c21, 0, 0, z, 0.092, 0.022, 0.09, 0, Math.PI / 2);
  b.add('rock', 0x382d33, 0, 0.01, 0.063, 0.083, 0.083, 0.069);
  for (const x of [-0.026, 0.026]) b.add('bud', 0xffe197, x, 0.023, 0.083, 0.034, 0.041, 0.031);
  return b.bake();
}

function finch() {
  const b = new PaintedBatch();
  b.add('rock', 0x356687, 0, 0.009, -0.018, 0.209, 0.205, 0.326, 0, -0.24);
  b.add('rock', 0xff9350, 0, -0.013, 0.036, 0.179, 0.179, 0.227);
  b.add('rock', 0x214661, 0, 0.086, 0.107, 0.176, 0.174, 0.18);
  b.add('rock', 0xffebc9, 0, 0.046, 0.14, 0.144, 0.079, 0.11);
  b.limb([0, 0.08, 0.18], [0, 0.072, 0.256], 0.057, 0xfcc456, 'spire');
  for (const side of [-1, 1]) {
    const x = 0.063 * side;
    b.add('bud', 0xf7e9c7, x, 0.11, 0.127, 0.048, 0.043, 0.123, 0.25 * side);
    b.add('rock', 0x131c27, x, 0.099, 0.153, 0.036, 0.034, 0.032);
    b.add('bud', 0x244b6f, x * 0.44, 0, -0.202, 0.069, 0.048, 0.244, -0.093 * side, 0.08);
    b.limb([x * 0.58, -0.063, 0.012], [x * 0.62, -0.144, 0.044], 0.014, 0xb37437, 'box');
  }
  return b.bake();
}

function wing(leaf: THREE.BufferGeometry, feathered: boolean) {
  const b = new PaintedBatch();
  if (feathered) {
    for (let i = -2; i <= 2; i++) {
      b.add(
        leaf,
        Math.abs(i) === 2 ? 0x234564 : 0x518fa8,
        0,
        0,
        0,
        0.299 - Math.abs(i) * 0.032,
        0.054,
        0.079,
        i * 0.158,
      );
    }
    b.add(leaf, 0xc6eddd, 0, 0.01, 0, 0.174, 0.067, 0.132);
  } else {
    b.add(leaf, 0xd5fffc, 0, 0, 0, 0.123, 0.04, 0.078);
  }
  return b.bake();
}

function blocked(boxes: Clearance[], at: Vec3Like, radius: number) {
  return boxes.some(
    (b) =>
      Math.abs(at.y - b.y) < 1.5 &&
      Math.abs(at.x - b.x) < b.halfX + radius &&
      Math.abs(at.z - b.z) < b.halfZ + radius,
  );
}

function clearances(h: HomesteadState): Clearance[] {
  const boxes: Clearance[] = stations.map(({ x, y, z }) => ({ x, y, z, halfX: 1.45, halfZ: 1.4 }));
  for (const p of h.pieces) {
    if (!p.at) continue;
    const { x, z } = halfSize(p.kind, p.at.turn);
    boxes.push({ ...p.at, halfX: x, halfZ: z });
    if (p.kind === 'shelter') {
      const a = (p.at.turn * Math.PI) / 2;
      boxes.push({
        x: p.at.x + 2.08 * Math.sin(a),
        z: p.at.z + 2.08 * Math.cos(a),
        y: p.at.y,
        halfX: 0.96,
        halfZ: 0.96,
      });
    }
  }
  // Leave a landing at all four sides, including a door fitted after growth.
  for (const { at } of builtTiles(h)) {
    boxes.push({ ...at, halfX: span / 2, halfZ: span / 2 });
    boxes.push({ ...at, halfX: span / 2 + 1.2, halfZ: 0.94 });
    boxes.push({ ...at, halfX: 0.94, halfZ: span / 2 + 1.2 });
  }
  return boxes;
}

/** Visuals are rooted in terrain. Nothing here adds a collider or a light.
 * Ground queries run only for new patches and changes to the building layout. */
export class SuccessionField {
  private readonly root = new THREE.Group();
  private readonly material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 0.92,
  });
  private readonly grass: THREE.InstancedMesh;
  private readonly blooms: THREE.InstancedMesh;
  private readonly trees: THREE.InstancedMesh;
  private readonly bees: THREE.InstancedMesh;
  private readonly wings: THREE.InstancedMesh;
  private readonly birds: THREE.InstancedMesh;
  private readonly feathers: THREE.InstancedMesh;
  private readonly meshes: THREE.InstancedMesh[] = [];
  private readonly stamp = new THREE.Object3D();
  private readonly bounds = new THREE.Sphere();
  private readonly radius = new THREE.Sphere(new THREE.Vector3(), 4);
  private readonly tint = new THREE.Color();
  private readonly visible: SuccessionSite[] = [];
  private patches = new WeakMap<SuccessionSite, Patch>();
  private placements: (Location | null)[] = [];
  private obstacles: Clearance[] = [];
  private world?: RAPIER.World;
  private home?: HomesteadState;
  private time = 0;
  private disposed = false;

  constructor(private readonly physics: PhysicsWorld) {
    this.root.name = 'succession field';
    const leaf = foldedLeaf();
    const maximum = groups * groupSize;
    this.grass = this.batch('pioneer grass', pioneer(leaf), maximum);
    this.blooms = this.batch('wildflowers', wildflowers(leaf), maximum / 2);
    this.trees = this.batch('returning saplings', sapling(leaf), saplingCount);
    this.bees = this.batch('wild bees', bee(), beeCount);
    this.wings = this.batch('bee wings', wing(leaf, false), beeCount * 2);
    this.birds = this.batch('meadow finch', finch(), 1);
    this.feathers = this.batch('finch wings', wing(leaf, true), 2);
    leaf.dispose();
  }

  private batch(name: string, geometry: THREE.BufferGeometry, perSite: number) {
    const mesh = new THREE.InstancedMesh(geometry, this.material, perSite * nearbyLimit);
    mesh.name = name;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.receiveShadow = true;
    mesh.count = 0;
    mesh.boundingSphere = this.bounds;
    this.meshes.push(mesh);
    this.root.add(mesh);
    return mesh;
  }

  private ground(x: number, z: number, y: number) {
    if (x < -48 || x > 192 || Math.abs(z) > 48) return;
    const lake = this.physics.waterBounds;
    if (lake && y < lake.surfaceY && x > lake.minX && x < lake.maxX && z > lake.minZ && z < lake.maxZ) return;
    const hit = this.physics.world.castRayAndGetNormal(
      new RAPIER.Ray({ x, y: y + 1.35, z }, down),
      1.75,
      true,
      RAPIER.QueryFilterFlags.ONLY_FIXED,
      undefined,
      undefined,
      undefined,
      (c) => {
        const body = this.physics.bodyByHandle.get(c.handle);
        // Masks above use the just-edited plan. The retiring world may still
        // contain a house at its old position until the next physics sync.
        return (
          !body?.state.label.startsWith('营建 · ') && !body?.state.traits.has('Regrowable') && !body?.isIceConstruct
        );
      },
    );
    if (!hit || hit.normal.y < 0.88 || Math.abs(hit.timeOfImpact - 1.35) > 0.24) return;
    const body = this.physics.bodyByHandle.get(hit.collider.handle);
    if (body?.state.traits.has('BrittleRock') || body?.state.traits.has('Mechanical')) return;
    return y + 1.35 - hit.timeOfImpact;
  }

  private scatter(site: SuccessionSite): Patch {
    const { at } = site;
    const rand = sequence(at);
    const phase = rand() * TAU;
    const patch: Patch = { tufts: [], flowers: [], trees: [] };
    // Five uneven drifts, broken at beds, trunks, paths, doors and drop-offs.
    // Consume the same random sequence even when a new footprint hides a tuft.
    for (let i = 0; i < groups; i++) {
      const a = phase + (i / groups) * TAU + 0.45 * rand();
      const radius = 1.47 + rand() * 0.85;
      let tree = false;
      for (let j = 0; j < groupSize; j++) {
        const angle = a + 0.272 * j + 0.09 * rand();
        const d = radius + 0.56 * rand() - 0.23;
        const spot: Spot = {
          x: at.x + Math.cos(angle) * d,
          z: at.z + Math.sin(angle) * d,
          y: at.y,
          yaw: rand() * TAU,
          scale: 0.79 + rand() * 0.37,
          phase: rand() * TAU,
          delay: rand(),
        };
        if (blocked(this.obstacles, spot, 0.33)) continue;
        const ground = this.ground(spot.x, spot.z, at.y);
        if (ground === undefined) continue;
        spot.y = ground;
        patch.tufts.push(spot);
        if (j % 2) patch.flowers.push(spot);
        else if (!tree && patch.trees.length < saplingCount && !blocked(this.obstacles, spot, 0.65)) {
          patch.trees.push(spot);
          tree = true;
        }
      }
    }
    this.patches.set(site, patch);
    return patch;
  }

  private draw(
    mesh: THREE.InstancedMesh,
    x: number,
    y: number,
    z: number,
    size: number,
    yaw: number,
    roll = 0,
    pitch = 0,
    tint?: THREE.Color,
  ) {
    if (size < 0.012) return;
    const o = this.stamp;
    o.position.set(x, y, z);
    o.rotation.set(pitch, yaw, roll, 'YXZ');
    o.scale.setScalar(size);
    o.updateMatrix();
    if (tint) mesh.setColorAt(mesh.count, tint);
    mesh.setMatrixAt(mesh.count++, o.matrix);
  }

  private flutter(
    mesh: THREE.InstancedMesh,
    x: number,
    y: number,
    z: number,
    scale: number,
    yaw: number,
    reach: number,
    fold: number,
    flap: number,
  ) {
    for (let side = -1; side <= 1; side += 2) {
      // Turn both primaries towards the tail as the bird lands.
      const span = side * reach * scale;
      const angle = yaw + (side === 1 ? fold : Math.PI - fold);
      this.draw(mesh, x + Math.cos(yaw) * span, y, z - Math.sin(yaw) * span, scale, angle, flap);
    }
  }

  private forage(spot: Spot, scale: number, size: number) {
    const t = this.time + spot.phase * 3;
    const rise = 0.5 - 0.5 * Math.cos(t * 2.16);
    const reach = 0.09 + rise * 0.31;
    const angle = t * 1.73 + 0.28 * Math.sin(t * 2.8);
    const x = spot.x + reach * Math.sin(angle),
      z = spot.z + reach * 0.69 * Math.cos(angle);
    const y = spot.y + scale * 0.56 + 0.096 + 0.22 * rise + 0.027 * Math.cos(t * 5.3);
    const yaw = angle + Math.PI / 2;
    this.draw(this.bees, x, y, z, size, yaw, 0.21 * Math.cos(angle), 0.26 - 0.46 * rise);
    this.flutter(this.wings, x, y + 0.038 * size, z, size, yaw, 0.021, 0.42, 0.39 + 0.68 * Math.sin(t * 78));
  }

  private perch(spot: Spot, scale: number, size: number) {
    const time = this.time + spot.phase;
    // A short lifted hop, then a long rest with a head turn and folded wings.
    const trip = Math.min(1, (time % 9) / 1.32);
    const flying = Math.sin(trip * Math.PI);
    const x = spot.x + Math.sin(TAU * trip) * 0.27;
    const y = spot.y + scale * 1.097 + size * 0.134 + 0.44 * flying + 0.007 * Math.sin(time * 3.5);
    const z = spot.z + flying * 0.24;
    const yaw = spot.yaw + 0.67 * Math.sin(time * 1.31) + flying * 1.2;
    this.draw(this.birds, x, y, z, size, yaw, -0.24 * flying, 0.085 * Math.sin(time * 2.17));
    this.flutter(
      this.feathers,
      x,
      y + 0.034 * size,
      z,
      size,
      yaw,
      0.062,
      lerp(1.39, 0.26, flying),
      -0.18 + 0.97 * flying * Math.sin(time * 34),
    );
  }

  private plants(site: SuccessionSite, weight: number) {
    const patch = this.patches.get(site) ?? this.scatter(site);
    const { growth, wetTicks } = site;
    const wet = wetTicks / rules.retentionTicks;
    const foliage = this.tint.setRGB(1, 0.72 + 0.28 * wet, 0.54 + 0.46 * wet);
    for (const p of patch.tufts) {
      const size = p.scale * weight * smoothstep(growth, p.delay * 221, rules.grass + 65);
      const sway = 0.072 * Math.sin(this.time * 1.95 + 0.56 * p.x + 0.13 * p.phase);
      this.draw(this.grass, p.x, p.y, p.z, size, p.yaw, sway, sway * 0.48, foliage);
    }
    if (growth < rules.grass) return;
    const visitors = smoothstep(growth, rules.flowers - 1, rules.flowers + 83) * weight;
    for (const [i, p] of patch.flowers.entries()) {
      const size = p.scale * weight * smoothstep(growth, 557 + p.delay * 219, rules.flowers + 68);
      const sway = 0.082 * Math.sin(this.time * 1.88 + 0.51 * p.x + p.phase * 0.2);
      this.draw(this.blooms, p.x, p.y, p.z, size, p.yaw, sway, -0.4 * sway, foliage);
      if (i < beeCount && visitors > 0.015) this.forage(p, size, visitors);
    }
    if (growth <= rules.caps[1]) return;
    for (const [i, p] of patch.trees.entries()) {
      const size = p.scale * weight * smoothstep(growth, rules.caps[1] + p.delay * 132, rules.meadow + 160);
      const sway = 0.03 * Math.sin(this.time * 1.43 + p.phase);
      this.draw(this.trees, p.x, p.y, p.z, size, p.yaw, sway, 0.01, foliage);
      const resident = smoothstep(growth, rules.meadow, rules.meadow + 112) * weight;
      if (i === 0 && resident > 0.015) this.perch(p, size, resident);
    }
  }

  private syncLayout(h: HomesteadState) {
    const tiles = builtTiles(h);
    if (
      this.world === this.physics.world &&
      h === this.home &&
      this.placements.length === h.pieces.length + tiles.length &&
      h.pieces.every((p, i) => this.placements[i] === p.at) &&
      tiles.every((p, i) => this.placements[i + h.pieces.length] === p.at)
    )
      return;
    this.home = h;
    this.world = this.physics.world;
    this.placements = [...h.pieces.map((p) => p.at), ...tiles.map((t) => t.at)];
    this.obstacles = clearances(h);
    this.patches = new WeakMap();
  }

  update(h: HomesteadState | undefined, dt: number, focus?: Vec3Like): void {
    if (this.disposed) return;
    this.visible.length = 0;
    for (const mesh of this.meshes) mesh.count = 0;
    if (!h?.succession?.sites.length) {
      this.root.removeFromParent();
      this.home = undefined;
      this.world = undefined;
      this.placements.length = 0;
      this.obstacles.length = 0;
      return;
    }
    this.syncLayout(h);
    this.time += Math.max(0, Math.min(0.15, dt));
    this.bounds.makeEmpty();
    const distance = ({ at }: SuccessionSite) =>
      focus ? Math.hypot(at.x - focus.x, at.y - focus.y, at.z - focus.z) : 0;
    const region = this.physics.frame?.region;
    for (const site of h.succession.sites) {
      if (region && siteRegion(site.at) !== region) continue;
      if (site.growth && distance(site) < 38) this.visible.push(site);
    }
    if (this.visible.length > nearbyLimit) {
      this.visible.sort((a, b) => distance(a) - distance(b));
      this.visible.length = nearbyLimit;
    }
    this.root.visible = this.visible.length > 0;
    if (!this.root.visible) return;
    if (!this.root.parent) this.physics.scene.add(this.root);
    for (const site of this.visible) {
      this.radius.center.copy(site.at);
      this.bounds.union(this.radius);
      this.plants(site, 1 - smoothstep(distance(site), 28, 38));
    }
    for (const mesh of this.meshes) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.root.removeFromParent();
    this.root.clear();
    for (const mesh of this.meshes) {
      mesh.dispose();
      mesh.geometry.dispose();
    }
    this.material.dispose();
    this.home = undefined;
    this.world = undefined;
    this.placements.length = this.obstacles.length = this.visible.length = 0;
  }
}
