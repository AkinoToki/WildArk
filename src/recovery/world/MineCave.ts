import * as THREE from 'three';
import type { PhysicsWorld, SandboxBody } from '../../physics/PhysicsWorld';
import { buildRangeStone } from '../../visuals/RangeStone';
import { spawnVolatileCrystal } from '../../sandbox/RangeBodies';
import { WORLD_CONFIG, type ItemId, type VeinState } from '../sim/types';

export interface OreVisualHandle {
  group: THREE.Group;
  frostCracks: THREE.Object3D;
}

export interface CaveBuildResult {
  decorGroup: THREE.Group;
  boulder: SandboxBody;
  crystal: SandboxBody;
}

function makeMat(
  color: number,
  roughness: number,
  metalness: number,
  emissive = 0x000000,
  emissiveIntensity = 0
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
  });
}

function buildCrystalSpire(
  radius: number,
  shaftHeight: number,
  tipHeight: number,
  mat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.88, radius, shaftHeight, 6),
    mat
  );
  shaft.position.y = shaftHeight / 2;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.88, tipHeight, 6), mat);
  tip.position.y = shaftHeight + tipHeight / 2;
  g.add(shaft, tip);
  return g;
}

/**
 * Builds the subterranean mine complex extending below y = 0:
 * 1. Surface Headhouse & Retaining Parapet at x ∈ [50, 56], z ∈ [-16, -4], y = 0
 * 2. Vaulted Industrial Canal Tunnel descending along -Z from (53, 0, -4) to (53, -7.2, -26)
 *    with sloped steel catwalk ramp, guardrails, turquoise subterranean canal, warm amber lamps
 *    & glowing industrial overhead signs (Reference Image 1).
 * 3. Deep Giant Crystal Grotto at x ∈ [45.5, 60.5], z ∈ [-45.5, -26], floor y = -7.2,
 *    warm ochre cavern ceiling and towering diagonal translucent hexagonal crystal monoliths
 *    framing the destructible ore veins (Reference Image 2).
 */
