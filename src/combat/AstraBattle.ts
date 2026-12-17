import type * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { AstraRig } from '../visuals/AstraRig';
import { AstraFlare } from '../visuals/AstraFlare';
import { AstraRegalia } from '../visuals/AstraRegalia';
import { AstraGravity } from './AstraGravity';
import { AstraHelix } from './AstraHelix';

export type AstraPose = Pick<AstraRig, 'root' | 'update' | 'reset'>;

/** One lazy chunk for the attacks and their visuals. Keep these pooled with
 * the loaded pose across rematches, independent of the current arena body. */
export class AstraBattle {
  readonly flare = new AstraFlare();
  readonly helix: AstraHelix;
  readonly gravity: AstraGravity;
  readonly regalia: AstraRegalia;

  constructor(physics: PhysicsWorld, readonly rig: AstraPose, poseScale: number,
    onMark?: (point: THREE.Vector3, radius: number) => void) {
    this.flare.root.scale.setScalar(poseScale);
    this.helix = new AstraHelix(physics);
    this.gravity = new AstraGravity(physics, onMark);
    this.regalia = new AstraRegalia(rig.root);
  }

  reset() {
    this.flare.update(0, false);
    this.rig.reset();
    this.regalia.reset();
    this.helix.clear();
    this.gravity.reset();
  }
}
