import { Vector3 as V, Group } from 'three';
import type { PhysicsWorld, SandboxBody } from '../../physics/PhysicsWorld';
import type { RecoverySnapshot } from '../sim/types';

const origin = new V(81.8,-11.19,-35);
const plateCenter = new V(88,-12,-35);

/** One reusable rail weight. The operator is a swept capsule, so transfer
 * walking speed to the sled on contact, never to the pressure switch. */
export class LoadPlatform {
  private sled!:SandboxBody;
  private readonly counted=new Set<SandboxBody>();
  load=0;
  held=0;
  unlocked=false;
  constructor(private physics:PhysicsWorld,private plate:SandboxBody,private mesh:Group) {
    this.recall();
  }

  restore(state:RecoverySnapshot) {
    this.held=this.load=0;
    this.unlocked=state.sample04===true;
    this.recall();
  }

  recall() {
    const w=this.physics;
    if (this.sled && w.bodies.includes(this.sled)) w.retireBody(this.sled);
    this.sled=w.addDynamicBox(origin,new V(.84,.80,.84),this.mesh,'04 轨道配重',
      ['MovableBody'],6,3);
    this.sled.body.lockRotations(true,true);
    this.sled.body.setEnabledTranslations(true,true,false,true);
    this.sled.body.setLinearDamping(2.5);
    this.sled.body.enableCcd(true);
    this.sled.collider.setRestitution(0);
    this.held=this.load=0;
  }

  push(feet:V, velocity:V) {
    const b=this.sled;
    if (Math.abs(feet.y+12)>.18 || Math.abs(feet.z-origin.z)>1.06 || b.state.destroyed) return;
    const pos=b.body.translation();
    const dx=feet.x-pos.x;
    if (Math.abs(pos.y-origin.y)>.22 || Math.abs(dx)>1.24 || velocity.x*dx>=0) return;
    feet.x=pos.x+Math.sign(dx)*1.23;
    if (!b.state.isStasis) {
      const vx=Math.sign(velocity.x)*Math.min(2.6,Math.abs(velocity.x));
      b.body.applyImpulse({x:(vx-b.body.linvel().x)*b.body.mass(),y:0,z:0},true);
    }
  }

  /** Only post-step contacts with an upward normal carry load. Count each
   * rigid body once, including sleeping contacts. Ignore glancing impacts,
   * stasis bodies, sensors, pawns and ice overhanging the scale rim. */
  step(state:RecoverySnapshot,dt:number) {
    if (this.unlocked || dt<=0) return false;
    const w=this.physics;
    let load=0;
    const included=this.counted;
    included.clear();
    w.world.contactPairsWith(this.plate.collider,col=>{
      const b=w.bodyByHandle.get(col.handle);
      if (!b || included.has(b) || col.isSensor() || b.state.destroyed || b.state.isStasis ||
          !b.body.isDynamic() || !b.state.traits.has('MovableBody') || b.state.traits.has('CombatUnit')) return;
      const pos=b.body.translation(),v=b.body.linvel(),a=b.body.angvel();
      if (Math.abs(pos.x-plateCenter.x)>2.77 || Math.abs(pos.z-plateCenter.z)>2.46 || pos.y<=plateCenter.y ||
          Math.hypot(v.x,v.y,v.z)>.28 || Math.hypot(a.x,a.y,a.z)>.45) return;
      w.world.contactPair(this.plate.collider,col,(m,flipped)=>{
        if (!m.numSolverContacts() || m.normal().y*(flipped?-1:1)<.86 || included.has(b)) return;
        for (let i=0;i<m.numContacts();i++) {
          if (m.contactDist(i)>0 && m.contactImpulse(i)<=0) continue;
          included.add(b);
          load+=b.body.mass();
          break;
        }
      });
    });
    this.load=load;
    this.held=load>=5 ? Math.min(1,this.held+Math.min(dt,.05)) : 0;
    if (this.held<1-1e-6) return false;
    state.sample04=this.unlocked=true;
    state.header.revision++;
    return true;
  }

  dispose() {
    if (this.physics.bodies.includes(this.sled)) this.physics.retireBody(this.sled);
  }
}
