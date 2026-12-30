import { PaintedBatch } from './PaintedBatch';
import * as THREE from 'three';
import type { PhysicsWorld, SandboxBody } from '../../physics/PhysicsWorld';
import { addMineBridge } from './MineBridge';
import { canalMaterial, oreMaterial, rockMaterial } from './MineMaterials';
import { buildQuartz } from './MineQuartz';
import { addCanal, addCavern, deckY, ramp } from './MineTerrain';
import { addPortalFinish, disposeYardParts } from './YardFinish';
import { finishSurface } from '../../visuals/SurfaceFinish';
import { buildRangeStone } from '../../visuals/RangeStone';
import { spawnVolatileCrystal } from '../../sandbox/RangeBodies';
import { WORLD_CONFIG, type ItemId, type VeinState } from '../sim/types';

export interface OreVisualHandle {
  group: THREE.Group;
  frostCracks: THREE.Object3D;
}

export interface CaveBuildResult {
  decorGroup: THREE.Group;
  shaft: THREE.Group;
  waterTime: THREE.IUniform<number>;
  boulder: SandboxBody;
  crystal: SandboxBody;
  dispose(): void;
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

function addGantry(group: THREE.Group, steel: THREE.Material, quarry: boolean) {
  addPortalFinish(group, quarry);
  const stripe = makeMat(0xbd882c, .62, .3, 0x5c3810, .2);
  const amber = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.05, .31) });
  for (const x of [50, 56]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(.27, 3.51, .33), steel);
    post.position.set(x, 1.75, -4.08);
    group.add(post);
  }
  const header = new THREE.Mesh(new THREE.BoxGeometry(6.4, .29, .36), steel);
  header.position.set(53, 3.48, -4.08);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(6.08, .1, .38), stripe);
  trim.position.set(53, 3.31, -4.08);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.78, .16, .24), amber);
  lamp.position.set(53, 3.19, -4.08);
  group.add(header, trim, lamp);
}

/** The ramp and floor stay smooth for the foot probe. Irregular rock, treads,
 * braces and other small details share their enclosing collision shapes. */
export function buildShortMineCave(physics: PhysicsWorld, entrance: 'linked'|'service'|'quarry' = 'linked'): CaveBuildResult {
  const decorGroup = new THREE.Group();
  decorGroup.name = 'recovery_underground_mine';
  const steel = makeMat(0x343b3e, .59, .57, 0x10191c, .27);
  finishSurface(steel, 'steel');
  const deck = makeMat(0x272e2e, .82, .33, 0x151918, .32);
  const grotto = rockMaterial(true), water = canalMaterial();
  const solids: SandboxBody[] = [];

  function solid(x: number, y: number, z: number, hx: number, hy: number, hz: number,
                 label: string, material?: THREE.Material, rotation?: THREE.Quaternion) {
    const half = new THREE.Vector3(hx, hy, hz);
    const mesh = material
      ? new THREE.Mesh(new THREE.BoxGeometry(2 * hx, 2 * hy, 2 * hz), material)
      : new THREE.Group();
    solids.push(physics.addStaticBox(new THREE.Vector3(x, y, z), half, mesh, label, [], rotation));
  }

  addGantry(decorGroup, steel, entrance === 'quarry');
  solid(49.75, .48, -10, .28, .48, 6.2, '矿井西护栏墙', steel);
  solid(56.25, .48, -10, .28, .48, 6.2, '矿井东护栏墙', steel);
  solid(53, .48, -16.15, 3.5, .48, .28, '矿井北护栏墙', steel);

  // Offset the centre down the local normal so the walking face meets both
  // landings exactly. Rails run the full slope alongside the river.
  const thickness = .13, { mid, angle, rotation, length } = ramp;
  solid(ramp.center, deckY(mid) - thickness * Math.cos(angle), mid + thickness * Math.sin(angle),
    ramp.halfWidth, thickness, length / 2, '地下矿道斜坡步道', deck, rotation);
  for (const x of ramp.rails) {
    solid(x, deckY(mid) + .55, mid, .052, .5, length / 2, '暗河步道护栏', undefined, rotation);
  }
  solid(53, -.02, -13.35, 3.16, .15, .54, '井口检修桥');
  solid(49.55, -4.8, -15, .45, 4.9, 11.2, '隧道西岩壁');
  solid(56.45, -4.8, -15, .45, 4.9, 11.2, '隧道东岩壁');
  // Keep the entrance gantry visible when the rock above the mine
  // occludes the underground detail. Dynamic props stay independent.
  const shaft = new THREE.Group();
  shaft.name = '矿道与晶洞内景';
  decorGroup.add(shaft);
  addCanal(shaft, rockMaterial(false), water);
  addMineBridge(shaft);

  solid(53, -7.8, -35.75, 7.8, .6, 10, '地下巨晶矿洞底板');
  solid(45.2, -4, -35.75, .55, 3.6, 10.2, '巨晶矿洞西壁');
  solid(60.8,-4,-41.475,.55,3.6,4.475,'巨晶矿洞东壁');
  solid(60.8,-4,-29.275,.55,3.6,3.725,'巨晶矿洞东壁');
  if (entrance==='service') solid(60.8,-5.1,-35,.55,2.1,2,'07 矿硐封岩',grotto);
  solid(60.8,-1.7,-35,.55,1.3,2,'东廊门楣');
  solid(53, -4, -45.6, 8.2, 3.6, .55, '巨晶矿洞北壁');
  solid(47.7, -4, -26, 2.5, 3.6, .5, '巨晶矿洞南西壁', grotto);
  solid(58.3, -4, -26, 2.5, 3.6, .5, '巨晶矿洞南东壁', grotto);
  solid(53, -.98, -35.75, 8.2, .35, 10.2, '巨晶矿洞顶岩');
  addCavern(shaft, grotto, water);
  shaft.add(buildQuartz());

  const { boulderSpawn, crystalSpawn } = WORLD_CONFIG.yard;
  const boulder = physics.addDynamicSphere(
    new THREE.Vector3().copy(boulderSpawn), .92, buildRangeStone(.92), '矿硐重岩球', ['MovableBody'], 5.5, 3
  );
  const crystal = spawnVolatileCrystal(physics, new THREE.Vector3().copy(crystalSpawn));
  physics.scene.add(decorGroup);
  return {
    decorGroup, shaft, boulder, crystal, waterTime: water.uniforms.seconds,
    dispose() {
      // A full arena reset has already released all Rapier handles. A live
      // teardown must also retire this cave's obstacles and kinetic props.
      for (const body of [...solids, boulder, crystal]) {
        if (physics.owns(body)) physics.retireBody(body);
      }
      decorGroup.removeFromParent();
      disposeYardParts(decorGroup, ...solids.map(body => body.mesh));
    },
  };
}

