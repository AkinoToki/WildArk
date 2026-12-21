import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { canCombatUnitAct } from '../arts/ChemistryEngine';
import { inLiveRange } from '../sandbox/LiveRange';
import { meadowHeight } from '../physics/MeadowReactions';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import type { PlayerController } from '../player/PlayerController';
import { SlugRig, slugTemplate } from '../visuals/SlugRig';
import { EnemyModel } from '../visuals/EnemyModels';
import { EnemyAI, ENEMY_LEASH, SLUG_LUNGE, type EnemyKind } from './EnemyAI';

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
  readonly half: THREE.Vector3;
  body!: SandboxBody;
  ejected = false;
  thrown = false;
  connected = false;

  constructor(kind: EnemyKind, x: number, z: number) {
    this.ai = new EnemyAI(kind,x,z);
    this.model = new EnemyModel(kind);
    const slug = kind === 'slug';
    this.half = slug ? new THREE.Vector3(.52,.47,.58) : new THREE.Vector3(.57,.96,.49);
    this.feet.position.y = -this.half.y;
    const shape = slug ? new THREE.PlaneGeometry(1.16, SLUG_LUNGE).translate(0,-SLUG_LUNGE/2,0)
      : new THREE.RingGeometry(slamRadius-.16, slamRadius, 52);
    this.warning = new THREE.Mesh(shape.rotateX(-Math.PI/2), new THREE.MeshBasicMaterial({
      color: 0xff4024, transparent: true, depthWrite: false, toneMapped: false,
    }));
    this.warning.position.y = .035;
    this.feet.add(this.model.root, this.warning);
    this.mesh.add(this.feet);
  }

  reset(physics: PhysicsWorld) {
    const {ai,half,mesh} = this;
    this.ejected = this.thrown = this.connected = this.warning.visible = false;
    this.model.reset();
    ai.reset();
    this.feet.rotation.y = 0;
    mesh.quaternion.identity();
    const guard = ai.kind === 'guard';
    this.body = physics.addDynamicBox(new THREE.Vector3(ai.homeX,half.y+meadowHeight(ai.homeX,ai.homeZ),ai.homeZ),half,mesh,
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
  private readonly guard = new Fighter('guard',-24,34);
  private readonly units = [...this.riftGuards, new Fighter('slug',-13,32.5), this.guard];
  private readonly end = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();

  private slugReady?: Promise<void>;
  private guardReady?: Promise<void>;

  constructor(private readonly physics: PhysicsWorld) {}

  prepareGuard(load: () => Promise<THREE.Group>) {
    return this.guardReady ??= load().then(scene => {
      this.guard.model.installGuard(scene);
    }).catch(error => console.warn('Using the field guard fallback',error));
  }

  prepareSlugs(load: () => Promise<THREE.Group>) {
    return this.slugReady ??= load().then(scene => {
      const template = slugTemplate(scene);
      for (const unit of this.units) {
        if (unit.ai.kind === 'slug') unit.model.installSlug(new SlugRig(template));
      }
    }).catch(error => console.warn('Using the field slug fallback',error));
  }

  reset() {
    for (const unit of this.units) unit.reset(this.physics);
  }

  private readonly solid = (collider: RAPIER.Collider) =>
    !this.physics.bodyByHandle.get(collider.handle)?.state.traits.has('Regrowable');

  private clearPath(f: Fighter, target: THREE.Vector3) {
    this.direction.subVectors(target,f.start);
    this.direction.y += .72;
    return !this.physics.world.castRay(new RAPIER.Ray(f.start,this.direction),1,true,
      undefined,undefined,undefined,f.body.body,this.solid);
  }

  beforeStep(dt: number, player: Actor, bossSpawned: boolean, bossPending: boolean) {
    for (const f of this.units) {
      const {ai,body:sb,start} = f;
      const south = ai.homeZ > 0;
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
      const canSee = active && (!south || inLiveRange(player.position)) &&
        start.distanceToSquared(player.position) < 13**2 && Math.abs(start.y-player.position.y) < 3 &&
        this.clearPath(f,player.position);
      const previous = ai.action;
      ai.update(dt,sb.state,start,canSee ? player.position : noTarget,active);
      if (ai.action === 'telegraph' && previous !== 'telegraph') {
        f.connected = false;
        player.sound.playWindup(ai.kind);
      }
      if (!f.thrown && !sb.state.isStasis) sb.body.setLinvel({x:ai.vx,y:v.y,z:ai.vz},true);
      if (ai.kind === 'guard') sb.shieldYaw = ai.shieldUp ? ai.yaw : null;
      f.feet.rotation.y = ai.yaw;
    }
  }

  afterStep(dt: number, player: Actor) {
    for (const f of this.units) {
      const {ai,body:sb,start} = f;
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
      if (controlled || player.hp <= 0) {
        ai.update(0,sb.state,end,player.position,false);
        if (ai.kind === 'guard') sb.shieldYaw = null;
      }
      f.warning.visible = ai.action === 'telegraph';
      f.warning.material.opacity = .21 + .58 * ai.progress;
      f.model.update(dt,ai.action,ai.progress,Math.hypot(ai.vx,ai.vz),controlled,ai.shieldUp);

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
