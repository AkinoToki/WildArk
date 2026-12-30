import { Handover,closingWaves,reliefPost,shiftWaves,type Assignment,posts,secondWaves,type Link,type Partner } from './Handover';
import RAPIER from '@dimforge/rapier3d-compat';
import * as T from 'three';
import { canCombatUnitAct } from '../arts/ChemistryEngine';
import type { EnemyKind } from '../combat/EnemyAI';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import type { PlayerController } from '../player/PlayerController';
import { EnemyModel } from '../visuals/EnemyModels';
import { EscortView, workScreen } from './EscortView';
import { advance, departure, escortPost, guardPoint, result, street, routes, detour, type Pace,
  type EscortOutcome, type Lane } from './route';

export { escortPost, type EscortOutcome, type EscortStatus } from './route';
type Actor = Pick<PlayerController,'position'|'hp'|'lockedTarget'>;
type Availability = 'hidden'|'ready'|'complete';
const V = T.Vector3;
const socket = new V().copy(guardPoint);
const down = {x:0,y:-1,z:0};

// Only the render rig is pooled. Rapier handles, health, tether targets and
// per-element timers must never cross a retreat or a save-slot switch.
class Pursuer {
  readonly mesh = new T.Group();
  readonly feet = new T.Group();
  readonly half;
  readonly model;
  readonly ring = new T.Mesh(new T.RingGeometry(.76,.86,32).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({color:0xff4e27, transparent:true, depthWrite:false, toneMapped:false}));
  body?:SandboxBody;
  lane:Lane = 'bridge';
  charge = 0;
  thrown = false;

  constructor(readonly kind:EnemyKind) {
    this.model = new EnemyModel(kind);
    this.half = kind==='guard' ? new V(.57,.96,.49) : new V(.52,.47,.58);
    this.feet.position.y = -this.half.y;
    this.ring.position.y = .105;
    this.feet.add(this.model.root,this.ring);
    this.mesh.add(this.feet);
  }

  spawn(physics:PhysicsWorld, lane:Lane) {
    this.lane=lane;
    this.charge=0;
    this.thrown=this.ring.visible=false;
    this.model.reset();
    this.mesh.quaternion.identity();
    this.feet.rotation.y=lane==='bridge' ? Math.PI/2 : -Math.PI/2;
    const heavy=this.kind==='guard';
    const pos=new V(street[lane],this.half.y,street.z);
    const sb=physics.addDynamicBox(pos,this.half,this.mesh,
      heavy ? '护车 · 游击盾卫' : '护车 · 巡行虫',
      heavy ? ['CombatUnit','MovableBody','Flammable','Armored'] : ['CombatUnit','MovableBody','Flammable'],
      heavy ? 6.5 : 1.8,heavy ? 4 : 1);
    sb.state.hp=sb.state.maxHp=heavy ? 180 : 80;
    sb.selfPropelled=true;
    if (heavy) sb.shieldYaw=this.feet.rotation.y;
    sb.baseColor.setHex(0xffffff);
    sb.body.lockRotations(true,true);
    sb.body.enableCcd(true);
    this.body=sb;
  }
}

/** Drive after PhysicsWorld.step so a last-frame freeze, ice wall, launch or
 * kill can still protect a lamp. The cart is an objective marker like the
 * street stalls, deliberately absent from the camera and aiming raycasts. */
export class StreetEscort {
  readonly cart = new V(street.from,0,street.z);
  private view?:EscortView;
  handover?:Handover;
  get crew(){return this.running?this.handover:undefined;}
  private run=departure(false);
  private cursor=0;
  private running=false;
  private readonly pool:Pursuer[]=[];
  private caught?:SandboxBody;
  private screen?:SandboxBody;
  private screenMesh?:T.Object3D;
  private readonly target=new V();

  constructor(private readonly physics:PhysicsWorld){}
  get active(){return this.running;}
  get status(){return this.run as Readonly<typeof this.run>;}

  near(p:T.Vector3) {
    return Math.hypot(p.x-escortPost.x,p.y-escortPost.y,p.z-escortPost.z)<=2.8;
  }

  startSecond(partner:Partner,plan?:Assignment){
    if(!this.start(false,'classic'))return false;
    this.handover=new Handover(partner,plan);
    return true;
  }

