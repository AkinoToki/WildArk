import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { inRelayLane, relayPosts, relaySpawn } from './RelayPatrol';
import { canCombatUnitAct } from '../arts/ChemistryEngine';
import { inLiveRange } from '../sandbox/LiveRange';
import { shorePatrol, type ShoreChannel } from '../recovery/world/ShoreChannel';
import { lungeContact, solidIce } from './LungeContact';
import { meadowHeight } from '../physics/MeadowReactions';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import type { PlayerController } from '../player/PlayerController';
import { SlugRig, slugTemplate } from '../visuals/SlugRig';
import { EnemyModel } from '../visuals/EnemyModels';
import { LungeCue } from '../visuals/LungeCue';
import { EnemyAI, ENEMY_LEASH, SLUG_LUNGE, type EnemyKind, type Encounter } from './EnemyAI';
import { Zone06EnemyVisualRegistry } from './Zone06EnemyVisualRegistry';

type Actor = Pick<PlayerController, 'position' | 'hp' | 'locomotion' | 'damage' | 'sound' | 'lockedTarget'>;
const down = new THREE.Vector3(0,-1,0);
const noTarget = { x: Infinity, z: Infinity };
const slamRadius = 3.8;

class Fighter {
  readonly ai: EnemyAI;
  readonly model: EnemyModel;
  readonly mesh = new THREE.Group();
  readonly feet = new THREE.Group();
  readonly warning: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  readonly start = new THREE.Vector3();
  readonly cue?: LungeCue;
  readonly half: THREE.Vector3;
  body!: SandboxBody;
  ejected = false;
  thrown = false;
  connected = false;

  constructor(kind: EnemyKind, x: number, z: number, encounter: Encounter='rift') {
    this.ai = new EnemyAI(kind,x,z,encounter);
    this.model = new EnemyModel(kind);
    const slug = kind === 'slug';
    this.half = slug ? new THREE.Vector3(.52,.47,.58) : new THREE.Vector3(.57,.96,.49);
    this.feet.position.y = -this.half.y;
    const shape = slug ? new THREE.PlaneGeometry(1.16, SLUG_LUNGE).translate(0,-SLUG_LUNGE/2,0)
      : new THREE.RingGeometry(slamRadius-.16, slamRadius, 52);
    if (slug) {
      this.cue=new LungeCue();
      this.feet.add(this.cue.stars);
    }
    this.warning = new THREE.Mesh(shape.rotateX(-Math.PI/2), this.cue ?? new THREE.MeshBasicMaterial({
      color: 0xff4024, transparent: true, depthWrite: false, toneMapped: false,
    }));
    this.warning.position.y = slug ? .19 : .035;
    this.feet.add(this.model.root, this.warning);
    this.mesh.add(this.feet);
  }

  reset(physics: PhysicsWorld, site?: THREE.Vector3) {
    const {ai,half,mesh} = this;
    this.ejected = this.thrown = this.connected = this.warning.visible = false;
    this.model.reset();
    ai.reset();
    this.cue?.pose(this.model.root,ai);
    this.feet.rotation.y = 0;
    mesh.quaternion.identity();
    const guard = ai.kind === 'guard';
    const pos = site ? site.clone() : new THREE.Vector3(ai.homeX,meadowHeight(ai.homeX,ai.homeZ),ai.homeZ);
    pos.y += half.y;
    this.body = physics.addDynamicBox(pos,half,mesh,
      guard ? '重装游击盾卫' : '巡逻活性源石虫',
      guard ? ['CombatUnit','MovableBody','Armored'] : ['CombatUnit','MovableBody'],
      guard ? 6.5 : 1.8, guard ? 4 : 1);
    const sb = this.body;
    sb.state.hp = sb.state.maxHp = guard ? 180 : 80;
    sb.selfPropelled = true;
    if (guard) sb.shieldYaw = ai.yaw;
    sb.baseColor.setHex(0xffffff);
    sb.body.lockRotations(true,true);
    sb.body.enableCcd(true);
  }
}

/** The AI requests velocity before integration. Only a resolved sweep or an
 * unobstructed ground slam can hit, after this tick's control effects resolve. */