export function buildShortMineCave(physics: PhysicsWorld): CaveBuildResult {
  const decorGroup = new THREE.Group();
  decorGroup.name = 'recovery_underground_mine';

  const rockMat = makeMat(0x47413c, 0.94, 0.05, 0x161311, 0.25);
  const ochreCeilingMat = makeMat(0x6e543a, 0.95, 0.04, 0x241a11, 0.28);
  const grottoFloorMat = makeMat(0x524b43, 0.96, 0.04, 0x181512, 0.22);
  const steelMat = makeMat(0x2d343b, 0.62, 0.58, 0x0c1014, 0.15);
  const catwalkMat = makeMat(0x3f474e, 0.55, 0.65, 0x12181f, 0.2);
  const hazardMat = makeMat(0xeab308, 0.45, 0.2, 0x784c04, 0.25);
  const lampMat = makeMat(0xffdfa0, 0.2, 0.1, 0xffb347, 1.85);
  const neonSignMat = makeMat(0xff9b66, 0.2, 0.1, 0xff6229, 2.2);
  const canalWaterMat = new THREE.MeshStandardMaterial({
    color: 0x149c96,
    emissive: 0x0d7a7d,
    emissiveIntensity: 0.72,
    roughness: 0.14,
    metalness: 0.22,
    transparent: true,
    opacity: 0.9,
  });
  const crystalMat = new THREE.MeshStandardMaterial({
    color: 0xeaf7fa,
    emissive: 0x9bd7e8,
    emissiveIntensity: 0.42,
    roughness: 0.14,
    metalness: 0.06,
    transparent: true,
    opacity: 0.86,
  });
  const crystalCoreMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xcbeff7,
    emissiveIntensity: 0.6,
    roughness: 0.1,
    metalness: 0.04,
    transparent: true,
    opacity: 0.78,
  });

  const addBox = (
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
    label: string,
    mat = rockMat,
    rot?: THREE.Quaternion
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2), mat);
    mesh.receiveShadow = true;
    physics.addStaticBox(
      new THREE.Vector3(cx, cy, cz),
      new THREE.Vector3(hx, hy, hz),
      mesh,
      label,
      [],
      rot
    );
  };

  // =========================================================================
  // 1. SURFACE HEADHOUSE & SHAFT COLLAR (x ∈ [50, 56], z ∈ [-16, -4], y = 0)
  // =========================================================================
  // Safety retaining parapets around West, East, and North edges of the open descent
  addBox(49.75, 0.48, -10.0, 0.28, 0.48, 6.2, '矿井西护栏墙', steelMat);
  addBox(56.25, 0.48, -10.0, 0.28, 0.48, 6.2, '矿井东护栏墙', steelMat);
  addBox(53.0, 0.48, -16.15, 3.5, 0.48, 0.28, '矿井北护栏墙', steelMat);

  // Portal gantry arch framing the South entry (z = -4.0)
  const gantryL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.6, 0.35), steelMat);
  gantryL.position.set(50.0, 1.8, -4.1);
  const gantryR = gantryL.clone();
  gantryR.position.x = 56.0;
  const gantryTop = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.38, 0.42), steelMat);
  gantryTop.position.set(53.0, 3.65, -4.1);
  const gantryStripe = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.18, 0.46), hazardMat);
  gantryStripe.position.set(53.0, 3.4, -4.1);
  const portalLamp = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 0.24), neonSignMat);
  portalLamp.position.set(53.0, 3.15, -4.1);
  decorGroup.add(gantryL, gantryR, gantryTop, gantryStripe, portalLamp);

  // =========================================================================
  // 2. DESCENDING INDUSTRIAL CANAL TUNNEL (z: -4 -> -26, y: 0 -> -7.2)
  // =========================================================================
  const run = 22.0;
  const drop = 7.2;
  const slopeLen = Math.hypot(run, drop);
  const slopeAngle = Math.atan2(drop, run); // ~18.12 deg, cos = 0.95 >= WALKABLE (0.68)
  const rampQuat = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(1, 0, 0),
    -slopeAngle
  );
  const rampThick = 0.48;
  const rampCenter = new THREE.Vector3(
    53.0,
    -drop / 2 - (rampThick / 2) * Math.cos(slopeAngle),
    -4.0 - run / 2 + (rampThick / 2) * Math.sin(slopeAngle)
  );

  // Main walkable sloped catwalk ramp (exact flush at (53, 0, -4) and (53, -7.2, -26))
  addBox(
    rampCenter.x,
    rampCenter.y,
    rampCenter.z,
    2.1,
    rampThick / 2,
    slopeLen / 2,
    '地下矿道斜坡步道',
    catwalkMat,
    rampQuat
  );

  // Visual industrial stair treads & twin steel guardrails along the ramp
  const treadGeo = new THREE.BoxGeometry(3.8, 0.06, 0.32);
  for (let i = 1; i <= 24; i++) {
    const t = i / 25;
    const z = -4.0 - run * t;
    const y = -drop * t;
    const tread = new THREE.Mesh(treadGeo, i % 4 === 0 ? hazardMat : steelMat);
    tread.position.set(53.0, y + 0.02, z);
    decorGroup.add(tread);
  }
  const railGeo = new THREE.BoxGeometry(0.1, 0.1, slopeLen);
  for (const rx of [50.98, 55.02]) {
    const topRail = new THREE.Mesh(railGeo, steelMat);
    topRail.position.set(rx, -drop / 2 + 1.05, -15.0);
    topRail.quaternion.copy(rampQuat);
    const midRail = new THREE.Mesh(railGeo, steelMat);
    midRail.position.set(rx, -drop / 2 + 0.55, -15.0);
    midRail.quaternion.copy(rampQuat);
    decorGroup.add(topRail, midRail);

    // Vertical stanchions
    for (let s = 0; s <= 7; s++) {
      const t = s / 7;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.15, 0.08), steelMat);
      post.position.set(rx, -drop * t + 0.55, -4.0 - run * t);
      decorGroup.add(post);
    }
  }

  // Deep tunnel rock walls enclosing the canal & ramp (x = 49.55 and x = 56.45)
  addBox(49.55, -4.8, -15.0, 0.45, 4.9, 11.2, '隧道西岩壁', rockMat);
  addBox(56.45, -4.8, -15.0, 0.45, 4.9, 11.2, '隧道东岩壁', rockMat);

  // Underground canal bed & glowing turquoise-emerald water below the catwalk!
  const canalWater = new THREE.Mesh(new THREE.PlaneGeometry(6.0, slopeLen + 3.0), canalWaterMat);
  canalWater.rotation.x = -Math.PI / 2 - slopeAngle;
  canalWater.position.set(53.0, -drop / 2 - 1.65, -15.0);
  decorGroup.add(canalWater);

  // Dark canal banks flanking the turquoise stream (visual rocky slopes below catwalk)
  for (const bx of [50.35, 55.65]) {
    const bank = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.2, slopeLen + 1.0), rockMat);
    bank.position.set(bx, -drop / 2 - 1.55, -15.0);
    bank.quaternion.copy(rampQuat);
    decorGroup.add(bank);
  }

  // Vaulted tunnel ceiling & arched stone/steel ribs (under eastFloor from z = -15.6 to -26.0)
  const archSpan = 6.2;
  const ribTopGeo = new THREE.BoxGeometry(archSpan, 0.34, 0.36);
  const ribSideGeo = new THREE.BoxGeometry(0.32, 3.8, 0.34);
  const lampStripGeo = new THREE.BoxGeometry(1.6, 0.14, 0.18);
  for (let i = 0; i < 6; i++) {
    const z = -16.2 - i * 1.9;
    const t = (-4.0 - z) / run;
    const ceilingY = Math.min(-1.18, -drop * t + 3.55);

    const archTop = new THREE.Mesh(ribTopGeo, steelMat);
    archTop.position.set(53.0, ceilingY, z);
    const leftRib = new THREE.Mesh(ribSideGeo, steelMat);
    leftRib.position.set(50.05, ceilingY - 1.9, z);
    const rightRib = leftRib.clone();
    rightRib.position.x = 55.95;
    decorGroup.add(archTop, leftRib, rightRib);

    if (i % 2 === 0) {
      const lamp = new THREE.Mesh(lampStripGeo, lampMat);
      lamp.position.set(53.0, ceilingY - 0.24, z);
      decorGroup.add(lamp);
    }
  }

  // Hanging warm-orange industrial neon signs inside tunnel (Reference Image 1 accent)
  const sign1 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 0.12), neonSignMat);
  sign1.position.set(54.2, -2.05, -17.0);
  const sign2 = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.34, 0.12), lampMat);
  sign2.position.set(51.8, -3.15, -21.2);
  decorGroup.add(sign1, sign2);

  // Underground tunnel ceiling slab beneath north apron (visual dark rock soffit)
  const tunnelCeiling = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.35, 11.4), ochreCeilingMat);
  tunnelCeiling.position.set(53.0, -1.05, -21.0);
  decorGroup.add(tunnelCeiling);

  // =========================================================================
  // 3. DEEP GIANT CRYSTAL GROTTO (x ∈ [45.5, 60.5], z ∈ [-45.5, -26.0], y = -7.2)
  // =========================================================================
  // Solid flat grotto rock floor (top flush at y = -7.2)
  addBox(53.0, -7.8, -35.75, 7.8, 0.6, 10.0, '地下巨晶矿洞底板', grottoFloorMat);

  // Solid perimeter rock walls (y = -7.2 to -0.8)
  addBox(45.2, -4.0, -35.75, 0.55, 3.6, 10.2, '巨晶矿洞西壁', rockMat);
  addBox(60.8, -4.0, -35.75, 0.55, 3.6, 10.2, '巨晶矿洞东壁', rockMat);
  addBox(53.0, -4.0, -45.6, 8.2, 3.6, 0.55, '巨晶矿洞北壁', rockMat);
  // South flanking walls leaving open tunnel entry x ∈ [50.2, 55.8] at z = -26.0
  addBox(47.7, -4.0, -26.0, 2.5, 3.6, 0.5, '巨晶矿洞南西壁', rockMat);
  addBox(58.3, -4.0, -26.0, 2.5, 3.6, 0.5, '巨晶矿洞南东壁', rockMat);

  // Warm ochre-brown rocky vaulted ceiling (safely below eastFloor y = -1.0)
  addBox(53.0, -0.98, -35.75, 8.2, 0.35, 10.2, '巨晶矿洞顶岩', ochreCeilingMat);

  // Sculpted overhead ochre rock bosses for organic cave ceiling texture
  const bossGeo = new THREE.DodecahedronGeometry(1.0, 0);
  const ceilingBosses: [number, number, number, number, number, number][] = [
    [47.8, -1.45, -29.0, 2.4, 0.9, 2.2],
    [58.2, -1.45, -29.5, 2.5, 0.9, 2.4],
    [53.0, -1.35, -34.5, 3.2, 0.75, 2.8],
    [48.2, -1.5, -40.5, 2.6, 1.0, 2.4],
    [57.8, -1.5, -41.0, 2.6, 1.0, 2.4],
    [53.0, -1.4, -44.2, 3.6, 0.9, 1.8],
  ];
  for (const [x, y, z, sx, sy, sz] of ceilingBosses) {
    const boss = new THREE.Mesh(bossGeo, ochreCeilingMat);
    boss.position.set(x, y, z);
    boss.scale.set(sx, sy, sz);
    boss.rotation.set(x * 0.17, z * 0.13, 0.2);
    decorGroup.add(boss);
  }

  // Subterranean glowing turquoise basin along far north wall & canal outlet
  const grottoPool = new THREE.Mesh(new THREE.PlaneGeometry(13.8, 3.0), canalWaterMat);
  grottoPool.rotation.x = -Math.PI / 2;
  grottoPool.position.set(53.0, -7.12, -43.9);
  decorGroup.add(grottoPool);

  // Subtle cavern work-lamps along entry portal & walls
  for (const [lx, ly, lz] of [
    [53.0, -2.0, -26.8],
    [46.5, -2.6, -34.5],
    [59.5, -2.6, -34.5],
    [53.0, -2.3, -43.6],
  ]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.16, 0.22), lampMat);
    lamp.position.set(lx, ly, lz);
    decorGroup.add(lamp);
  }

  // GIANT TRANSLUCENT HEXAGONAL CRYSTAL MONOLITHS (Reference Image 2 centerpiece!)
  // Perimeter & overhead tilted spires leaving central floor x ∈ [48.2, 57.8], z ∈ [-42.2, -27.2] clear.
  const spires: [number, number, number, number, number, number, number, number, boolean][] = [
    // [x, y, z, radius, shaftH, tipH, rotX, rotZ, coreGlow]
    // West giant crystal forest
    [46.4, -7.2, -27.6, 0.72, 4.4, 1.2, 0.24, -0.34, true],
    [46.8, -7.2, -29.8, 0.56, 3.6, 1.0, -0.15, -0.42, false],
    [46.3, -7.2, -33.4, 0.82, 5.2, 1.4, 0.18, -0.38, true],
    [47.2, -7.2, -35.2, 0.45, 2.7, 0.8, -0.22, -0.28, false],
    [46.2, -7.2, -39.2, 0.76, 4.8, 1.3, 0.26, -0.35, true],
    [47.1, -7.2, -42.4, 0.62, 4.1, 1.1, 0.35, -0.32, false],
    // East giant crystal forest
    [59.6, -7.2, -27.8, 0.74, 4.6, 1.2, 0.22, 0.36, true],
    [59.0, -7.2, -30.2, 0.52, 3.3, 0.9, -0.18, 0.44, false],
    [59.7, -7.2, -33.8, 0.85, 5.4, 1.5, 0.16, 0.4, true],
    [58.8, -7.2, -35.6, 0.44, 2.8, 0.85, -0.25, 0.3, false],
    [59.6, -7.2, -39.5, 0.78, 4.9, 1.3, 0.28, 0.36, true],
    [58.8, -7.2, -42.6, 0.64, 4.2, 1.1, 0.34, 0.34, false],
    // Far North crystal cathedral wall (behind the emerald pool)
    [49.2, -7.2, -44.6, 0.78, 5.1, 1.4, 0.32, -0.18, true],
    [51.4, -7.2, -44.8, 0.65, 4.3, 1.2, 0.28, -0.06, false],
    [53.2, -7.2, -44.9, 0.88, 5.6, 1.5, 0.3, 0.04, true],
    [55.2, -7.2, -44.7, 0.68, 4.4, 1.2, 0.26, 0.14, false],
    [57.2, -7.2, -44.5, 0.74, 4.9, 1.3, 0.34, 0.22, true],
    // Dramatic diagonal upper-wall crystal beams arching across the ceiling
    [46.0, -3.5, -31.4, 0.52, 4.2, 1.0, 0.1, -1.05, false],
    [60.0, -3.4, -31.8, 0.54, 4.3, 1.0, -0.1, 1.08, false],
    [46.0, -3.2, -37.8, 0.58, 4.6, 1.1, 0.15, -1.02, true],
    [60.0, -3.2, -38.0, 0.56, 4.5, 1.1, -0.12, 1.04, true],
    // Low crystalline shards along walkway edges for grounded depth
    [48.0, -7.2, -28.4, 0.28, 1.1, 0.4, 0.2, -0.35, false],
    [58.0, -7.2, -28.6, 0.3, 1.2, 0.42, 0.15, 0.32, false],
    [47.8, -7.2, -34.2, 0.32, 1.3, 0.45, -0.18, -0.4, true],
    [58.1, -7.2, -34.4, 0.3, 1.25, 0.44, -0.2, 0.38, true],
    [48.2, -7.2, -40.2, 0.34, 1.4, 0.48, 0.24, -0.28, false],
    [57.8, -7.2, -40.4, 0.32, 1.35, 0.46, 0.22, 0.3, false],
  ];
  for (const [x, y, z, r, sh, th, rx, rz, glow] of spires) {
    const spire = buildCrystalSpire(r, sh, th, glow ? crystalCoreMat : crystalMat);
    spire.position.set(x, y, z);
    spire.rotation.set(rx, (x + z) * 0.4, rz);
    decorGroup.add(spire);
  }

  // Heavy mine boulder inside grotto entry for Stasis Golf / Kinetic Heavy Impact mining
  const bPos = WORLD_CONFIG.yard.boulderSpawn;
  const boulder = physics.addDynamicSphere(
    new THREE.Vector3(bPos.x, bPos.y, bPos.z),
    0.92,
    buildRangeStone(0.92),
    '矿硐重岩球',
    ['MovableBody'],
    5.5,
    3
  );

  // Volatile Originium Crystal inside grotto for Thermal Detonation mining
  const cPos = WORLD_CONFIG.yard.crystalSpawn;
  const crystal = spawnVolatileCrystal(physics, new THREE.Vector3(cPos.x, cPos.y, cPos.z));

  physics.scene.add(decorGroup);
  return { decorGroup, boulder, crystal };
}