  start(guard:boolean,pace:Pace='bend') {
    if(this.running)return false;
    this.handover=undefined;
    this.run=departure(guard,pace);
    if(pace==='bend'){
      this.screenMesh??=workScreen();
      this.screenMesh.visible=true;
      this.screen=this.physics.addStaticBox(new V(112,.69,street.z),new V(1.36,.69,.42),this.screenMesh,'旧轨 · 施工围挡');
    }
    this.running=true;
    this.cursor=0;
    this.cart.set(street.from,0,street.z);
    return true;
  }

  // Switching the optional post cannot refresh a spent shot. Existing
  // bindings are physical effects and expire on their own clocks.
  togglePost(){
    if(!this.running||this.handover)return;
    this.run.guard=!this.run.guard;
    if(!this.run.guard)this.caught=undefined;
    return this.run.guard;
  }

  private remove(unit:Pursuer, player:Actor) {
    const sb=unit.body;
    if(!sb)return;
    if(player.lockedTarget===sb)player.lockedTarget=null;
    if(this.caught===sb)this.caught=undefined;
    this.physics.retireBody(sb);
    unit.body=undefined;
  }

  private stop(player:Actor) {
    for(const unit of this.pool)this.remove(unit,player);
    if(this.screen){
      this.physics.retireBody(this.screen);
      this.screen=undefined;
    }
    this.running=false;
    this.run.threats=0;
    this.run.striking=false;
    this.run.warning=null;
  }

  reset(player:Actor) {
    this.stop(player);
    this.handover=undefined;
    this.run=departure(false);
    this.cart.set(street.from,0,street.z);
    if(this.view)this.view.root.visible=false;
  }

  private spawn() {
    const waves=this.handover?.plan?.last?closingWaves:this.handover?.plan?shiftWaves:
      this.handover?secondWaves:routes[this.run.pace].waves;
    while(this.cursor<waves.length && this.run.elapsed+1e-9>=waves[this.cursor][0]){
      const [,lane,kind]=waves[this.cursor++];
      let unit=this.pool.find(f=>!f.body && f.kind===kind);
      if(!unit){
        unit=new Pursuer(kind);
        this.pool.push(unit);
      }
      unit.spawn(this.physics,lane);
    }
  }

  private readonly solid=(c:RAPIER.Collider)=>{
    const traits=this.physics.bodyByHandle.get(c.handle)?.state.traits;
    return !traits?.has('Regrowable') && !traits?.has('CombatUnit');
  };

  private clear(sb:SandboxBody, from:T.Vector3, to:T.Vector3) {
    const ray=new RAPIER.Ray(from,new V().subVectors(to,from));
    return !this.physics.world.castRay(ray,1,true,undefined,undefined,undefined,sb.body,this.solid);
  }

  private intercept(sb:SandboxBody, pos:T.Vector3) {
    if(!this.run.guard || this.run.guardRemaining>0 || socket.distanceToSquared(pos)>5**2 ||
       !canCombatUnitAct(sb.state) || !this.clear(sb,pos,socket))return;
    this.run.guardRemaining=20;
    this.physics.applyStimulusToBody(sb,{phase:'bio',tier:'t1',thermalDelta:0,kineticImpulse:0,
      bioBindSec:8,baseDamage:40},new V().subVectors(pos,socket).normalize());
    if(!sb.state.destroyed)this.caught=sb;
    this.physics.spawnBurst(pos,0x54ffcc,6);
    this.physics.callbacks.onSound('cast');
  }

  // The squad uses the same line-of-sight, shield, elemental and damage pipeline as casts.
  private aid(h:Handover,sb:SandboxBody,origin:T.Vector3,damage:number,bind:number,color:number){
    const pos=this.physics.getBodyPos(sb);
    this.physics.applyStimulusToBody(sb,{phase:bind?'bio':'thermal',tier:'t1',thermalDelta:0,
      kineticImpulse:0,bioBindSec:bind,baseDamage:damage},new V().subVectors(pos,origin).normalize());
    this.physics.spawnBurst(pos,color,7);
    h.pulses.push({from:origin,to:pos.clone(),color});
  }

  command(which:Link,player:Actor){
    const h=this.crew;
    if(!h||player.hp<=0)return false;
    if(which==='rescue')return h.link(which);
    const eye=player.position.clone().setY(player.position.y+1.3);
    let target:SandboxBody|undefined;
    let best=Infinity;
    for(const unit of this.pool){
      const sb=unit.body;
      if(!sb||sb.state.destroyed)continue;
      const pos=this.physics.getBodyPos(sb);
      const weight=(unit.kind==='guard'?0:30)+pos.distanceTo(this.cart);
      if(weight<best && pos.distanceTo(eye)<=16 && this.clear(sb,pos,eye)){best=weight;target=sb;}
    }
    if(!target||!h.link(which))return false;
    // A pincer opens the shield only for the coordinated strike.
    if(target.shieldYaw!==undefined)target.shieldYaw=null;
    this.aid(h,target,eye,155,4,0xffd568);
    this.physics.callbacks.onSound('cast');
    return true;
  }

