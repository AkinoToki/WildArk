import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { boltShape, impactShape } from '../visuals/StarBoltVfx';

export const STAR_BOLT_RANGE = 38;
const speed = 32, burstDuration = .24;
const forward = new THREE.Vector3(0,0,1);

function createSlot() {
  const mesh = new THREE.Mesh(boltShape,new THREE.MeshBasicMaterial({
    vertexColors:true, side:THREE.DoubleSide, transparent:true, depthWrite:false, forceSinglePass:true,
  }));
  mesh.name = 'Astra · Star bolt';
  return { mesh, direction:new THREE.Vector3(), travel:0, burst:0 };
}

/** A player shot has its own lifetime and never enters the enemy pulse list.
 * The aim point only sets a direction. Sweep the actual flight segment every
 * step so moving targets can evade it and cover stops it before a locked foe. */
export class StarBolt {
  private readonly slots = Array.from({length:5},createSlot);
  onImpact?: (point:THREE.Vector3) => void;

  constructor(private readonly scene:THREE.Scene,
              private readonly physics:Pick<PhysicsWorld,'raycast'|'applyStimulusToBody'>) {}

  fire(origin:THREE.Vector3, target:THREE.Vector3):boolean {
    const slot = this.slots.find(s => !s.mesh.parent);
    if (!slot) return false;
    const {mesh,direction} = slot;
    const distance = direction.subVectors(target,origin).length();
    if (!Number.isFinite(distance) || distance < .001) return false;
    direction.divideScalar(distance);
    slot.travel = slot.burst = 0;
    mesh.geometry = boltShape;
    mesh.material.opacity = 1;
    mesh.position.copy(origin);
    mesh.quaternion.setFromUnitVectors(forward,direction);
    mesh.scale.set(1,1,.08);
    this.scene.add(mesh);
    return true;
  }

  update(dt:number) {
    if (!(dt > 0)) return;
    for (const slot of this.slots) {
      const {mesh,direction} = slot;
      if (!mesh.parent) continue;
      if (slot.burst > 0) {
        slot.burst = Math.max(0,slot.burst-dt);
        if (!slot.burst) {
          mesh.removeFromParent();
          continue;
        }
        const fade = slot.burst/burstDuration;
        mesh.scale.setScalar(1.12-.74*fade*fade);
        mesh.rotateZ(dt*2);
        mesh.material.opacity = fade;
        continue;
      }
      const step = Math.min(STAR_BOLT_RANGE-slot.travel,dt*speed);
      const hit = this.physics.raycast(mesh.position,direction,step);
      if (hit) {
        mesh.position.copy(hit.point);
        mesh.geometry = impactShape;
        mesh.scale.setScalar(.38);
        slot.burst = burstDuration;
        if (hit.body) {
          // T1 shatters frozen foes and adds charge to a locked stone.
          // Only loose props receive a nudge, to avoid juggling enemies.
          this.physics.applyStimulusToBody(hit.body,{
            phase:'kinetic', tier:'t1', baseDamage:26, thermalDelta:0,
            kineticImpulse:hit.body.state.traits.has('CombatUnit') ? 0 : 5,
          },direction);
        }
        this.onImpact?.(hit.point);
        continue;
      }
      slot.travel += step;
      if (slot.travel >= STAR_BOLT_RANGE) {
        mesh.removeFromParent();
        continue;
      }
      mesh.position.addScaledVector(direction,step);
      mesh.scale.z = Math.min(1,slot.travel/2.68);
      mesh.rotateZ(dt*3.6);
    }
  }

  clear() {
    for (const slot of this.slots) slot.mesh.removeFromParent();
  }
}