export class FieldEnemies {
  readonly riftGuards = [new Fighter('slug',-5.2,-33), new Fighter('slug',5.2,-33)];
  private readonly guard = new Fighter('guard',-24,34,'south');
  readonly patrol = new Fighter('slug',shorePatrol.x,shorePatrol.z,'shore');
  private readonly regular = [...this.riftGuards, new Fighter('slug',-13,32.5,'south'), this.guard];
  private readonly all = [...this.regular,this.patrol];
  private readonly relay = [
    new Fighter('slug',relayPosts.slug.x,relayPosts.slug.z,'relay'),
    new Fighter('guard',relayPosts.guard.x,relayPosts.guard.z,'relay'),
  ];
  private relayMounted = false;
  private units = this.regular.slice();

  private channel?: Pick<ShoreChannel,'gate'|'patrolAvailable'>;
  private readonly end = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();

  private slugReady?: Promise<void>;
  private guardReady?: Promise<void>;

  constructor(private readonly physics: PhysicsWorld) {
    // Only the southern guard is a temporary visual stand-in. The relay
    // warden has its own rig and never participates in Zone 06 swaps.
    const root = this.guard.model.root;
    this.guard.feet.add(Zone06EnemyVisualRegistry.forWorld(physics)
      .mount('keystone_bulwark', root, root.getObjectByName('warning')!));
  }

  get inCombat() {
    return this.units.some(({body,ai})=>body && !body.state.destroyed && body.body.isEnabled() &&
      (ai.action==='chase'||ai.action==='telegraph'||ai.action==='strike'||ai.action==='recover'));
  }

  get relayCleared() {
    return this.relayMounted && this.relay.every(f =>
      this.units.includes(f) && f.body.state.destroyed && (!f.body.removedSilently || f.ejected));
  }

  prepareGuard(load: () => Promise<THREE.Group>) {
    return this.guardReady ??= load().then(scene => {
      // Rig installation reparents the shield and mutates the bind pose.
      // Clone first, retaining shared buffers/textures but independent tints.
      const other = clone(scene) as THREE.Group;
      other.traverse(node => {
        if (node instanceof THREE.Mesh && node.material instanceof THREE.MeshStandardMaterial)
          node.material = node.material.clone();
      });
      this.guard.model.installGuard(scene);
      this.relay[1].model.installGuard(other);
    }).catch(error => console.warn('Using the field guard fallback',error));
  }

  prepareSlugs(load: () => Promise<THREE.Group>) {
    return this.slugReady ??= load().then(scene => {
      const template = slugTemplate(scene);
      for (const unit of [...this.all, ...this.relay]) {
        if (unit.ai.kind === 'slug') unit.model.installSlug(new SlugRig(template));
      }
    }).catch(error => console.warn('Using the field slug fallback',error));
  }

  reset(channel?: Pick<ShoreChannel,'gate'|'patrolAvailable'>) {
    this.channel=channel;
    this.relayMounted=false;
    this.units=(channel?.patrolAvailable ? this.all : this.regular).slice();
    for (const unit of this.units) {
      const region = unit.ai.encounter==='south' ? 'singularity' : unit===this.patrol ? 'frostlake' : 'highlands';
      if (this.physics.frame) this.physics.frame.capture(region,()=>unit.reset(this.physics));
      else unit.reset(this.physics);
    }
  }

  private readonly solid = (collider: RAPIER.Collider) =>
    !this.physics.bodyByHandle.get(collider.handle)?.state.traits.has('Regrowable');
  private readonly opaque = (collider:RAPIER.Collider) =>
    this.solid(collider) && !solidIce(this.physics.bodyByHandle.get(collider.handle));

  private clearPath(f: Fighter, target: THREE.Vector3) {
    this.direction.subVectors(target,f.start);
    this.direction.y += .72;
    return !this.physics.world.castRay(new RAPIER.Ray(f.start,this.direction),1,true,
      undefined,undefined,undefined,f.body.body,f.ai.kind==='slug' ? this.opaque : this.solid);
  }

  private retire(unit: Fighter, player: Actor) {
    const index = this.units.indexOf(unit);
    if (index < 0) return;
    if (player.lockedTarget === unit.body) player.lockedTarget = null;
    this.physics.retireBody(unit.body);
    this.units.splice(index,1);
  }

