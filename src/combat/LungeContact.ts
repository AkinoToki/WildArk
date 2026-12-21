import * as T from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { canCombatUnitAct } from '../arts/ChemistryEngine';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import type { EnemyAI } from './EnemyAI';

export function solidIce(body?:SandboxBody) {
  return !!body?.isIceConstruct && !body.isIceFloe && body.isDynamic &&
    body.state.traits.has('Meltable') && !body.state.destroyed && !body.removedSilently;
}
type Result = {target:SandboxBody; face:boolean; speed:number; ice:boolean; point:T.Vector3};

// Both counterplays use the same Rapier manifold. Never remove a collider
// while the solver's contact iterators are borrowed. Return the result first.
export function lungeContact(physics:PhysicsWorld,ai:EnemyAI,unit:SandboxBody,
                             from:T.Vector3, obstruction?:SandboxBody):Result|'blocked'|undefined {
  if (!ai.lunging || !unit.selfPropelled || unit.removedSilently || !canCombatUnitAct(unit.state) ||
    physics.bodyByHandle.get(unit.collider.handle)!==unit) return;
  const heading=new T.Vector3(Math.sin(ai.yaw),0,Math.cos(ai.yaw));
  if (unit.prevVel.dot(heading)<11) return;
  const results:Result[]=[];
  let blocked=false;
  const centre=new T.Vector3().copy(unit.body.translation());
  physics.world.contactPairsWith(unit.collider,collider=>{
    const target=physics.bodyByHandle.get(collider.handle);
    if (!target || target.state.destroyed || target.removedSilently) return;
    const ice=solidIce(target);
    const counter=ice || (target===obstruction && target.state.traits.has('BrittleRock'));
    if (!counter && !physics.isCover(collider)) return;
    const delta=new T.Vector3().subVectors(collider.translation(),centre);
    if (delta.dot(heading)<.2) return;
    physics.world.contactPair(unit.collider,collider,(manifold,flipped)=>{
      if (!manifold.numSolverContacts()) return;
      let touching=false;
      for (let i=0;i<manifold.numContacts();i++) {
        if (manifold.contactDist(i)<=0 || manifold.contactImpulse(i)>0) touching=true;
      }
      if (!touching) return;
      const n=new T.Vector3().copy(manifold.normal()).multiplyScalar(flipped?-1:1);
      const own=unit.prevVel.dot(n);
      // An incoming cube cannot lend its speed to a stationary or pushed bug.
      const moving=target.isDynamic && !target.state.isStasis;
      const relative=own-(moving ? target.prevVel.dot(n) : 0);
      const speed=Math.min(own,relative);
      if (Math.abs(n.y)>.48) return;
      if (!counter) {
        // Do not drive into a wall on successive steps or vault a stopped
        // floe into a second hit behind it. No counter damage on cover.
        if (speed>=4.5 && n.dot(heading)>.6) blocked=true;
        return;
      }
      // On a corner pass the solver can return either the front or the
      // separating side of the same overlap. A fast slide along that side
      // can only scrape. No normal impulse means no break and no stun.
      if (speed<4.5) {
        const slide=unit.prevVel.dot(heading)-(moving ? target.prevVel.dot(heading) : 0);
        if (Math.abs(n.dot(heading))>.6 || slide<11) return;
      }
      const tangent=new T.Vector3(n.z,0,-n.x).normalize();
      const offset=Math.abs(tangent.dot(delta));
      const size=collider.halfExtents();
      tangent.applyQuaternion(new T.Quaternion().copy(collider.rotation()).invert());
      const span=Math.abs(tangent.x)*size.x+Math.abs(tangent.y)*size.y+Math.abs(tangent.z)*size.z;
      // A box can report the front normal even for a sliver of side overlap.
      const face=n.dot(heading)>.81 && speed>=11 && offset<=span+.015;
      results.push({target,face,speed,ice,point:centre.clone().addScaledVector(n,.56)});
    });
  });
  if (blocked) return 'blocked';
  // A separate thin wall can share a manifold on the same step. It must
  // still occlude the charge. The ray rejects contact, never creates it.
  for (const hit of results.sort((a,b)=>Number(b.face)-Number(a.face))) {
    const path=hit.point.clone().sub(from);
    const cover=physics.world.castRay(new RAPIER.Ray(from,path),1,true,undefined,undefined,
      undefined,unit.body,c=>c.handle!==hit.target.collider.handle && physics.isCover(c));
    if (!cover) return hit;
  }
}