/** Exposed veins use taller copper points or flatter iron plates on a
 * fractured, flat-bottomed host. Only the host owns the brittle collider. */
export function buildOreNodeMesh(vein: VeinState): OreVisualHandle {
  const group = new THREE.Group();
  group.name = `ore_${vein.veinId}`;
  const copper = vein.itemId === 'cuOre';
  const geometry = new THREE.IcosahedronGeometry(.925, 1);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const scale = .9 + .17 * Math.sin(x * 6.3 + y * 3.7) * Math.cos(z * 4.2);
    position.setXYZ(i, x * scale, y < -.62 ? -.94 : y * scale, z * scale);
  }
  geometry.computeVertexNormals();
  const core = new THREE.Mesh(geometry, oreMaterial(copper));
  core.castShadow = true;

  const shards = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(.045, .23, .61, copper ? 6 : 5), oreMaterial(copper, true), 14
  );
  const piece = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < shards.count; i++) {
    const angle = i * 2.4, y = .26 + .54 * Math.sin(i * 3.7);
    piece.position.set(Math.sin(angle), y, Math.cos(angle)).normalize();
    piece.quaternion.setFromUnitVectors(up, piece.position);
    piece.rotateX(.4 * Math.cos(i * 11));
    piece.position.multiplyScalar(.82);
    piece.scale.set(1.1, .88 + .25 * Math.sin(i * 8.3), copper ? .84 : .48);
    piece.updateMatrix();
    shards.setMatrixAt(i, piece.matrix);
  }
  const frostCracks = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry, 20),
    new THREE.LineBasicMaterial({ color: 0xa5f3fc, transparent: true, opacity: .95 })
  );
  frostCracks.scale.setScalar(1.018);
  frostCracks.visible = false;
  group.add(core, shards, frostCracks);
  group.addEventListener('removed', () => disposeYardParts(group));
  return { group, frostCracks };
}

/**
 * Builds a grounded pickable ore pile mesh (not counted by loose physics rigidbodies).
 */
export function buildDropPileMesh(itemId: ItemId, qty: number): THREE.Group {
  const group = new THREE.Group();
  const isCopper = itemId === 'cuOre';
  const isSeed = itemId === 'flowerSeedBag';
  const pieces=new PaintedBatch();
  const count=Math.min(5, Math.max(2,qty));
  for(let i=0;i<count;i++){
    const angle=i/count*Math.PI*2;
    const r=i===0?0:.273,x=Math.cos(angle)*r,z=Math.sin(angle)*r;
    if(isSeed) {
      pieces.add('box',i%2?0xfef08a:0x4ade80,x,i===0?.24:.16,z,.32,.22,.26,angle,i*.7,i*.4);
    }else if(isCopper){
      const height=i===0?.59:.31+.127*(i%2),tilt=i===0?.09:.42;
      pieces.add('hex',i%2?0x217573:0x28b9a1,x,height*.47,z,.231,height,.21,-angle,0,-tilt);
      const d=Math.sin(tilt)*height*.5;
      pieces.add('spire',0xda8e49,x+Math.cos(angle)*d,height*.97,z+Math.sin(angle)*d,
        .218,.14,.201,-angle,0,-tilt);
    }else{
      for(let layer=0;layer<(i===0?4:2);layer++){
        pieces.add('hex',layer%2?0xc05433:0x7b362d,x+.021*layer,.073+.088*layer,z,
          .434-.027*layer,.106,.297,angle+.44*layer,.124,-.135);
      }
    }
  }
  const pile=new THREE.Mesh(pieces.bake(),new THREE.MeshStandardMaterial({
    vertexColors:true,metalness:.35,roughness:.54,
    emissive:isSeed?0x125013:isCopper?0x0e3c37:0x410e07,
  }));
  pile.name=isSeed?'seed':isCopper?'bronze-cluster':'hematite';
  pile.castShadow=true;
  group.add(pile);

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
  group.addEventListener('removed', () => disposeYardParts(group));

  return group;
}