/**
 * Builds visually distinct iron (ochre-red strata) or copper (oxidized verdigris + copper facets)
 * brittle ore nodes with a toggleable cold-fracture crack overlay.
 */
export function buildOreNodeMesh(vein: VeinState): OreVisualHandle {
  const group = new THREE.Group();
  group.name = `ore_${vein.veinId}`;

  const isCopper = vein.itemId === 'cuOre';
  const baseRockMat = makeMat(isCopper ? 0x3b4d4b : 0x453b3a, 0.88, 0.12, 0x121010, 0.2);
  const seamMat = isCopper
    ? makeMat(0x2f9e8f, 0.48, 0.42, 0x165e55, 0.42)
    : makeMat(0xb4533c, 0.56, 0.35, 0x6b2416, 0.36);
  const glintMat = isCopper
    ? makeMat(0xd97745, 0.3, 0.78, 0x8f3c18, 0.32)
    : makeMat(0x8894a6, 0.38, 0.72, 0x263448, 0.22);

  const core = new THREE.Mesh(new THREE.DodecahedronGeometry(0.92, 0), baseRockMat);
  core.scale.set(1.05, 1.0, 0.96);
  core.castShadow = true;
  core.receiveShadow = true;
  group.add(core);

  const chunkGeo = isCopper
    ? new THREE.OctahedronGeometry(0.38, 0)
    : new THREE.BoxGeometry(0.55, 0.38, 0.46);
  const offsets: [number, number, number, number, number][] = [
    [0.45, 0.32, 0.38, 0.4, 0.7],
    [-0.46, 0.18, 0.42, -0.5, 0.3],
    [0.12, 0.62, -0.18, 0.2, -0.4],
    [-0.28, -0.25, -0.44, 0.8, 0.2],
    [0.52, -0.18, -0.25, -0.3, 0.9],
  ];
  offsets.forEach(([x, y, z, rx, ry], idx) => {
    const chunk = new THREE.Mesh(chunkGeo, idx % 2 === 0 ? seamMat : glintMat);
    chunk.position.set(x, y, z);
    chunk.rotation.set(rx, ry, rx * 0.5);
    chunk.castShadow = true;
    group.add(chunk);
  });

  // Cold-brittle blue-white crack wireframe (visible when chilled <= -30°C)
  const frostCracks = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.DodecahedronGeometry(1.02, 0)),
    new THREE.LineBasicMaterial({ color: 0xa5f3fc, transparent: true, opacity: 0.95 })
  );
  frostCracks.visible = false;
  group.add(frostCracks);

  return { group, frostCracks };
}

