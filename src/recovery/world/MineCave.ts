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

/**
 * Builds the roofed lateral Short Mine Cave (带顶侧向短矿硐) over the flat apron
 * at x ∈ [49.0, 56.5], z ∈ [-17.0, -4.2], preserving the original terrain surface.
 * Includes two open exits (South Portal at z = -4.2, West Side Exit at x = 49.0, z = -14.0),
 * steel/timber ribs, and nearby kinetic boulder + volatile crystal for multi-path mining.
 */
export function buildShortMineCave(physics: PhysicsWorld): CaveBuildResult {
  const decorGroup = new THREE.Group();
  decorGroup.name = 'recovery_mine_cave';

  const rockMat = makeMat(0x4b5358, 0.92, 0.06);
  const darkRockMat = makeMat(0x363d42, 0.95, 0.08);
  const ribMat = makeMat(0x272c30, 0.65, 0.55);
  const hazardMat = makeMat(0xeab308, 0.45, 0.2);
  const lampMat = makeMat(0xffd27d, 0.2, 0.1, 0xffb84d, 1.35);

  const addWall = (
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
    label: string,
    mat = rockMat
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2), mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    physics.addStaticBox(
      new THREE.Vector3(cx, cy, cz),
      new THREE.Vector3(hx, hy, hz),
      mesh,
      label
    );
  };

  // Floor apron gravel pad (thin visual slab, y=0.01, non-colliding over y=0 ground)
  const floorMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(8.2, 13.8),
    makeMat(0x3f4448, 0.96, 0.04)
  );
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(52.8, 0.015, -10.6);
  floorMesh.receiveShadow = true;
  decorGroup.add(floorMesh);

  // Structural walls leaving clear interior gallery x ∈ [49.8, 55.8], z ∈ [-16.2, -4.5], height 3.8 m:
  // 1. East full wall: x = 56.25, z ∈ [-17.0, -4.2]
  addWall(56.25, 2.0, -10.6, 0.55, 2.0, 6.4, '矿硐东壁');
  // 2. North back wall: z = -16.85, x ∈ [49.0, 56.8]
  addWall(52.9, 2.0, -16.85, 3.9, 2.0, 0.55, '矿硐北壁');
  // 3. West wall split into two segments to leave a wide West Escape Exit at z ∈ [-15.8, -12.4] (3.4 m wide)
  addWall(49.25, 2.0, -8.3, 0.55, 2.0, 4.1, '矿硐西壁南段');
  // 4. South portal flanks leaving a wide 4.2 m South Main Portal at x ∈ [50.7, 54.9]
  addWall(50.15, 2.0, -4.35, 0.55, 2.0, 0.45, '矿硐南口西柱', darkRockMat);
  addWall(55.45, 2.0, -4.35, 0.55, 2.0, 0.45, '矿硐南口东柱', darkRockMat);

  // 5. Roof slab with comfortable 3.85 m interior clearance (no third-person camera clipping)
  addWall(52.8, 4.35, -10.6, 4.1, 0.5, 6.8, '矿硐顶岩', darkRockMat);

  // Non-blocky sculptural basalt rock outcrops crowning the cave roof & portals (visual shell)
  const capGeo = new THREE.DodecahedronGeometry(1.0, 0);
  const caps: [number, number, number, number, number, number][] = [
    [50.2, 4.6, -5.2, 2.1, 1.3, 1.8],
    [55.3, 4.7, -5.4, 2.0, 1.4, 1.9],
    [52.8, 5.1, -8.5, 3.4, 1.5, 2.6],
    [52.6, 5.0, -13.4, 3.5, 1.6, 2.8],
    [56.5, 2.1, -6.4, 1.1, 2.3, 1.9],
    [56.6, 2.4, -13.2, 1.2, 2.5, 2.2],
    [48.9, 2.2, -6.5, 1.1, 2.2, 1.8],
    [49.1, 3.8, -14.1, 1.0, 0.9, 2.1], // lintel over west exit
  ];
  for (const [x, y, z, sx, sy, sz] of caps) {
    const rock = new THREE.Mesh(capGeo, darkRockMat);
    rock.position.set(x, y, z);
    rock.scale.set(sx, sy, sz);
    rock.rotation.set(x * 0.3, z * 0.2, (x + z) * 0.15);
    rock.castShadow = true;
    rock.receiveShadow = true;
    decorGroup.add(rock);
  }

  // Industrial steel support arches + emissive work-lamp strips (zero extra dynamic lights)
  const postGeo = new THREE.BoxGeometry(0.24, 3.8, 0.24);
  const beamGeo = new THREE.BoxGeometry(5.6, 0.26, 0.28);
  const lampGeo = new THREE.BoxGeometry(1.3, 0.1, 0.14);
  for (const zPos of [-4.6, -8.6, -12.6, -15.6]) {
    const leftPost = new THREE.Mesh(postGeo, ribMat);
    leftPost.position.set(50.0, 1.9, zPos);
    const rightPost = new THREE.Mesh(postGeo, ribMat);
    rightPost.position.set(55.55, 1.9, zPos);
    const beam = new THREE.Mesh(beamGeo, ribMat);
    beam.position.set(52.78, 3.74, zPos);
    const lamp = new THREE.Mesh(lampGeo, lampMat);
    lamp.position.set(52.78, 3.57, zPos);
    decorGroup.add(leftPost, rightPost, beam, lamp);
  }

  // Portal hazard lintel stripe facing the Service Yard
  const portalStripe = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.22, 0.14), hazardMat);
  portalStripe.position.set(52.8, 3.68, -3.95);
  decorGroup.add(portalStripe);

  // Heavy mine boulder outside the portal for Stasis Golf / Kinetic Heavy Impact mining
  const bPos = WORLD_CONFIG.yard.boulderSpawn;
  const boulder = physics.addDynamicSphere(
    new THREE.Vector3(bPos.x, bPos.y, bPos.z),
    0.95,
    buildRangeStone(0.95),
    '矿硐重岩球',
    ['MovableBody'],
    5.5,
    3
  );

  // Volatile Originium Crystal inside cave approach for Thermal Detonation mining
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
  const baseRockMat = makeMat(isCopper ? 0x3b4d4b : 0x453b3a, 0.88, 0.12);
  const seamMat = isCopper
    ? makeMat(0x2f9e8f, 0.48, 0.42, 0x165e55, 0.22)
    : makeMat(0xb4533c, 0.56, 0.35, 0x5c2015, 0.18);
  const glintMat = isCopper
    ? makeMat(0xd97745, 0.3, 0.78, 0x7c3416, 0.15)
    : makeMat(0x7c8594, 0.38, 0.72, 0x1e293b, 0.08);

  // Main angular rock body
  const core = new THREE.Mesh(new THREE.DodecahedronGeometry(0.92, 0), baseRockMat);
  core.scale.set(1.05, 1.0, 0.96);
  core.castShadow = true;
  core.receiveShadow = true;
  group.add(core);

  // Protruding ore strata / mineral veins for silhouette + night legibility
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
    new THREE.LineBasicMaterial({ color: 0xa5f3fc, transparent: true, opacity: 0.92 })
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

  const primaryMat = makeMat(primaryHex, 0.45, 0.45, primaryHex, 0.32);
  const accentMat = makeMat(accentHex, 0.35, 0.65, accentHex, 0.22);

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

  // Subtle floor beacon ring for crisp visual readability day & night
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.62, 24),
    new THREE.MeshBasicMaterial({
      color: isSeed ? 0x86efac : 0xfacc15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  ring.name = 'drop_ring';
  group.add(ring);

  return group;
}