  private syncRelay(player: Actor, requested: boolean) {
    if (requested === this.relayMounted) return;
    if (!requested) {
      for (const unit of this.relay) this.retire(unit,player);
      this.relayMounted = false;
      return;
    }
    const p = player.position;
    if (Math.abs(p.x + 26) > 24 || Math.abs(p.z + 21) > 21 || Math.abs(p.y) > 15) return;
    // Keep the same fighters after a retreat. A blocked post is omitted,
    // never credited as a kill, and never respawns on top of a player.
    this.relayMounted = true;
    for (const unit of this.relay) {
      const site = relaySpawn(this.physics,relayPosts[unit.ai.kind],p);
      if (!site) continue;
      unit.reset(this.physics,site);
      // A grass fire applies ordinary terrain heat. Only while actually
      // burning does the warden lower his shield, and frost puts it out.
      unit.body.state.traits.add('Flammable');
      this.units.push(unit);
    }
  }

  beforeStep(dt: number, player: Actor, bossSpawned: boolean, bossPending: boolean, relayActive = false) {
    // Loading a save can independently change the canal and the north bank.
    const patrolling = this.units.includes(this.patrol);
    if (this.channel?.patrolAvailable && !patrolling && (!this.physics.frame || this.physics.frame.region==='frostlake')) {
      this.patrol.reset(this.physics);
      this.units.push(this.patrol);
    } else if (!this.channel?.patrolAvailable && patrolling) this.retire(this.patrol,player);
    if (!this.physics.frame || this.physics.frame.region==='frostlake') this.syncRelay(player,relayActive);
    for (const f of this.units) {
      const {ai,body:sb,start} = f;
      if (!sb.state.destroyed && this.physics.frame && !sb.body.isEnabled()) continue;
      const south = ai.encounter==='south';
      const shore = ai.encounter==='shore';
      if (south && bossSpawned && !sb.state.destroyed) this.physics.destroyBody(sb,true);
      if (sb.state.destroyed) {
        if (player.lockedTarget === sb) player.lockedTarget = null;
        continue;
      }
      start.copy(sb.body.translation());
      const v = sb.body.linvel();
      const grounded = Math.abs(v.y) < .85 && !!this.physics.world.castRay(
        new RAPIER.Ray(start,down),f.half.y+.08,true,undefined,undefined,undefined,sb.body,this.solid);
      const speed = Math.hypot(v.x,v.z);
      // Don't erase a push, a pad launch or the release of a frozen body.
      if (!grounded || speed > Math.hypot(ai.vx,ai.vz) + 2) f.thrown = true;
      else if (speed < 1.9) f.thrown = false;
      sb.selfPropelled = !f.thrown;
      const active = !f.thrown && player.hp > 0 && player.locomotion !== 'defeated' &&
        !(south && bossPending);
      // Enter the short channel run or approach the nest directly. The
      // path along the seed stall and the road by the fan stay quiet.
      const p=player.position;
      const inRun = Math.abs(p.x-shorePatrol.x)<1.62 && p.z>7.12 && p.z<10.1;
      const nearNest = Math.hypot(p.x-shorePatrol.x,p.z-shorePatrol.z)<1.1;
      const canSee = active && (ai.encounter !== 'relay' || inRelayLane(p)) &&
        (!south || inLiveRange(p)) && (!shore || inRun || nearNest) &&
        start.distanceToSquared(player.position) < 13**2 && Math.abs(start.y-player.position.y) < 3 &&
        this.clearPath(f,player.position);
      const previous = ai.action;
      const locked=ai.locked;
      if (previous==='stumble' && ai.progress===1) sb.state.isStaggered=false;
      ai.update(dt,sb.state,start,canSee ? player.position : noTarget,active);
      if (ai.action === 'telegraph' && previous !== 'telegraph') {
        f.connected = false;
        player.sound.playWindup(ai.kind);
      } else if (ai.action==='telegraph' && ai.locked && !locked) player.sound.playLungeLock();
      if (!f.thrown && !sb.state.isStasis) sb.body.setLinvel({x:ai.vx,y:v.y,z:ai.vz},true);
      if (ai.kind === 'guard') sb.shieldYaw = ai.shieldUp ? ai.yaw : null;
      f.feet.rotation.y = ai.yaw;
    }
  }

