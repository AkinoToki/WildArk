import type RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import type { PlayerController } from '../player/PlayerController';
import { getHeavyCargoCase } from '../visuals/CargoCase';
import { spawnDummy, spawnVolatileCrystal } from './RangeBodies';

const deckHeight = 4.4, lipZ = -20.5, run = 18;
const rampAngle = Math.asin(deckHeight/run);
export const BOWLING_LANE = { deckHeight, lipZ, run, rampAngle } as const;
export const BOWLING_RESET = { x:24, y:deckHeight, z:-24.8, radius:1.45 } as const;
type Actor = Pick<PlayerController, 'position'|'locomotion'|'hp'|'lockedTarget'>;

const upright = new Quaternion();

/** A run is the lifetime of the eight authored objects, independent of player
 * location. Only the three heavy cases in this rack can light its three pins. */
export class BowlingTrial {
  private readonly rack: SandboxBody[] = [];
  private readonly homes: { at: Vector3; shape: RAPIER.Shape }[] = [];
  private readonly lit = [false,false,false];
  private fastest = 0;
  get pins(): readonly boolean[] { return this.lit; }
  get hits() { return +this.lit[0] + +this.lit[1] + +this.lit[2]; }
  get complete() { return this.hits === 3; }
  get peakSpeed() { return this.fastest; }

  /** UI only. Never infer a score from displacement. */
  get motion(): 'ready' | 'sliding' | 'moved' {
    let moved=false;
    for (let i=0;i<3;i++) {
      const box=this.rack[i];
      if (box.state.destroyed) { moved=true; continue; }
      if (!box.state.isStasis && box.prevVel.lengthSq()>2.25) return 'sliding';
      if (box.mesh.position.distanceToSquared(this.homes[i].at)>1.5**2) moved=true;
    }
    for (let i=4;i<7;i++) if (this.rack[i].state.destroyed) moved=true;
    return moved ? 'moved' : 'ready';
  }

  constructor(private readonly physics: PhysicsWorld) {}

  /** Called on creation, full world rebuild or after all previous pieces retire. */
  mount() {
    const physics = this.physics;
    this.lit.fill(false);
    this.fastest = 0;
    const crates = [21.5,24,26.5].map((x,i) => {
      const crate = physics.addDynamicBox(new Vector3(x, deckHeight+.8, -21.5),
        new Vector3(.8,.8,.8), getHeavyCargoCase(this,i), '重型源石箱', ['MovableBody'], 5, 3);
      crate.iceRunner = true;
      crate.body.enableCcd(true);
      return crate;
    });
    // Keep both volatile geodes inside the side rails, clear of a straight launch.
    const crystalZ = -19.2, radius = .65;
    const surfaceY = deckHeight - (crystalZ - lipZ) * Math.tan(rampAngle);
    const top = spawnVolatileCrystal(physics, new Vector3(19.9,surfaceY+radius/Math.cos(rampAngle),crystalZ),radius);
    const targets = [22,24,26].map((x,i) => {
      const target = spawnDummy(physics, new Vector3(x,0,i === 1 ? 5 : 3), i === 1);
      target.onMomentumHit = (source, speed) => {
        if (this.lit[i] || !crates.includes(source)) return;
        this.lit[i] = true;
        this.fastest = Math.max(this.fastest,speed);
      };
      return target;
    });
    const bottom = spawnVolatileCrystal(physics, new Vector3(28.1,radius,1.2),radius);
    this.rack.length = this.homes.length = 0;
    for (const b of [...crates,top,...targets,bottom]) {
      this.rack.push(b);
      this.homes.push({ at: b.mesh.position.clone(), shape: b.collider.shape });
    }
  }

  canReset(actor: Actor): boolean {
    const {x,y,z,radius} = BOWLING_RESET;
    const p = actor.position;
    // The nearest crate face is over one metre clear of this entire disc.
    return actor.hp > 0 && (actor.locomotion === 'grounded' || actor.locomotion === 'crouching') &&
      Math.abs(p.y-y) < .15 && (p.x-x)**2 + (p.z-z)**2 <= radius**2;
  }

  reset(actor: Actor): 'away'|'blocked'|'reset' {
    if (!this.canReset(actor)) return 'away';
    const { physics, rack } = this;
    // Check each original volume before changing anything. Preserve foreign
    // bodies (even newly built ice) and player progress on a failed request.
    physics.world.propagateModifiedBodyPositionsToColliders();
    for (const body of physics.bodies) {
      if (body.state.destroyed || rack.includes(body)) continue;
      for (const {at,shape} of this.homes) {
        const contact = body.collider.contactShape(shape,at,upright,0);
        if (contact && contact.distance < -.001) return 'blocked';
      }
    }
    if (actor.lockedTarget && rack.includes(actor.lockedTarget)) actor.lockedTarget = null;
    for (const body of rack) physics.retireBody(body);
    // A pad under a fresh crate would launch it before the next attempt.
    for (let i=physics.patches.length-1; i>=0; --i) {
      const {position:p,mesh} = physics.patches[i];
      if (p.x < 19 || p.x > 29 || p.z < -26.5 || p.z > 6 || p.y > 5.5) continue;
      physics.scene.remove(mesh);
      physics.patches.splice(i,1);
    }
    this.mount();
    physics.world.updateSceneQueries();
    return 'reset';
  }
}
