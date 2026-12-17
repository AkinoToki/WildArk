import * as THREE from 'three';
import { meadowHeight, roadX } from '../physics/MeadowReactions';
import { PaintedParts } from './CargoCase';
import type { ProceduralMaterialSet } from './ProceduralMaterials';
import { TransitFabric } from './TransitFabric';
import { SurfacePaint } from './Weathering';

// A collapsed length of the Line 07 parapet. Keep the silhouette broken
// below the operator's waist so it doesn't read as an intact barrier.
function railSection() {
  const rail = new TransitFabric();
  const iron = 0x34434a, chalk = 0xd7d7c6, enamel = SurfacePaint.Enamel;
  rail.box(-.89,.28,-.09,.14,.76,.13,iron,SurfacePaint.Steel);
  rail.box(-.89,.07,-.09,.26,.18,.26,0x8c9489);
  rail.beam([.79,-.1,-.08],[.62,.37,-.08],.12,.1,iron);
  rail.beam([-1.22,.55,0],[.44,.41,0],.078,.21,0x677779);
  rail.beam([.42,.41,0],[1.29,.055,.13],.078,.21,0x526064);
  rail.beam([-1.22,.65,0],[.44,.51,0],.108,.04,chalk,enamel);
  rail.beam([.42,.51,0],[1.31,.15,.13],.108,.04,0xabad9c,enamel);
  // One chipped amber double slash on the high end, visible from both sides.
  for (const z of [-.043,.043]) for (const x of [-1.14,-.99]) {
    rail.face([x,.47,z],[x+.088,.46,z],[x+.18,.61,z],[x+.09,.62,z],0xffb82f,enamel);
  }
  return rail.mesh(new THREE.Vector3());
}

// Metres along the ground: x, z, yaw, remaining length fraction and height.
// Leave the lake gangway and the tower stencil open. The last section follows
// the outside of Astra's arena, well beyond the rolling ammunition.
const rails = [
  [roadX(14.1)-3.3,14.1,-1.48,1,.91],
  [roadX(5.8)+3.65,5.8,1.14,.82,.75],
  [-30.4,15.53,3.06,1,.96],
  [35.05,-28.95,.21,.84,.77],
  [-2.68,32.12,1.08,.96,1],
];

const curbs = [
  [roadX(15.58)-2.88,15.58,-1.47,.64,.87], [roadX(12.21)-2.98,12.21,-1.61,.92,.54],
  [roadX(13.2)+2.84,13.2,1.48,1,.76], [roadX(12.12)+2.95,12.12,1.24,.68,.55],
  [roadX(7.1)-3.13,7.1,1.21,.73,.71], [roadX(6.05)-3.15,6.05,1.14,.97,.91],
  [-32.35,15.25,.12,.86,.93], [-33.34,15.51,.29,.55,.75],
  [36.64,-29.17,.23,.64,.63], [37.49,-29.19,-.09,.77,.9],
  [-3.22,33.75,.93,.91,.8],
];

/** Static dressing lives once in the scene, outside resets and physics. */
export function addRouteVerge(scene: THREE.Scene, mats: Pick<ProceduralMaterialSet,'concretePanel'>) {
  const group = new THREE.Group();
  group.name = 'Line 07 · shoulder remnants';
  const pose = new THREE.Object3D();
  function batch(mesh: THREE.InstancedMesh, sites: number[][]) {
    sites.forEach(([x,z,yaw,length,height],i) => {
      pose.position.set(x,meadowHeight(x,z),z);
      pose.rotation.set(.1*Math.sin(i*4),yaw,.049*Math.cos(i*2),'YXZ');
      pose.scale.set(length,height,1);
      pose.updateMatrix();
      mesh.setMatrixAt(i,pose.matrix);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  const rail = railSection();
  batch(new THREE.InstancedMesh(rail.geometry,rail.material,rails.length),rails);
  const stone = new PaintedParts();
  stone.bevel([1.12,.3,.32],[0,.035,0],0xffffff,.049);
  const blocks = new THREE.InstancedMesh(stone.merge(),mats.concretePanel,curbs.length);
  curbs.forEach((_,i) => blocks.setColorAt(i,new THREE.Color(i%2 ? 0x838f82 : 0xb7bbaa)));
  batch(blocks,curbs);
  scene.add(group);
  return group;
}