  private assist(h:Handover,unit:Pursuer,sb:SandboxBody,pos:T.Vector3){
    if(h.relieved && unit.lane==='alley' && !h.reliefCooldown && canCombatUnitAct(sb.state)){
      const origin=new V().copy(reliefPost);
      if(pos.distanceTo(origin)<9 && this.clear(sb,pos,origin)){
        h.reliefCooldown=h.plan?.crew.east==='patrol'?4:6;
        h.reliefShots++;
        this.aid(h,sb,origin,52,3.5,0x78ffdb);
        this.physics.callbacks.onFloatingNumber(origin,'接防 · 东巷','#86ffdb');
      }
    }
    for(const id of ['shield','watch'] as const){
      const d=h.duties[id];
      if(d.lane!==unit.lane||d.cooldown||sb.state.destroyed)continue;
      const shield=id==='shield';
      if(shield&&!canCombatUnitAct(sb.state))continue;
      const origin=new V(posts[d.lane],shield?1.16:2.48,shield?22.6:19.9);
      if(pos.distanceTo(origin)>(shield?3.6:9)||!this.clear(sb,pos,origin))continue;
      const expert=d.lane==='alley'&&h.plan?.crew.east==='patrol';
      d.cooldown=shield?(expert?7:9):(expert?3:4.5);
      this.aid(h,sb,origin,shield?30:42,shield?5:0,shield?0x51ffd3:0xffde89);
    }
    if(h.backup==='solo'||h.support||sb.state.destroyed||pos.distanceTo(this.cart)>7)return;
    const origin=this.cart.clone().setY(2.15);
    if(!this.clear(sb,pos,origin))return;
    const kind=h.backup;
    if(kind==='guide'&&!canCombatUnitAct(sb.state))return;
    h.support=kind==='guide'?10:8;
    if(kind==='guide'&&unit.kind==='guard')sb.shieldYaw=null;
    this.aid(h,sb,origin,kind==='guide'?36:kind==='astra'?82:64,
      kind==='guide'?5:0,kind==='guide'?0x72ffdf:kind==='astra'?0x708eff:0xfabaff);
  }