  afterStep(dt: number, player: Actor) {
    for (const f of this.units) {
      const {ai,body:sb,start} = f;
      if (!sb.state.destroyed && this.physics.frame && !sb.body.isEnabled()) continue;
      if (sb.state.destroyed) {
        if (player.lockedTarget === sb) player.lockedTarget = null;
        f.warning.visible = false;
        continue;
      }
      const end = this.end.copy(sb.body.translation());
      if (f.thrown && Math.hypot(end.x-ai.homeX,end.z-ai.homeZ) > ENEMY_LEASH) {
        f.ejected = true;
        this.physics.destroyBody(sb,true);
        if (player.lockedTarget === sb) player.lockedTarget = null;
        continue;
      }
      const controlled = !canCombatUnitAct(sb.state);
      if ((controlled || player.hp <= 0) && ai.action!=='stumble') {
        ai.update(0,sb.state,end,player.position,false);
        if (ai.kind === 'guard') sb.shieldYaw = null;
      }
      // A perfect dodge can already have consumed the damage sweep. The
      // charge can still hit the world behind that player, once per clip.
      const contact=ai.lunging && lungeContact(this.physics,ai,sb,start,this.channel?.gate);
      if (contact==='blocked') {
        ai.collide('recover');
        sb.body.setLinvel({x:0,y:sb.body.linvel().y,z:0},true);
      } else if (contact) {
        const {target,face,speed,ice,point}=contact;
        const forward=this.direction.set(Math.sin(ai.yaw),0,Math.cos(ai.yaw));
        if (face && !ice) {
          this.physics.applyStimulusToBody(target,{
            phase:'kinetic',tier:'t2',thermalDelta:0,kineticImpulse:speed*sb.state.mass*.65,
            baseDamage:0,isPhysicalImpact:true,isBodyCollision:true,
          },forward);
        }
        ai.collide(face ? 'stumble' : 'graze');
        sb.state.isStaggered=face;
        sb.body.setLinvel({x:0,y:sb.body.linvel().y,z:0},true);
        this.physics.spawnBurst(point,ice ? 0xb6f5ff : 0xf9c579,face ? 6 : 3);
        player.sound.playCarapace(ice,face);
        if (face) {
          this.physics.callbacks.onImpact?.({kind:'land',phase:ice?'cryo':'kinetic',position:point,
            direction:forward,strength:.53,radius:.86});
          this.physics.callbacks.onFloatingNumber(point.clone().addScaledVector(down,-.89),'失衡','#ffdf78');
        }
      }
      f.warning.visible = ai.action === 'telegraph';
      f.warning.material.opacity = .21 + .58 * ai.progress;
      f.model.update(dt,ai.action,ai.progress,Math.hypot(ai.vx,ai.vz),
        controlled && ai.action!=='stumble',ai.shieldUp,ai.locked);
      f.cue?.pose(f.model.root,ai);

      if (ai.action !== 'strike' || f.connected) continue;
      if (ai.kind === 'slug') {
        // Sweep the front of the carapace through actual, solver-limited travel.
        const x = Math.sin(ai.yaw)*.39, z = Math.cos(ai.yaw)*.39;
        start.x += x; start.z += z;
        end.x += x; end.z += z;
        f.connected = player.damage.contact(start,end,true);
      } else if (ai.impact) {
        end.y -= f.half.y;
        this.physics.callbacks.onImpact?.({kind:'land',phase:'kinetic',position:end,radius:slamRadius,strength:.85});
        this.physics.spawnBurst(end,0xdba567,16);
        const p = player.position;
        if (Math.hypot(p.x-end.x,p.z-end.z) <= slamRadius && Math.abs(p.y-end.y) <= .52 && this.clearPath(f,p)) {
          start.y = end.y += .28;
          end.x = p.x; end.z = p.z;
          f.connected = player.damage.contact(start,end,true);
        }
      }
    }
  }
}
