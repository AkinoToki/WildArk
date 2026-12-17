import RAPIER from '@dimforge/rapier3d-compat';
import { Group, MathUtils, Quaternion, Vector3 } from 'three';
import type { Color } from 'three';
import { meadowHeight } from '../physics/MeadowReactions';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import asset from '../assets/characters/wildark-astra/asset.json';
import { astraScale } from './AstraBrain';
import type { AstraPose } from './AstraBattle';

const speed = astraScale * asset.clips.find(c => c.name === 'Walk')!.reference_speed_m_s;
const upright = new Quaternion();
// Leave the floor below the sweep while reserving room for the combat shape.
const clearance = new RAPIER.Cuboid(.59,.84,.51);

/** A scene pose only. Use Rapier for clearance queries without registering a
 * target for lock-on, spells, chemistry, gravity or the other combatants. */
export class AstraWanderer {
  private readonly actor = new Group();
  private readonly probe = new Vector3();
  private readonly path = new Vector3();
  private readonly goal = new Vector3();
  private angle = 0;
  private wait = 0;
  private walking = false;

  constructor(private readonly physics: PhysicsWorld, private readonly home: Vector3, private readonly rig: AstraPose) {
    this.actor.name = 'Astra · Wanderer';
  }

  /** Return the last visible foot position so F can start the duel in place. */
  leave() {
    this.wait = 0;
    this.walking = false;
    if (!this.actor.parent) return;
    this.actor.removeFromParent();
    return this.actor.position;
  }

  // Vary the direction and length of successive walks without rolling random
  // numbers every frame. The entire disc is on the flat Z-05 training floor.
  private pick(player: Vector3, entering: boolean) {
    const p = this.actor.position;
    for (let i = 0; i < 8; i++) {
      this.angle += 2.4;
      const r = 2.7 + .95*Math.sin(.73*this.angle);
      const x = this.home.x + r*Math.sin(this.angle);
      const z = this.home.z + r*Math.cos(this.angle);
      this.goal.set(x,meadowHeight(x,z),z);
      if (entering) {
        if (this.goal.distanceToSquared(player) < 1.65**2) continue;
        this.probe.copy(this.goal).y += .92;
        if (!this.physics.world.intersectionWithShape(this.probe,upright,clearance)) return true;
      } else if (p.distanceToSquared(this.goal) > 2**2 && this.clear(player)) return true;
    }
    return false;
  }

  private clear(player: Vector3) {
    const p = this.actor.position;
    this.path.subVectors(this.goal,p);
    // The operator travels outside Rapier. Give them space even mid-stride,
    // but always allow a route leading away if they approach while she rests.
    const x = player.x-p.x, z = player.z-p.z;
    const u = Math.min(1,(x*this.path.x + z*this.path.z) / this.path.lengthSq());
    if (u >= 0 && player.y-p.y < 2 && Math.hypot(x-u*this.path.x,z-u*this.path.z) < 1.45) return false;
    this.probe.copy(p).y += .92;
    return !this.physics.world.castShape(this.probe,upright,this.path,clearance,0,1,false);
  }

  private turn(target: Vector3, dt: number) {
    const { position:p, rotation } = this.actor;
    const delta = Math.atan2(target.x-p.x,target.z-p.z)-rotation.y;
    const angle = Math.atan2(Math.sin(delta),Math.cos(delta));
    rotation.y += MathUtils.clamp(angle,-2.8*dt,2.8*dt);
    return Math.abs(angle) < .15;
  }

  update(dt: number, player: Vector3, sun: Color) {
    this.wait = Math.max(0,this.wait-dt);
    const p = this.actor.position;
    if (!this.actor.parent) {
      if (this.wait) return;
      if (!this.pick(player,true)) {
        this.wait = .8;
        return;
      }
      p.copy(this.goal);
      this.actor.rotation.y = Math.atan2(player.x-p.x,player.z-p.z);
      this.actor.add(this.rig.root);
      this.physics.scene.add(this.actor);
      this.walking = false;
      this.wait = .8;
    }

    if (!this.wait && !this.walking) {
      this.walking = this.pick(player,false);
      if (!this.walking) this.wait = .65;
    }
    let moving = false;
    if (this.walking) {
      if (!this.clear(player)) {
        this.walking = false;
        this.wait = .65;
      } else if (this.turn(this.goal,dt)) {
        const t = Math.min(1,dt*speed/this.path.length());
        p.addScaledVector(this.path,t);
        moving = true;
        if (t === 1) {
          this.walking = false;
          this.wait = 2 + .85*Math.cos(this.angle);
        }
      }
    } else if (p.distanceToSquared(player) < 5**2) this.turn(player,dt);
    this.rig.update(dt,moving ? 'Walk' : 'Idle',0,sun);
  }
}