  private pursue(unit:Pursuer, sb:SandboxBody, dt:number) {
    const pos=this.physics.getBodyPos(sb);
    const h=this.crew;
    if(h?.barrier&&unit.lane==='alley'&&Math.abs(pos.x-posts.alley)<1&&
      Math.abs(pos.z-street.z)<1.5&&pos.y<1.7&&canCombatUnitAct(sb.state)){
      h.barrier=false;h.shattered=true;
      this.physics.spawnBurst(pos,0xffc564,14);
      this.physics.callbacks.onFloatingNumber(pos.clone().setY(2.4),'东巷 · 挡板拦截','#ffda65');
      return true;
    }
    if(h)this.assist(h,unit,sb,pos);
    else if(unit.lane==='bridge')this.intercept(sb,pos);
    if(sb.state.destroyed || pos.y < -5 || pos.distanceToSquared(this.cart)>55**2)return true;

    const heavy=unit.kind==='guard';
    const v=sb.body.linvel(), speed=Math.hypot(v.x,v.z);
    const grounded=Math.abs(v.y)<.85 && !!this.physics.world.castRay(
      new RAPIER.Ray(pos,down),unit.half.y+.08,true,undefined,undefined,undefined,sb.body,this.solid);
    // Preserve externally imparted momentum (including stasis golf) through touchdown.
    if(!grounded || speed>3.6)unit.thrown=true;
    else if(speed<1.9)unit.thrown=false;
    sb.selfPropelled=!unit.thrown;
    const free=!unit.thrown && canCombatUnitAct(sb.state);
    const dx=this.cart.x-pos.x,dz=this.cart.z-pos.z;
    const range=Math.hypot(dx,dz);
    // Allow for the cart's travel during the telegraph. Without hysteresis
    // even one frame of forward motion cancels every rear attack.
    const striking=free && range<(unit.charge ? (h ? 2.18 : 1.96) : 1.6) && Math.abs(pos.y-unit.half.y)<.55 &&
      this.clear(sb,pos,this.target.copy(this.cart).setY(.96));
    const pace=free && !striking && range>.1 ? (heavy ? 1.18 : 1.45) : 0;
    // Route pursuers around the actual roadworks. Contact and line of sight
    // above always use the cart itself, never this steering waypoint.
    const incoming=Math.sign(dx);
    const beyond=incoming*(this.cart.x-112);
    const approach=incoming*(pos.x-112);
    let vx=dx,vz=dz;
    if(this.screen && beyond>-2.2 && approach<1.95 && approach>-6 &&
        (pos.z>street.z-1.45 || (approach<1.6&&beyond>2.2))){
      vx=112+incoming*(pos.z>street.z-1.45?-2.5:2.5)-pos.x;
      vz=street.z-2.1-pos.z;
    }
    const scale=pace/Math.max(.1,Math.hypot(vx,vz));
    if(!unit.thrown && !sb.state.isStasis)sb.body.setLinvel({x:vx*scale,y:v.y,z:vz*scale},true);
    if(free)unit.feet.rotation.y=Math.atan2(dx,dz);
    if(heavy)sb.shieldYaw=free && !striking && !(h?.flank&&unit.lane==='bridge') ? unit.feet.rotation.y : null;

    if(striking && !unit.charge)this.physics.callbacks.onSound('bounce');
    unit.charge=striking ? unit.charge+dt/(heavy ? 2.4 : 1.8) : 0;
    unit.ring.visible=striking;
    unit.ring.material.opacity=.35+.65*unit.charge;
    unit.ring.scale.setScalar(1.5-.65*unit.charge);
    unit.model.update(dt,striking ? 'telegraph' : 'chase',unit.charge,pace,!free,heavy && sb.shieldYaw!=null);
    if(unit.charge<1)return false;

    if(h?.reserve){
      h.reserve=false;
      h.linked='rescue';
      this.physics.spawnBurst(pos,0x72ffdf,15);
      this.physics.callbacks.onFloatingNumber(pos.clone().setY(2.4),'协同 · 护灯','#80ffdd');
      return true;
    }
    // Each raider leaves after snatching exactly one lamp. A leak is never
    // credited as a kill (retireBody rather than a synthetic lethal hit).
    if(this.run.lamps>0) {
      const point=this.cart.clone().setY(1.58);
      this.run.lamps--;
      this.physics.callbacks.onFloatingNumber(point,'车灯 −1','#ff925c');
      this.physics.callbacks.onSound('shatter');
      this.physics.spawnBurst(point,0xffad49,10);
    }
    return true;
  }

  update(dt:number,player:Actor,availability:Availability,arrivedLamps?:number,next=false):EscortOutcome|undefined {
    if(availability==='hidden') {
      if(this.active)this.reset(player);
      if(this.view)this.view.root.visible=false;
      return;
    }
    let end:EscortOutcome|undefined;
    if(this.running) {
      // Same upper bound as the integrator. A suspended tab cannot skip a wave.
      const step=Math.min(.05,Math.max(0,dt));
      const h=this.crew;
      if(h)h.advance(this.run,step,player.position,this.cart);
      else advance(this.run,step,player.position.distanceTo(this.cart));
      this.cart.x=T.MathUtils.lerp(street.from,street.to,this.run.progress);
      this.cart.z=this.screen?detour(this.run.progress):street.z;
      this.spawn();
      this.run.threats=0;
      this.run.striking=false;
      for(const unit of this.pool) {
        const sb=unit.body;
        if(!sb)continue;
        if(sb.state.destroyed || this.pursue(unit,sb,step)){
          if(sb.state.destroyed && sb.state.hp<=0)h?.credit();
          this.remove(unit,player);
        }
        else {
          this.run.threats++;
          if(unit.charge>0)this.run.striking=true;
        }
      }
      end=h?h.result(this.run,player.hp,player.position,this.cart):result(this.run,player.hp);
      if(end)this.stop(player);
    }
    const parked=!this.running && (end==='success' || availability==='complete');
    if(!this.running)this.cart.set(parked ? street.to : street.from,0,street.z);
    if(player.position.distanceToSquared(this.cart)>58**2) {
      if(this.view)this.view.root.visible=false;
    } else {
      this.view??=new EscortView(this.physics.scene);
      const captive=this.caught?.state.isBound ? this.physics.getBodyPos(this.caught) : undefined;
      const lamps=this.running || end==='success' ? this.run.lamps : parked ? arrivedLamps || 3 : 3;
      this.view.draw(this.cart,this.running ? this.run : undefined,parked,lamps,captive,this.crew,next);
    }
    return end;
  }
}
