import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { reflectInLake } from '../visuals/LakeReflection';
import { TransitFabric } from '../visuals/TransitFabric';
import { SurfacePaint } from '../visuals/Weathering';
import { spurs, type Spur } from './SpurPlan';

const templates: THREE.Mesh[] = [];

function buildShell({runs,length,depth}: Spur, anchor: THREE.Vector3, index: number) {
  const f = new TransitFabric();
  let start = -length/2;
  for (const [i, [width, top]] of runs.entries()) {
    const mid = start + width/2;
    const high = i===1 || i===2;
    const face = depth*.5;
    const footing = Math.min(.76, top*.36);
    const stripe = index === 0 ? 0x52c6d9 : 0xdba544;
    f.box(mid,top/2,0,width,top,depth, high ? 0x839598 : 0x536269);
    // A dark plinth, weathered cap and painted survey stripe on the
    // water side and track side. Small steel remnants cluster at the cuts.
    for (const side of [-1,1]) {
      const z = side * face;
      f.box(mid,footing/2,z,width,footing,.02,0x384650);
      f.box(mid,top-.105,z,width,.21,.046,0xb6bbac);
      f.box(start+.032,top/2,z,.044,top,.036,0x4a6062);
      if (high) {
        f.box(mid,top-.48,z,width,.16,.024,0x38464c);
        f.box(mid,top-.42,z,width,.051,.027,stripe);
      }
      if (i === 1) {
        f.ivy(mid,top,z,1.32+index*.24,side);
        f.box(start+.34,top-.91,z,.19,1.31,.058,0x425053);
        f.box(start+.34,top-1.44,z,.21,.18,.064,stripe);
      }
    }
    f.box(mid,top,0,width-.08,.012,depth-.055,0x899854,SurfacePaint.Growth);
    if (i === 2) {
      for (let n=0;n<3;n++) {
        const x = mid-.31+n*.18;
        f.beam([x,top-.05,-.18],[x+.11,top+[.45,.66,.26][n],-.13],.041,.054,0x694c3c);
      }
    }
    f.tuft(mid,top,0,Math.min(.86,width*.45));
    start += width;
  }
  return f.mesh(anchor);
}

// One rendered batch and one fixed multi-collider body per wall. Use the
// panel cuts themselves for mantle and casting, including the stepped tops.
export function buildSpurWalls(physics: PhysicsWorld): void {
  spurs.forEach((wall,i) => {
    const { x,z,yaw,depth,runs,length } = wall;
    const [width,top] = runs[0];
    const anchor = new THREE.Vector3((width-length)*.5,top*.5,0);
    const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),yaw);
    const center = anchor.clone().applyQuaternion(rotation).add(new THREE.Vector3(x,0,z));
    templates[i] ??= buildShell(wall,anchor,i);
    const mesh = templates[i].clone();
    mesh.customDepthMaterial = templates[i].customDepthMaterial;
    mesh.name = '旧线引道 · 护坡残墙';
    if (i < 2) reflectInLake(mesh);
    const body = physics.addStaticBox(center,new THREE.Vector3(width,top,depth).multiplyScalar(.5),
      mesh,mesh.name,['ClimbableWall'],rotation);
    let offset = width*.5;
    for (const [w,h] of runs.slice(1)) {
      const desc = RAPIER.ColliderDesc.cuboid(w/2,h/2,depth/2)
        .setTranslation(offset+w/2,(h-top)/2,0)
        .setFriction(body.collider.friction()).setRestitution(body.collider.restitution());
      const col = physics.world.createCollider(desc,body.body);
      physics.bodyByHandle.set(col.handle,body);
      offset += w;
    }
  });
}