/**
 * Builds a grounded pickable ore pile mesh (not counted by loose physics rigidbodies).
 */
export function buildDropPileMesh(itemId: ItemId, qty: number): THREE.Group {
  const group = new THREE.Group();
  const isCopper = itemId === 'cuOre';
  const isSeed = itemId === 'flowerSeedBag';
  const primaryHex = isSeed ? 0x4ade80 : isCopper ? 0x2f9e8f : 0xb4533c;
  const accentHex = isSeed ? 0xfef08a : isCopper ? 0xd97745 : 0x94a3b8;

  const primaryMat = makeMat(primaryHex, 0.45, 0.45, primaryHex, 0.45);
  const accentMat = makeMat(accentHex, 0.35, 0.65, accentHex, 0.35);

  const count = Math.min(5, Math.max(2, qty));
  const geo = isSeed ? new THREE.BoxGeometry(0.32, 0.22, 0.26) : new THREE.OctahedronGeometry(0.24, 0);
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const r = i === 0 ? 0 : 0.28;
    const piece = new THREE.Mesh(geo, i % 2 === 0 ? primaryMat : accentMat);
    piece.position.set(Math.cos(angle) * r, i === 0 ? 0.24 : 0.16, Math.sin(angle) * r);
    piece.rotation.set(i * 0.7, angle, i * 0.4);
    piece.castShadow = true;
    group.add(piece);
  }

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.62, 24),
    new THREE.MeshBasicMaterial({
      color: isSeed ? 0x86efac : 0xfacc15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.82,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  ring.name = 'drop_ring';
  group.add(ring);

  return group;
}
