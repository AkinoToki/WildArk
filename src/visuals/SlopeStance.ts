import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';

const up = new THREE.Vector3(0, 1, 0);
const { atan2, hypot, sin, cos, min, max } = Math;

function foot(skeleton: THREE.Skeleton, side: 'Left' | 'Right') {
  const joint = (name:string) => skeleton.getBoneByName('mixamorig'+side+name)!;
  return {
    thigh: joint('UpLeg'), shin: joint('Leg'), ankle: joint('Foot'),
    point: new THREE.Vector3(), normal: up.clone(), tilt: up.clone(), y: 0,
  };
}
type Foot = ReturnType<typeof foot>;

/** Add a small terrain correction to the authored stride. The lower boot
 * supports the pelvis, the higher leg bends, and both soles follow the local
 * surface. Only the skinned pose changes, never the controller or its capsule. */
export class SlopeStance {
  private readonly feet;
  private readonly probe = new RAPIER.Ray(new THREE.Vector3(), {x:0,y:-1,z:0});
  private readonly solid = (c:RAPIER.Collider) =>
    !this.physics.bodyByHandle.get(c.handle)?.state.traits.has('Regrowable');
  private readonly right = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly hip = new THREE.Vector3();
  private readonly knee = new THREE.Vector3();
  private readonly parent = new THREE.Quaternion();
  private readonly basis = new THREE.Matrix4();
  private readonly rotation = new THREE.Quaternion();
  private readonly correction = new THREE.Quaternion();

  constructor(skeleton: THREE.Skeleton, private readonly physics: PhysicsWorld) {
    this.feet = [foot(skeleton,'Left'),foot(skeleton,'Right')];
  }

  get rightOnSlope() { return this.feet[1].normal.y < .999998; }

  reset() {
    for (const leg of this.feet) {
      leg.normal.copy(up);
      leg.tilt.copy(up);
    }
  }

  private sample(leg: Foot, height:number, dt:number) {
    const p = leg.point.setFromMatrixPosition(leg.ankle.matrixWorld);
    const origin = this.probe.origin;
    origin.x = p.x;
    origin.y = height + .28;
    origin.z = p.z;
    const hit = this.physics.world.castRayAndGetNormal(this.probe, .51, false,
      undefined, undefined, undefined, undefined, this.solid);
    // Never reach for the lower floor across an edge or cling to a wall.
    if (hit && hit.normal.y >= .68) {
      leg.y = origin.y - hit.timeOfImpact;
      leg.normal.copy(hit.normal).normalize();
    } else {
      leg.y = height;
      leg.normal.copy(up);
    }
    leg.tilt.lerp(leg.normal,1-Math.exp(-32*dt)).normalize();
    if (leg.tilt.y > .999998) leg.tilt.copy(up);
  }

  private rotate(bone:THREE.Bone) {
    // The delta describes an absolute world-space change to this joint.
    // Keep the old world matrices until the entire chain has been solved.
    this.rotation.setFromRotationMatrix(this.basis.extractRotation(bone.matrixWorld));
    this.rotation.premultiply(this.correction);
    bone.quaternion.copy(this.parent).invert().multiply(this.rotation);
    this.parent.copy(this.rotation);
  }

  private bend(leg:Foot, lift:number) {
    const {thigh,shin,ankle,point} = leg;
    const a = this.hip.setFromMatrixPosition(thigh.matrixWorld);
    const b = this.knee.setFromMatrixPosition(shin.matrixWorld);
    const y1 = a.y-b.y, z1 = a.dot(this.forward)-b.dot(this.forward);
    const y2 = b.y-point.y, z2 = b.dot(this.forward)-point.dot(this.forward);
    const upper = hypot(y1,z1), lower = hypot(y2,z2);
    const dy = y1+y2-lift, dz = z1+z2;
    const knee = Math.acos(THREE.MathUtils.clamp(
      (dy*dy+dz*dz-upper*upper-lower*lower)/(2*upper*lower),-1,1));
    // Positive rotation about local +X moves the knee backwards.
    // Bound the correction as well as the total flexion for the thigh band.
    const top = atan2(dz,dy) - atan2(lower*sin(knee),upper+lower*cos(knee));
    const pitch = max(-.44, max(top,-1.21)-atan2(z1,y1));
    const lowerPitch = pitch + min(knee,1.71) - (atan2(z2,y2)-atan2(z1,y1));
    thigh.parent!.getWorldQuaternion(this.parent);
    this.correction.setFromAxisAngle(this.right,pitch);
    this.rotate(thigh);
    this.correction.setFromAxisAngle(this.right,lowerPitch);
    this.rotate(shin);
  }

  apply(root:THREE.Object3D, height:number, dt:number) {
    const [left,right] = this.feet;
    this.sample(left,height,dt);
    this.sample(right,height,dt);
    const delta = left.y-right.y;
    if (left.tilt.y === 1 && right.tilt.y === 1 && Math.abs(delta) < .001) return;
    this.right.set(1,0,0).transformDirection(root.matrixWorld);
    this.forward.crossVectors(this.right,up);
    // The swing phase already lifts one foot. Preserve that clearance,
    // especially during a long step or a crouched walk.
    const lift = min(.15,Math.abs(delta)-Math.abs(left.point.y-right.point.y));
    for (const leg of this.feet) {
      const flex = lift>.001 && leg.y>min(left.y,right.y);
      if (flex) this.bend(leg,lift);
      else leg.shin.getWorldQuaternion(this.parent);
      this.correction.setFromUnitVectors(up,leg.tilt);
      this.rotate(leg.ankle);
      leg.thigh.updateMatrixWorld(true);
    }
  }

  floorAt(p:THREE.Vector3, left:boolean): number {
    const {point,normal:n,y} = this.feet[left?0:1];
    return y - (n.x*(p.x-point.x)+n.z*(p.z-point.z))/n.y;
  }
}
