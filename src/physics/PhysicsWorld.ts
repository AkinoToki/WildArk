import { LAKE_BOUNDS } from '../sandbox/LakePlan';
import { VineCord } from '../visuals/VineCord';
import { VineLadderView } from '../visuals/VineLadder';
import { FieldPlates } from '../visuals/FieldPlates';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import chemistryRulesData from '../../data/chemistry_rules.json';
import { hitsShield } from '../combat/EnemyAI';
import { tintZone06Mesh } from '../combat/Zone06EnemyVisualRegistry';
import { calculateImpactDamage, canCombatUnitAct, resolveStimulus } from '../arts/ChemistryEngine';
import type { PhaseId, SandboxEntityState, StimulusPayload, WorldTrait } from '../arts/types';
import { createArcPulse, releaseArcPulse, updateArcPulse } from '../visuals/ArcPulse';
import type { ImpactEvent } from '../core/ImpactEvent';
import { buildIceFloe } from '../visuals/IceFloe';
import { ICE_SIZE, solidFrost } from '../visuals/IceCube';
import { inMine } from './MineVolume';
import { FLOE_HALF, FLOE_DEPTH, raisedCenter, vineSite } from './IcePlacement';
import type { WeatherState } from '../core/Weather';
import { FieldClimate } from './FieldClimate';
import { MeadowReactions, meadowHeight } from './MeadowReactions';

const RULES = chemistryRulesData;

export interface SandboxBody {
  id: string;
  mesh: THREE.Object3D;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  state: SandboxEntityState;
  isDynamic: boolean;
  /** An inert, fixed collider drawn by its parent batch. */
  staticShell?: boolean;
  /** Primary collider is the streamed height field. Other parts are tree trunks. */
  streamedTerrain?: boolean;
  /** Walk up to a counter for F. Jumping onto its wall still permits climbing. */
  noGroundGrab?: boolean;
  baseColor: THREE.Color;
  // Stasis fields
  stasisStoredDir: THREE.Vector3;
  stasisStoredPower: number;
  fullyChargedUntil?: number;
  stasisArrow?: THREE.Group;
  stasisCage?: THREE.Mesh;
  fractured?: boolean;
  removedSilently?: boolean;
  /** AI propulsion isn't an externally launched kinetic projectile. */
  selfPropelled?: boolean;
  shieldYaw?: number | null;
  // Mechanical windmill helper
  isWindmill?: boolean;
  windmillAngle?: number;
  // Respawn or special flags
  isIceConstruct?: boolean;
  isIceFloe?: boolean;
  burnRemaining?: number;
  /** Heavy sleds use the ice film instead of averaging it with dry concrete. */
  iceRunner?: boolean;
  /** Optional receiver for a confirmed high-speed impact, before damage or removal. */
  onMomentumHit?: (source: SandboxBody, speed: number) => void;
  prevVel: THREE.Vector3;
  lastPadBounceTime: number;
}

export interface SurfacePatch {
  id: string;
  kind: 'ice_slide' | 'repulsion_pad' | 'burning_zone';
  position: THREE.Vector3;
  normal: THREE.Vector3;
  radius: number;
  remainingSec: number;
  mesh: THREE.Group;
  hasUpdraft: boolean;
}

export interface VineLadder {
  id: string;
  basePos: THREE.Vector3;
  normal: THREE.Vector3;
  height: number;
  mesh: VineLadderView;
}

export interface BioTether {
  id: string;
  a: SandboxBody;
  b: SandboxBody;
  restLength: number;
  mesh: VineCord;
  remainingSec: number;
}

export interface EnemyProjectile {
  id: string;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  mesh: THREE.Mesh;
  reflected: boolean;
  life: number;
  owner?: SandboxBody;
}

export interface PulseTarget {
  /** Returns true when the incoming pulse should be consumed. */
  contact(from: THREE.Vector3, to: THREE.Vector3): boolean;
}

export interface ParticleBurst {
  position: THREE.Vector3;
  color: THREE.Color;
  width: number;
  height: number;
  fresh: boolean;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
}

export interface SandboxEventCallbacks {
  onFieldGrowth?: (point: THREE.Vector3, radius:number) => void;
  onWeatherEffect?: (phase: PhaseId, point: THREE.Vector3, radius: number) => void;
  onImpact?: (event: ImpactEvent) => void;
  onReactionLog: (msg: string, phase?: PhaseId, comboId?: string) => void;
  onFloatingNumber: (worldPos: THREE.Vector3, text: string, color: string) => void;
  onSound: (kind: 'explosion' | 'shatter' | 'bounce' | 'cast' | 'reflex') => void;
  onSpRefill: (phase: PhaseId, amount: number) => void;
  onWaterRipple?: (x: number, z: number, strength: number) => void;
  onBrittleFracture?: (body: SandboxBody, stimulus: StimulusPayload, position: THREE.Vector3) => void;
}

export class PhysicsWorld {
  public frame?: import('../world/WorldFrame').WorldFrame;

  /** Includes parked actors, without exposing them to the local combat loop. */
  owns(sb: SandboxBody) { return this.bodyByHandle.get(sb.collider.handle) === sb || this.bodies.includes(sb); }

  public world!: RAPIER.World;
  public readonly scene: THREE.Scene;
  public readonly callbacks: SandboxEventCallbacks;

  public bodies: SandboxBody[] = [];
  public bodyByHandle = new Map<number, SandboxBody>();
  public patches: SurfacePatch[] = [];
  public ladders: VineLadder[] = [];
  public tethers: BioTether[] = [];
  public enemyProjectiles: EnemyProjectile[] = [];
  private readonly pulseFrom = new THREE.Vector3();
  private readonly pulseRay = new RAPIER.Ray(this.pulseFrom, new THREE.Vector3());
  public readonly isCover = (collider: RAPIER.Collider) => {
    const traits = this.bodyByHandle.get(collider.handle)?.state.traits;
    return !traits?.has('Regrowable') && !traits?.has('CombatUnit');
  };
  public particles: ParticleBurst[] = [];
  public particleLimit = 640;
  private readonly spareParticles: ParticleBurst[] = [];

  public readonly waterBounds = { ...LAKE_BOUNDS };
  public readonly meadow: MeadowReactions;
  public readonly climate: FieldClimate;
  /** Only a live gravity well supplies this optional quick-cast interaction. */
  public planGroundBrace?: (feet: THREE.Vector3, hit: ReturnType<PhysicsWorld['raycast']>, dodging: boolean) =>
    { attach(): void } | { blocked: string } | undefined;
  public pendingTetherTarget: SandboxBody | null = null;

  private iceConstructs: SandboxBody[] = [];
  private nextId = 1;
  private elapsed = 0;
  private readonly plates = new FieldPlates();

  constructor(scene: THREE.Scene, callbacks: SandboxEventCallbacks, weather?: Readonly<WeatherState>) {
    this.meadow = new MeadowReactions(this.waterBounds,weather);
    this.climate = new FieldClimate(this,weather);
    this.meadow.sheltered=(x,z)=>this.climate.shelter.top(x,z)>meadowHeight(x,z)+.15;
    this.scene = scene;
    this.callbacks = callbacks;
  }

  public async init(): Promise<void> {
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: -22.0, z: 0 });
  }

  public clearDynamicWorld(): void {
    this.frame?.beforeReset();
    this.planGroundBrace = undefined;
    for (const b of this.bodies) {
      this.scene.remove(b.mesh);
      if (b.stasisArrow) this.scene.remove(b.stasisArrow);
      if (b.stasisCage) this.scene.remove(b.stasisCage);
    }
    for (const p of this.patches) this.scene.remove(p.mesh);
    for (const l of this.ladders) l.mesh.dispose();
    for (const t of this.tethers) t.mesh.dispose();
    for (const ep of this.enemyProjectiles) releaseArcPulse(ep.mesh);

    this.bodies = [];
    this.bodyByHandle.clear();
    this.patches = [];
    this.ladders = [];
    this.tethers = [];
    this.enemyProjectiles = [];
    this.spareParticles.push(...this.particles);
    this.particles.length = 0;
    this.iceConstructs = [];
    this.meadow.reset();
    this.climate.reset();
    this.world.free();
    this.pendingTetherTarget = null;
    this.world = new RAPIER.World({ x: 0, y: -22.0, z: 0 });
  }

  /** A null mesh is a query-only part of an already batched, inert building.
   * Keep its Rapier handle for movement, climbing, ray casts and contact
   * tests, without an empty render node or per-frame chemistry/pose work. */
  public addStaticBox(
    pos: THREE.Vector3,
    halfExtents: THREE.Vector3,
    mesh: THREE.Object3D | null,
    label: string,
    traits: WorldTrait[] = [],
    rotation?: THREE.Quaternion,
    convex?: number[]
  ): SandboxBody {
    // A triangulated foundation uses triangular prisms so the exterior
    // of a concave room has no invisible deck or ceiling.
    const shape = convex ? RAPIER.ColliderDesc.convexHull(new Float32Array(convex))
      : RAPIER.ColliderDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z);
    if (!shape) throw new Error('Degenerate structural collider');
    const rbDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(pos.x, pos.y, pos.z);
    if (rotation) {
      rbDesc.setRotation({ x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w });
    }
    const body = this.world.createRigidBody(rbDesc);
    const colDesc = shape
      .setFriction(RULES.sandbox.defaultFriction)
      .setRestitution(0.08);
    const collider = this.world.createCollider(colDesc, body);

    const proxy=mesh??new THREE.Group();
    proxy.position.copy(pos);
    if (rotation) proxy.quaternion.copy(rotation);
    if (mesh) this.scene.add(mesh);
    return this.registerBody(body,collider,proxy,label,traits,false,0,5,!!mesh || traits.length>0);
  }

  /** A scripted combatant still has a real hit shape for casts, cover and lock-on. */
  public addKinematicUnit(pos: THREE.Vector3, half: THREE.Vector3, mesh: THREE.Object3D,
    label: string, hp: number): SandboxBody {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y, pos.z));
    const collider = this.world.createCollider(RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z), body);
    mesh.position.copy(pos);
    this.scene.add(mesh);
    const unit = this.registerBody(body, collider, mesh, label, ['CombatUnit'], false, 0, 5);
    unit.state.hp = unit.state.maxHp = hp;
    return unit;
  }

  public addDynamicBox(
    pos: THREE.Vector3,
    halfExtents: THREE.Vector3,
    mesh: THREE.Object3D,
    label: string,
    traits: WorldTrait[],
    mass: number,
    weightTier: number,
    friction = RULES.sandbox.defaultFriction
  ): SandboxBody {
    const rbDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y, pos.z)
      .setLinearDamping(0.22)
      .setAngularDamping(0.35);
    const body = this.world.createRigidBody(rbDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z)
      .setDensity(Math.max(0.2, mass / (8 * halfExtents.x * halfExtents.y * halfExtents.z)))
      .setFriction(friction)
      .setRestitution(0.18);
    const collider = this.world.createCollider(colDesc, body);

    mesh.position.copy(pos);
    this.scene.add(mesh);

    return this.registerBody(body, collider, mesh, label, traits, true, mass, weightTier);
  }

  public addDynamicSphere(
    pos: THREE.Vector3,
    radius: number,
    mesh: THREE.Object3D,
    label: string,
    traits: WorldTrait[],
    mass: number,
    weightTier: number,
    friction = 0.65
  ): SandboxBody {
    const rbDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y, pos.z)
      .setLinearDamping(0.18)
      .setAngularDamping(0.25);
    const body = this.world.createRigidBody(rbDesc);
    const vol = (4 / 3) * Math.PI * radius * radius * radius;
    const colDesc = RAPIER.ColliderDesc.ball(radius)
      .setDensity(Math.max(0.2, mass / vol))
      .setFriction(friction)
      .setRestitution(0.28);
    const collider = this.world.createCollider(colDesc, body);

    mesh.position.copy(pos);
    this.scene.add(mesh);

    return this.registerBody(body, collider, mesh, label, traits, true, mass, weightTier);
  }

  /** ChunkStreamer owns these inert surfaces. Resolve casts against them, but
   * never tick them as chemistry actors or serialize them as area objects. */
  public addTerrain(pos: THREE.Vector3, shape: RAPIER.ColliderDesc): SandboxBody {
    const surface=this.addWorldSurface(pos,shape,'白汀高原地表');
    surface.streamedTerrain = true;
    return surface;
  }

  /** Absolute-world scenery is managed by its streamer, never a parked
   * regional bank. This keeps a tower solid on both sides of a seam. */
  public addWorldSurface(pos:THREE.Vector3, shape:RAPIER.ColliderDesc, label:string):SandboxBody {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(pos.x, pos.y, pos.z));
    const collider = this.world.createCollider(
      shape.setFriction(RULES.sandbox.defaultFriction).setRestitution(.08), body);
    const proxy = new THREE.Group();
    proxy.position.copy(pos);
    return this.registerBody(body, collider, proxy, label, [], false, 0, 5, false, false);
  }

  private registerBody(
    body: RAPIER.RigidBody,
    collider: RAPIER.Collider,
    mesh: THREE.Object3D,
    label: string,
    traits: WorldTrait[],
    isDynamic: boolean,
    mass: number,
    weightTier: number,
    simulate = true,
    track = true
  ): SandboxBody {
    const id = `sb_${this.nextId++}`;
    let baseColor = new THREE.Color('#cbd5e1');
    if (mesh instanceof THREE.Mesh && mesh.material instanceof THREE.MeshStandardMaterial) {
      baseColor = mesh.material.color.clone();
    }

    const sb: SandboxBody = {
      id,
      mesh,
      body,
      collider,
      isDynamic,
      baseColor,
      stasisStoredDir: new THREE.Vector3(0, 0.3, -1),
      stasisStoredPower: 0,
      prevVel: new THREE.Vector3(),
      lastPadBounceTime: -10,
      state: {
        id,
        label,
        traits: new Set(traits),
        temperature: 0,
        hp: traits.includes('Armored') ? 180 : 100,
        maxHp: traits.includes('Armored') ? 180 : 100,
        mass,
        weightTier,
        isBurning: false,
        isFrozen: false,
        isScorched: traits.includes('Scorched'),
        isBound: false,
        boundTimer: 0,
        isJammed: false,
        jamTimer: 0,
        isStasis: false,
        stasisTimer: 0,
        volatileArmed: false,
        volatileTimer: 0,
        destroyed: false,
      },
    };
    if (!simulate) sb.staticShell=true;
    if (track) { this.bodies.push(sb); this.frame?.register(sb); }
    this.bodyByHandle.set(collider.handle, sb);
    return sb;
  }

  public raycast(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number
  ): {
    point: THREE.Vector3;
    normal: THREE.Vector3;
    body?: SandboxBody;
    distance: number;
  } | null {
    const ray = new RAPIER.Ray(
      { x: origin.x, y: origin.y, z: origin.z },
      { x: dir.x, y: dir.y, z: dir.z }
    );
    const hit = this.world.castRayAndGetNormal(ray, maxDist, true);
    if (!hit) return null;
    const dist = hit.timeOfImpact;
    const point = origin.clone().addScaledVector(dir, dist);
    const normal = new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z).normalize();
    const sb = this.bodyByHandle.get(hit.collider.handle);
    return { point, normal, body: sb, distance: dist };
  }

  public isInWater(pos: THREE.Vector3): boolean {
    if (this.frame && this.frame.region !== 'frostlake') return false;
    const w = this.waterBounds;
    return pos.y >= w.surfaceY - 2.2 && pos.x >= w.minX && pos.x <= w.maxX && pos.z >= w.minZ && pos.z <= w.maxZ && pos.y <= w.surfaceY + 0.35;
  }

  public reactMeadow(phase: PhaseId, point: THREE.Vector3, radius: number): number {
    const fires = this.meadow.burning.size;
    if (phase === 'cryo') radius *= this.climate.frostAt(point);
    const changed = this.meadow.react(phase,point,radius);
    if (phase === 'bio') this.callbacks.onFieldGrowth?.(point,radius);
    this.climate.surface(phase,point,radius,changed);
    if (phase === 'cryo') {
      // Aiming beside an ignited shrub must also extinguish its thermal column.
      for (const sb of this.bodies) {
        if (sb.state.destroyed || (!sb.state.isBurning && !sb.state.volatileArmed) || !sb.state.traits.has('Flammable')) continue;
        if (this.getBodyPos(sb).distanceTo(point) <= radius) {
          this.applyStimulusToBody(sb, {
            phase, tier: 't1', thermalDelta: -RULES.thermal.igniteThreshold, kineticImpulse: 0, baseDamage: 0,
          }, new THREE.Vector3(0, 1, 0));
        }
      }
    }
    if (phase === 'thermal' && changed && this.climate.rainAt(point) > .5) {
      this.callbacks.onReactionLog('雨势压住了草火，火焰不会继续蔓延',phase);
    } else if (phase === 'thermal' && changed) {
      if (this.meadow.hasUpdraft(point)) {
        this.callbacks.onReactionLog('草火顺风蔓延，跳起滑翔可乘上升气流', phase, 'thermal_updraft');
      } else {
        this.callbacks.onReactionLog('草尖着火，火势将顺风蔓延', phase);
      }
    } else if (phase === 'cryo' && this.meadow.burning.size < fires) {
      this.callbacks.onReactionLog('凝霜扑灭草火，霜带能阻断蔓延', phase);
    } else if (phase === 'bio' && changed) {
      this.callbacks.onReactionLog(this.climate.state.wet > .45 ? '湿润焦土加速复绿，吸引了萤火' : '草芽重新生长，吸引了萤火', phase, 'bio_regrow_scorched');
    } else if (phase === 'kinetic' && changed && this.climate.rainAt(point) <= .5) {
      this.callbacks.onReactionLog('冲击掀起火星，加速草火蔓延', phase);
    }
    return changed;
  }

  public pulsePadAt(position: THREE.Vector3): SurfacePatch | undefined {
    for (const patch of this.patches) {
      if (patch.kind === 'repulsion_pad' && position.distanceTo(patch.position) < patch.radius + .6) return patch;
    }
  }

  public spawnSurfacePatch(
    kind: SurfacePatch['kind'],
    pos: THREE.Vector3,
    normal: THREE.Vector3,
    radius = 2.6,
    hasUpdraft = false
  ): void {
    const group = this.plates.make(kind,radius);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal.clone().normalize());
    group.quaternion.copy(q);
    group.position.copy(pos).addScaledVector(normal, 0.05);
    this.scene.add(group);

    const duration =
      kind === 'ice_slide' ? 10.0 : kind === 'repulsion_pad' ? 12.0 : 6.5;

    this.patches.push({
      id: `patch_${this.nextId++}`,
      kind,
      position: pos.clone(),
      normal: normal.clone().normalize(),
      radius,
      remainingSec: duration,
      mesh: group,
      hasUpdraft,
    });

    if (this.patches.length > 26) {
      const oldest = this.patches.shift();
      if (oldest) this.scene.remove(oldest.mesh);
    }
  }

  private registerIce(sb: SandboxBody): void {
    sb.isIceConstruct = true;
    this.iceConstructs.push(sb);

    // The water platforms and solid cubes share the same three slots.
    while (this.iceConstructs.length > 3) {
      const oldest = this.iceConstructs.shift();
      if (oldest && !oldest.state.destroyed) {
        this.destroyBody(oldest);
      }
    }
  }

  public spawnIceFloe(center: THREE.Vector3): SandboxBody {
    const half = new THREE.Vector3(FLOE_HALF,FLOE_DEPTH/2,FLOE_HALF);
    const floe = this.addDynamicBox(center,half,buildIceFloe(),'凝霜浮冰台',
      ['MovableBody','Buoyant','Meltable','LowFriction'],3,2,RULES.sandbox.iceFriction);
    floe.isIceFloe = true;
    this.registerIce(floe);
    this.spawnBurst(center.clone().setY(FLOE_DEPTH),0x9fecff,14);
    this.callbacks.onReactionLog('水面已结冰，可以走上浮冰台', 'cryo', 'cryo_water_bridge');
    return floe;
  }

  public spawnIceCube(pos: THREE.Vector3, spawnPos=raisedCenter(pos)): SandboxBody {
    const size = ICE_SIZE;

    const sb = this.addDynamicBox(
      spawnPos,
      new THREE.Vector3(size / 2, size / 2, size / 2),
      solidFrost(),
      '凝霜冰立方',
      ['MovableBody', 'Buoyant', 'Meltable', 'LowFriction'],
      3.0,
      2,
      RULES.sandbox.iceFriction
    );
    this.registerIce(sb);

    this.spawnBurst(spawnPos, 0x38bdf8, 12);
    if (this.isInWater(spawnPos)) {
      this.callbacks.onWaterRipple?.(spawnPos.x, spawnPos.z, 1.4);
    }
    this.callbacks.onReactionLog('凝霜构筑：生成可推可浮的实心冰立方（最多3块）', 'cryo', 'cryo_construct');
    return sb;
  }

  public spawnVineLadder(hitPoint: THREE.Vector3, normal: THREE.Vector3, height = 9.5): void {
    const site=vineSite(this,hitPoint,normal,height);
    if (!site) return;
    const basePos=site.base;
    height=site.height;
    const group = new VineLadderView(height);
    const flatNormal = new THREE.Vector3(normal.x, 0, normal.z).normalize();
    const yaw = Math.atan2(flatNormal.x, flatNormal.z);
    group.position.copy(basePos);
    group.rotation.y = yaw;
    this.scene.add(group);

    this.ladders.push({
      id: `ladder_${this.nextId++}`,
      basePos,
      normal: flatNormal,
      height,
      mesh: group,
    });

    while (this.ladders.length > 3) {
      const oldest = this.ladders.shift();
      oldest?.mesh.dispose();
    }

    this.spawnBurst(hitPoint, 0x34d399, 14);
    this.callbacks.onReactionLog('生息藤梯已沿墙面生长！（靠近自动攀爬，C 键脱离）', 'bio', 'bio_vine_ladder');
  }

  public tryLinkBioTether(target: SandboxBody): void {
    if (!this.pendingTetherTarget || this.pendingTetherTarget.state.destroyed || this.pendingTetherTarget === target) {
      this.pendingTetherTarget = target;
      this.spawnBurst(this.getBodyPos(target), 0x34d399, 8);
      this.callbacks.onReactionLog(
        `生息藤索已锚定 [${target.state.label}] — 请对第二个物体施放 T2 完成弹性捆绑！`,
        'bio'
      );
      return;
    }

    const a = this.pendingTetherTarget;
    const b = target;
    this.pendingTetherTarget = null;

    const posA = this.getBodyPos(a);
    const posB = this.getBodyPos(b);
    const dist = Math.max(1.6, posA.distanceTo(posB) * 0.72);

    const rope = new VineCord();
    this.scene.add(rope);

    this.tethers.push({
      id: `tether_${this.nextId++}`,
      a,
      b,
      restLength: dist,
      mesh: rope,
      remainingSec: 18.0,
    });

    while (this.tethers.length > 2) {
      const oldest = this.tethers.shift();
      oldest?.mesh.dispose();
    }

    this.spawnBurst(posB, 0x34d399, 14);
    this.callbacks.onReactionLog(
      `弹性藤索已捆绑 [${a.state.label}] ↔ [${b.state.label}]！`,
      'bio',
      'bio_spring_tether'
    );
  }

  public applyStimulusToBody(
    sb: SandboxBody,
    stimulus: StimulusPayload,
    hitDir: THREE.Vector3
  ): void {
    if (sb.state.destroyed) return;

    // If object is currently in Stasis, hits accumulate massive directional kinetic energy!
    if (sb.isDynamic && sb.state.isStasis && (stimulus.tier === 't0' || stimulus.isExplosion || stimulus.phase === 'kinetic')) {
      const addPow = stimulus.isExplosion
        ? RULES.sandbox.stasisHitImpulse * 2.1
        : RULES.sandbox.stasisHitImpulse;
      sb.stasisStoredPower = Math.min(RULES.sandbox.stasisMaxImpulse, sb.stasisStoredPower + addPow);
      const flatDir = hitDir.clone().normalize();
      flatDir.y = Math.max(0.22, flatDir.y + 0.25);
      sb.stasisStoredDir.copy(flatDir.normalize());
      this.updateStasisVisual(sb);
      this.spawnBurst(this.getBodyPos(sb), 0xfacc15, 10);
      this.callbacks.onFloatingNumber(
        this.getBodyPos(sb).add(new THREE.Vector3(0, 1.4, 0)),
        `蓄能 ${Math.round(sb.stasisStoredPower)}`,
        '#facc15'
      );
      if (this.callbacks.onImpact) {
        this.callbacks.onImpact({ kind: 'charge', position: this.getBodyPos(sb), direction: sb.stasisStoredDir,
          phase: 'kinetic', strength: sb.stasisStoredPower / RULES.sandbox.stasisMaxImpulse, radius: 1.5 });
      } else this.callbacks.onSound('bounce');
      return;
    }

    const wasBurning = sb.state.isBurning;
    if (sb.shieldYaw !== undefined) {
      const blocked = !stimulus.isBodyCollision && sb.shieldYaw !== null && canCombatUnitAct(sb.state) &&
        hitsShield(sb.shieldYaw, hitDir);
      stimulus = { ...stimulus, shieldContact: blocked ? 'front' : 'open' };
    }
    const res = resolveStimulus(sb.state, stimulus);
    if (res.tags.includes('BRITTLE_BROKEN')) {
      sb.fractured = true;
      this.callbacks.onBrittleFracture?.(sb, stimulus, this.getBodyPos(sb));
    }
    if (res.tags.includes('SHIELD_BLOCKED')) {
      this.spawnBurst(this.getBodyPos(sb).addScaledVector(hitDir, -.6), 0xffcf73, 9);
    }

    // Visual & physics reactions
    if (res.tags.includes('MELTED') && sb.state.traits.has('Meltable')) {
      this.climate.steam(this.getBodyPos(sb),2.45);
    }
    if (res.tags.includes('STASIS_LOCKED') && sb.isDynamic) {
      this.enterStasis(sb, hitDir);
    }
    if (sb.state.isBurning && !wasBurning) {
      sb.burnRemaining = 6.5;
      if (res.tags.includes('UPDRAFT_CREATED')) {
        this.spawnSurfacePatch('burning_zone', this.getBodyPos(sb), new THREE.Vector3(0, 1, 0), 3.4, true);
      }
    }
    if (res.tags.includes('EXTINGUISHED')) {
      sb.burnRemaining = undefined;
      if (sb.state.traits.has('Regrowable')) {
        const pos = this.getBodyPos(sb);
        const patch = this.patches.findIndex(p => p.kind === 'burning_zone' && p.position.distanceTo(pos) < 0.1);
        if (patch >= 0) this.scene.remove(this.patches.splice(patch, 1)[0].mesh);
      }
    }
    if (res.tags.includes('SHATTERED')) {
      this.callbacks.onSound('shatter');
      this.callbacks.onImpact?.({ kind: 'shatter', position: this.getBodyPos(sb), direction: hitDir,
        phase: 'cryo', strength: 1, radius: 2.3 });
      this.spawnBurst(this.getBodyPos(sb), 0x38bdf8, 22);
      this.callbacks.onFloatingNumber(
        this.getBodyPos(sb).add(new THREE.Vector3(0, 1.8, 0)),
        `SHATTER ${res.damageDealt}!`,
        '#38bdf8'
      );
    } else if (res.damageDealt > 0) {
      this.callbacks.onFloatingNumber(
        this.getBodyPos(sb).add(new THREE.Vector3(0, 1.6, 0)),
        `${res.damageDealt}`,
        res.tags.includes('BURN_BURST') ? '#ff5b3a' : '#f8fafc'
      );
    }

    if (res.tags.includes('SCORCHED_REGROWN')) {
      this.spawnBurst(this.getBodyPos(sb), 0x34d399, 16);
      this.setMeshColor(sb.mesh, 0x4ade80);
    }

    if (res.tags.includes('BRITTLE_BROKEN') || sb.state.destroyed) {
      this.destroyBody(sb);
    } else if (sb.isDynamic && !sb.state.isStasis && stimulus.kineticImpulse > 0) {
      // Apply real directional knockback scaled by weight tier
      const weightDiv = 1 + sb.state.weightTier * 0.45;
      const push = hitDir
        .clone()
        .normalize()
        .multiplyScalar((stimulus.kineticImpulse * sb.state.mass) / weightDiv);
      push.y = Math.max(push.y, stimulus.phase === 'kinetic' ? 5.5 * sb.state.mass / weightDiv : 1.5);
      sb.body.applyImpulse({ x: push.x, y: push.y, z: push.z }, true);
    }

    if (res.logMessage) {
      this.callbacks.onReactionLog(res.logMessage, stimulus.phase, res.discoveredComboId);
    }
  }

  public triggerExplosion(center: THREE.Vector3, radius: number, impulseStrength: number, sourcePhase: PhaseId): void {
    if (sourcePhase === 'thermal') this.reactMeadow('thermal', center, Math.min(3.2, radius));
    if (this.callbacks.onImpact) {
      this.callbacks.onImpact({ kind: 'explosion', position: center, phase: sourcePhase, strength: 1, radius });
    } else this.callbacks.onSound('explosion');
    this.spawnBurst(center, 0xff5b3a, 14);
    this.spawnBurst(center, 0xfacc15, 7);

    for (const sb of [...this.bodies]) {
      if (sb.state.destroyed) continue;
      const bPos = this.getBodyPos(sb);
      const dist = bPos.distanceTo(center);
      if (dist > radius) continue;

      const falloff = Math.max(0.25, 1 - dist / radius);
      const dir = bPos.clone().sub(center);
      if (dir.lengthSq() < 0.01) dir.set(0, 1, 0);
      dir.normalize();
      dir.y = Math.max(0.45, dir.y);
      dir.normalize();

      this.applyStimulusToBody(
        sb,
        {
          phase: sourcePhase,
          tier: 't2',
          thermalDelta: 85 * falloff,
          kineticImpulse: impulseStrength * falloff,
          baseDamage: Math.round(48 * falloff),
          isExplosion: true,
        },
        dir
      );
    }
  }

  private enterStasis(sb: SandboxBody, initialDir: THREE.Vector3): void {
    sb.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    sb.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    sb.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    sb.fullyChargedUntil = undefined;
    sb.stasisStoredPower = 8;
    sb.stasisStoredDir.copy(initialDir.clone().normalize());
    sb.stasisStoredDir.y = Math.max(0.25, sb.stasisStoredDir.y);
    sb.stasisStoredDir.normalize();

    if (!sb.stasisCage) {
      const cage = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1.35, 1),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, wireframe: true, transparent: true, opacity: 0.85 })
      );
      this.scene.add(cage);
      sb.stasisCage = cage;
    }
    if (!sb.stasisArrow) {
      const arrow = new THREE.Group();
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 1.8, 8),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      shaft.rotation.x = Math.PI / 2;
      shaft.position.z = 0.9;
      const head = new THREE.Mesh(
        new THREE.ConeGeometry(0.32, 0.65, 8),
        new THREE.MeshBasicMaterial({ color: 0xff5b3a })
      );
      head.rotation.x = Math.PI / 2;
      head.position.z = 2.05;
      arrow.add(shaft, head);
      this.scene.add(arrow);
      sb.stasisArrow = arrow;
    }
    this.updateStasisVisual(sb);
  }

  private updateStasisVisual(sb: SandboxBody): void {
    const pos = this.getBodyPos(sb);
    if (sb.stasisCage) {
      sb.stasisCage.position.copy(pos);
      const compression = 1 - THREE.MathUtils.smoothstep(sb.state.stasisTimer, 0, .32);
      sb.stasisCage.rotation.y = this.elapsed * (1.8 + 2 * sb.stasisStoredPower / RULES.sandbox.stasisMaxImpulse);
      sb.stasisCage.scale.setScalar(1 - .28 * compression);
    }
    if (sb.stasisArrow) {
      sb.stasisArrow.position.copy(pos);
      const target = pos.clone().add(sb.stasisStoredDir);
      sb.stasisArrow.lookAt(target);
      const scaleLen = 0.6 + (sb.stasisStoredPower / RULES.sandbox.stasisMaxImpulse) * 2.0;
      sb.stasisArrow.scale.set(1, 1, scaleLen);
      const ratio = sb.stasisStoredPower / RULES.sandbox.stasisMaxImpulse;
      const shaftColor = ratio > 0.65 ? 0xff3b30 : ratio > 0.35 ? 0xf97316 : 0xfacc15;
      const shaft = sb.stasisArrow.children[0] as THREE.Mesh;
      (shaft.material as THREE.MeshBasicMaterial).color.setHex(shaftColor);
    }
  }

  /** Only a released, fully charged body in flight counts as kinetic fuel. */
  isChargedLaunch(sb: SandboxBody): boolean {
    return !sb.state.isStasis && (sb.fullyChargedUntil ?? 0) > this.elapsed;
  }

  private releaseStasis(sb: SandboxBody): void {
    sb.state.isStasis = false;
    sb.state.stasisTimer = 0;
    if (sb.stasisCage) {
      this.scene.remove(sb.stasisCage);
      sb.stasisCage = undefined;
    }
    if (sb.stasisArrow) {
      this.scene.remove(sb.stasisArrow);
      sb.stasisArrow = undefined;
    }
    if (!sb.isDynamic || sb.state.destroyed) return;
    sb.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    if (sb.stasisStoredPower >= RULES.sandbox.stasisMaxImpulse) sb.fullyChargedUntil = this.elapsed + 2.5;
    const impulse = sb.stasisStoredDir
      .clone()
      .multiplyScalar(sb.stasisStoredPower * Math.max(1.2, sb.state.mass * 0.72));
    sb.body.applyImpulse({ x: impulse.x, y: impulse.y, z: impulse.z }, true);
    this.spawnBurst(this.getBodyPos(sb), 0xfacc15, 20);
    if (this.callbacks.onImpact) {
      this.callbacks.onImpact({ kind: 'release', phase: 'kinetic', position: this.getBodyPos(sb),
        strength: sb.stasisStoredPower / RULES.sandbox.stasisMaxImpulse, direction: sb.stasisStoredDir, radius: 3.6 });
    } else this.callbacks.onSound('explosion');
  }

  public spawnEnemyProjectile(origin: THREE.Vector3, velocity: THREE.Vector3,
    source?: { owner: SandboxBody; style: 'arc' | 'astra' }): void {
    const mesh = createArcPulse(source?.style === 'astra');
    updateArcPulse(mesh, velocity, false, 0);
    mesh.position.copy(origin);
    this.scene.add(mesh);
    this.enemyProjectiles.push({
      id: `ep_${this.nextId++}`,
      owner: source?.owner,
      position: origin.clone(),
      velocity: velocity.clone(),
      mesh,
      reflected: false,
      life: 6.0,
    });
  }

  // ArtsVfx already draws these as instances. Recycle only trajectory data,
  // rather than allocating a hidden mesh, material and geometry per fleck.
  private particle(color: number, width: number, height: number, life: number, gravity: number): ParticleBurst {
    const pt = this.spareParticles.pop() ?? {
      position: new THREE.Vector3(), velocity: new THREE.Vector3(), color: new THREE.Color(),
      width, height, life, gravity, maxLife: life, fresh: true,
    };
    pt.fresh = true;
    pt.color.setHex(color);
    pt.width = width;
    pt.height = height;
    pt.gravity = gravity;
    pt.maxLife = pt.life = life;
    this.particles.push(pt);
    return pt;
  }

  public spawnBurst(pos: THREE.Vector3, colorHex: number, count: number): void {
    for (let i = 0; i < count && this.particles.length < this.particleLimit; i++) {
      const size = .12 + Math.random() * .16;
      const pt = this.particle(colorHex, size, size, .4 + Math.random() * .45, 16);
      pt.position.copy(pos);
      pt.velocity.set((Math.random() - .5) * 9, 2 + Math.random() * 7, (Math.random() - .5) * 9);
    }
  }

  public destroyBody(sb: SandboxBody, silent = false): void {
    if (sb.state.destroyed && !this.bodyByHandle.has(sb.collider.handle)) return;
    sb.state.destroyed = true;
    sb.removedSilently = silent;
    const pos = this.getBodyPos(sb);
    if (!silent && sb.fractured) {
      // Let the newly opened gap read through a few chips of slate.
      this.spawnBurst(pos,0xb5a390,6);
      this.spawnBurst(pos,sb.state.isFrozen ? 0x9eedff : 0xffc36a,3);
    } else if (!silent) this.spawnBurst(pos, sb.state.traits.has('Meltable') ? 0x7dd3fc : 0xf97316, 18);

    if (!silent && sb.state.traits.has('CombatUnit')) {
      // Defeated targets refill SP across phases!
      this.callbacks.onSpRefill('thermal', 20);
      this.callbacks.onSpRefill('cryo', 20);
      this.callbacks.onSpRefill('kinetic', 20);
      this.callbacks.onSpRefill('bio', 20);
      this.callbacks.onReactionLog(`击败 ${sb.state.label}！回收纯化源石微粒（全相 SP +20）`);
    }

    if (this.pendingTetherTarget === sb) {
      this.pendingTetherTarget = null;
    }

    if (sb.isIceConstruct) {
      const slot = this.iceConstructs.indexOf(sb);
      if (slot >= 0) this.iceConstructs.splice(slot,1);
      const index = this.bodies.indexOf(sb);
      if (index >= 0) this.bodies.splice(index,1);
    }
    this.scene.remove(sb.mesh);
    if (sb.stasisArrow) this.scene.remove(sb.stasisArrow);
    if (sb.stasisCage) this.scene.remove(sb.stasisCage);
    this.frame?.forget(sb);
    for (let i = 0; i < sb.body.numColliders(); ++i) {
      this.bodyByHandle.delete(sb.body.collider(i).handle);
    }
    try {
      this.world.removeRigidBody(sb.body);
    } catch {
      // Already removed
    }
  }

  /** Forget a temporary spawn and only its own links/shots, without combat rewards.
   * destroyBody normally leaves a tombstone for persistent world objectives. */
  public retireBody(sb: SandboxBody): void {
    if (this.bodyByHandle.get(sb.collider.handle) === sb) this.destroyBody(sb, true);
    sb.onMomentumHit = undefined;
    const index = this.bodies.indexOf(sb);
    if (index >= 0) this.bodies.splice(index, 1);
    if (this.pendingTetherTarget === sb) this.pendingTetherTarget = null;
    for (let i = this.tethers.length - 1; i >= 0; i--) {
      const link = this.tethers[i];
      if (link.a !== sb && link.b !== sb) continue;
      link.mesh.dispose();
      this.tethers.splice(i, 1);
    }
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const shot = this.enemyProjectiles[i];
      if (shot.owner !== sb) continue;
      releaseArcPulse(shot.mesh);
      this.enemyProjectiles.splice(i, 1);
    }
  }

  public getBodyPos(sb: SandboxBody): THREE.Vector3 {
    const t = sb.body.translation();
    return new THREE.Vector3(t.x, t.y, t.z);
  }

  private setMeshColor(obj: THREE.Object3D, hex: number, restore = false): void {
    obj.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || tintZone06Mesh(child, restore ? undefined : hex)) return;
      if (child.material instanceof THREE.MeshStandardMaterial) {
        child.material.color.setHex(hex);
      }
    });
  }

  public step(dt: number, player?: PulseTarget): void {
    this.elapsed += dt;
    this.plates.clock.value = this.elapsed;
    const clampedDt = Math.min(dt, 0.05);
    this.climate.step(clampedDt);
    this.world.timestep = clampedDt;
    const transferHeat = this.meadow.step(clampedDt);

    // 1. Apply Bio-Tether SpringJoint forces
    for (let i = this.tethers.length - 1; i >= 0; i--) {
      const t = this.tethers[i];
      t.remainingSec -= clampedDt;
      if (t.remainingSec <= 0 || t.a.state.destroyed || t.b.state.destroyed) {
        t.mesh.dispose();
        this.tethers.splice(i, 1);
        continue;
      }
      const posA = this.getBodyPos(t.a);
      const posB = this.getBodyPos(t.b);
      const delta = posB.clone().sub(posA);
      const dist = delta.length();
      if (dist > 0.05) {
        const dir = delta.clone().divideScalar(dist);
        const stretch = dist - t.restLength;
        if (stretch > 0) {
          const k = RULES.sandbox.tetherStiffness;
          const forceMag = Math.min(85, stretch * k);
          const f = dir.multiplyScalar(forceMag * clampedDt);
          if (t.a.isDynamic && !t.a.state.isStasis) {
            t.a.body.applyImpulse({ x: f.x, y: f.y, z: f.z }, true);
          }
          if (t.b.isDynamic && !t.b.state.isStasis) {
            t.b.body.applyImpulse({ x: -f.x, y: -f.y, z: -f.z }, true);
          }
        }
      }
    }

    // 2. Per-body physics forces (buoyancy, ice friction, repulsion pads, volatile timers, stasis)
    for (const sb of [...this.bodies]) {
      if (sb.state.destroyed || sb.staticShell) continue;
      const pos = this.getBodyPos(sb);

      // Terrain heat uses the ordinary chemistry rules, with no knockback or
      // second area cast. A single spark cannot recursively seed new fronts.
      if (transferHeat && !sb.state.isBurning && !sb.state.volatileArmed && !this.isInWater(pos)
        && (sb.state.traits.has('Flammable') || sb.state.traits.has('Meltable')) && this.meadow.touchesFire(pos)) {
        this.applyStimulusToBody(sb, {
          phase: 'thermal', tier: 't1', thermalDelta: RULES.thermal.igniteThreshold, kineticImpulse: 0, baseDamage: 0,
        }, new THREE.Vector3(0, 1, 0));
        if (sb.state.destroyed) continue;
      }

      // Volatile crystal detonation countdown
      if (sb.state.volatileArmed) {
        sb.state.volatileTimer -= clampedDt;
        const pulse = Math.sin(this.elapsed * 32) > 0 ? 0xffffff : 0xff2a00;
        this.setMeshColor(sb.mesh, pulse);
        if (sb.state.volatileTimer <= 0) {
          sb.state.volatileArmed = false;
          this.destroyBody(sb);
          this.triggerExplosion(pos, 6.2, 34, 'thermal');
          continue;
        }
      }

      // Stasis countdown
      if (sb.state.isStasis) {
        sb.state.stasisTimer -= clampedDt;
        this.updateStasisVisual(sb);
        if (sb.state.stasisTimer <= 0) {
          // Only movable bodies enter the stored-impulse mode. A fixed turret or
          // kinematic actor must keep its body type when the timer expires.
          if (sb.isDynamic) this.releaseStasis(sb);
          else sb.state.isStasis = false;
        }
      }

      // Mechanical windmill rotation
      if (sb.isWindmill) {
        if (sb.state.isJammed) {
          sb.state.jamTimer -= clampedDt;
          if (sb.state.jamTimer <= 0) sb.state.isJammed = false;
        } else {
          const speed = sb.state.temperature <= -30 ? 0.35 : 1.65;
          sb.windmillAngle = (sb.windmillAngle ?? 0) + speed * clampedDt;
          const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), sb.windmillAngle);
          sb.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
        }
      }

      // Bound timer
      if (sb.state.isBound) {
        sb.state.boundTimer -= clampedDt;
        if (sb.state.boundTimer <= 0) sb.state.isBound = false;
        if (sb.isDynamic && !sb.state.isStasis) {
          const v = sb.body.linvel();
          sb.body.setLinvel({ x: v.x * 0.7, y: v.y, z: v.z * 0.7 }, true);
        }
      }

      // Burning particle trail & scorch
      if (sb.state.isBurning) {
        if (Math.random() < 0.25) this.spawnBurst(pos.clone().add(new THREE.Vector3(0, 0.5, 0)), 0xff6b35, 1);
        if (sb.burnRemaining !== undefined) {
          sb.burnRemaining -= clampedDt * (this.climate.rainAt(pos) > .5 ? 3 : 1);
        }
        if (sb.burnRemaining !== undefined && (sb.burnRemaining <= 0 || this.isInWater(pos))) {
          sb.burnRemaining = undefined;
          sb.state.isBurning = false;
          sb.state.temperature = 0;
          if (sb.state.traits.has('Regrowable')) {
            sb.state.isScorched = true;
            sb.state.traits.delete('Flammable');
            this.setMeshColor(sb.mesh, 0x383532);
          }
        }
      }

      // Frozen tint vs base color
      if (sb.state.isFrozen) {
        this.setMeshColor(sb.mesh, 0x38bdf8);
      } else if (sb.state.isBound) {
        // The wrapping shoots convey the hold. Keep painted armour and
        // danger markings legible behind the green instead of flooding them.
        this.setMeshColor(sb.mesh, sb.state.traits.has('CombatUnit') ? 0xb6e3cf : 0x34d399);
      } else if (!sb.state.volatileArmed && !sb.state.isScorched && sb.state.traits.has('CombatUnit')) {
        this.setMeshColor(sb.mesh, sb.baseColor.getHex(), true);
      }

      if (sb.isDynamic && !sb.state.isStasis) {
        // Water buoyancy or drowning
        if (this.isInWater(pos)) {
          const curSpeed = sb.prevVel.length();
          if (curSpeed > 1.2 && Math.random() < 0.16) {
            this.callbacks.onWaterRipple?.(pos.x, pos.z, Math.min(1.5, curSpeed * 0.18));
          }
          if (sb.state.traits.has('Buoyant')) {
            const submerge = Math.min(1.5, this.waterBounds.surfaceY + 0.65 - pos.y);
            if (submerge > 0) {
              sb.body.applyImpulse({ x: 0, y: submerge * sb.state.mass * 29 * clampedDt, z: 0 }, true);
              const v = sb.body.linvel();
              sb.body.setLinvel({ x: v.x * 0.94, y: v.y * 0.86, z: v.z * 0.94 }, true);
            }
          } else if (sb.state.traits.has('CombatUnit') && pos.y < this.waterBounds.surfaceY - 0.45) {
            this.callbacks.onReactionLog(
              `地形杀！${sb.state.label} 坠入寒湖失效`,
              'cryo',
              'water_drown_kill'
            );
            this.destroyBody(sb);
            continue;
          }
        }

        // Check Surface Patches (Ice friction & Repulsion pads)
        let onIce = sb.state.traits.has('LowFriction');
        for (const patch of this.patches) {
          const dist = pos.distanceTo(patch.position);
          if (dist <= patch.radius + 0.85) {
            if (patch.kind === 'ice_slide') {
              onIce = true;
            } else if (patch.kind === 'repulsion_pad' && this.elapsed - sb.lastPadBounceTime > 0.35) {
              sb.lastPadBounceTime = this.elapsed;
              const launch = patch.normal.clone().multiplyScalar(RULES.sandbox.repulsionLaunchSpeed * 0.85 * this.climate.padScale);
              sb.body.setLinvel({ x: launch.x, y: launch.y, z: launch.z }, true);
              this.callbacks.onSound('bounce');
              this.spawnBurst(pos, 0xfacc15, 10);
              this.callbacks.onReactionLog(`斥力弹板弹飞了 ${sb.state.label}！`, 'kinetic', 'repulsion_launch_obj');
            }
          }
        }
        sb.collider.setFriction(onIce ? RULES.sandbox.iceFriction : RULES.sandbox.defaultFriction);

        if (sb.iceRunner) {
          sb.collider.setFrictionCombineRule(onIce ? RAPIER.CoefficientCombineRule.Min : RAPIER.CoefficientCombineRule.Average);
        }

        // Save velocity pre-step for impact damage detection
        const lv = sb.body.linvel();
        sb.prevVel.set(lv.x, lv.y, lv.z);
      }
    }

    // 3. Step Rapier physics
    this.world.step();

    // 4. Sync Three.js transforms & detect high-speed physical collisions (Golf / Bowling / Brittle smash!)
    for (const sb of [...this.bodies]) {
      if (sb.state.destroyed || sb.staticShell) continue;
      const t = sb.body.translation();
      const r = sb.body.rotation();
      sb.mesh.position.set(t.x, t.y, t.z);
      sb.mesh.quaternion.set(r.x, r.y, r.z, r.w);

      // A sharp loss of downward speed at a real support, never during free fall.
      if (this.callbacks.onImpact && sb.isDynamic && !sb.state.isStasis && sb.prevVel.y < -7 &&
          sb.body.linvel().y > sb.prevVel.y * .25) {
        const hit = this.world.castRayAndGetNormal(new RAPIER.Ray(t, { x: 0, y: -1, z: 0 }),
          2.2, false, undefined, undefined, sb.collider);
        if (hit && hit.normal.y > .65) {
          const strength = Math.min(1, -sb.prevVel.y * Math.sqrt(sb.state.mass) / 30);
          this.callbacks.onImpact({ kind: 'land', phase: 'kinetic', strength, radius: 1.25 + 3.8 * strength,
            position: new THREE.Vector3(t.x, t.y - hit.timeOfImpact, t.z) });
        }
      }

      // High-speed movable object colliding with CombatUnit or BrittleRock
      if (sb.isDynamic && !sb.selfPropelled && !sb.state.isStasis && sb.prevVel.length() >= RULES.damage.impactMinSpeed) {
        const curPos = new THREE.Vector3(t.x, t.y, t.z);
        for (const other of [...this.bodies]) {
          if (other === sb || other.state.destroyed) continue;
          if (!other.state.traits.has('CombatUnit') && !other.state.traits.has('BrittleRock')) continue;
          const oPos = this.getBodyPos(other);
          const dist = curPos.distanceTo(oPos);
          const rock = other.state.traits.has('BrittleRock');
          if (rock || other.onMomentumHit || dist < 2.25) {
            // A wide wall can be hit at either edge. Its centre distance cannot
            // prove contact. Also exclude glancing misses on moving enemies.
            if (rock || other.onMomentumHit || other.selfPropelled !== undefined || (!other.isDynamic && other.body.isKinematic())) {
              let impact = false;
              this.world.contactPair(sb.collider, other.collider, (manifold, flipped) => {
                if (!manifold.numSolverContacts()) return;
                // Reject tangents and positive-gap predictions. CCD can report an
                // overlap one step before the contact impulse becomes available.
                const normal = manifold.normal();
                const sign = flipped ? -1 : 1;
                const approach = sb.prevVel.dot(normal) * sign;
                const retreat = other.state.isStasis ? 0 : other.prevVel.dot(normal) * sign;
                if (approach < RULES.damage.impactMinSpeed || approach <= retreat) return;
                for (let i = 0; i < manifold.numContacts(); ++i) {
                  if (manifold.contactDist(i) <= 0 || manifold.contactImpulse(i) > 0) impact = true;
                }
              });
              if (!impact) continue;
              other.onMomentumHit?.(sb, sb.prevVel.length());
            }
            const speed = sb.prevVel.length();
            if (other.state.traits.has('BrittleRock')) {
              this.applyStimulusToBody(
                other,
                {
                  phase: 'kinetic',
                  tier: 't2',
                  thermalDelta: 0,
                  kineticImpulse: speed * sb.state.mass * 0.65,
                  baseDamage: 0,
                  isPhysicalImpact: true,
                },
                sb.prevVel.clone().normalize()
              );
            } else {
              const dmg = calculateImpactDamage(sb.state.mass, speed, 28);
              if (dmg > 0) {
                this.applyStimulusToBody(
                  other,
                  {
                    phase: 'kinetic',
                    tier: 't0',
                    thermalDelta: 0,
                    isBodyCollision: true,
                    kineticImpulse: speed * 1.4,
                    baseDamage: dmg,
                    isPhysicalImpact: true,
                  },
                  sb.prevVel.clone().normalize()
                );
                this.callbacks.onReactionLog(
                  `重物动能砸伤！${sb.state.label} 撞击 ${other.state.label}（${dmg} 伤害）`,
                  'kinetic',
                  'physics_impact_smash'
                );
                sb.prevVel.multiplyScalar(0.35);
              }
            }
          }
        }
      }
    }

    // 5. Update Surface Patches (decay & updraft particles)
    for (let i = this.patches.length - 1; i >= 0; i--) {
      const p = this.patches[i];
      p.remainingSec -= clampedDt * (p.kind === 'burning_zone' && this.climate.rainAt(p.position) > .5 ? 3 : 1);
      if (p.hasUpdraft && this.particles.length < this.particleLimit && Math.random() < 24 * clampedDt) {
        const rx = (Math.random() - 0.5) * p.radius * 1.5;
        const rz = (Math.random() - 0.5) * p.radius * 1.5;
        const ribbon = this.particle(0xffb38a, .08, .9, 1.1, -2);
        ribbon.position.set(p.position.x + rx, p.position.y + .4, p.position.z + rz);
        ribbon.velocity.set(.7, 8.5, -.45);
      }
      if (p.remainingSec <= 0) {
        this.scene.remove(p.mesh);
        this.patches.splice(i, 1);
      }
    }

    // 6. Update Enemy Projectiles (including Repulsion Pad deflection!)
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const ep = this.enemyProjectiles[i];
      if (ep.owner?.state.destroyed) {
        releaseArcPulse(ep.mesh);
        this.enemyProjectiles.splice(i, 1);
        continue;
      }
      this.pulseFrom.copy(ep.position);
      ep.life -= clampedDt;
      ep.position.addScaledVector(ep.velocity, clampedDt);
      ep.mesh.position.copy(ep.position);

      // Check reflection off any repulsion pad!
      if (!ep.reflected) {
        const patch = this.pulsePadAt(ep.position);
        if (patch) {
          ep.reflected = true;
          ep.velocity.reflect(patch.normal).multiplyScalar(RULES.sandbox.projectileReflectMultiplier);
          if (this.callbacks.onImpact) {
            this.callbacks.onImpact({ kind: 'reflect', phase: 'kinetic', position: ep.position,
              direction: ep.velocity, strength: .85, radius: 1.8 });
          } else this.callbacks.onSound('bounce');
          this.spawnBurst(ep.position, 0xfacc15, 12);
          this.callbacks.onReactionLog('斥力弹板弹反敌方炮弹！', 'kinetic', 'repulsion_reflect_bullet');
        }
        if (!ep.reflected && ep.life > 0) {
          // Solid terrain and props provide cover. Grass is an arts target only.
          this.pulseRay.dir = ep.velocity;
          const cover = this.world.castRay(this.pulseRay, clampedDt, true,
            undefined, undefined, undefined, undefined, this.isCover);
          if (cover || player?.contact(this.pulseFrom, ep.position)) ep.life = 0;
        }
      } else {
        // Reflected bullet damages combat units!
        for (const sb of [...this.bodies]) {
          if (sb.state.destroyed || !sb.state.traits.has('CombatUnit')) continue;
          if (ep.position.distanceTo(this.getBodyPos(sb)) < 1.8) {
            this.applyStimulusToBody(
              sb,
              {
                phase: 'kinetic',
                tier: 't2',
                thermalDelta: 0,
                kineticImpulse: 22,
                baseDamage: 65,
                isPhysicalImpact: true,
              },
              ep.velocity.clone().normalize()
            );
            this.callbacks.onImpact?.({ kind: 'returnHit', phase: 'kinetic', position: ep.position,
              direction: ep.velocity, strength: 1, radius: 2.5 });
            ep.life = 0;
            break;
          }
        }
      }

      if (ep.life <= 0 || (ep.position.y < -2 && !inMine(ep.position))) {
        releaseArcPulse(ep.mesh);
        this.enemyProjectiles.splice(i, 1);
      } else {
        updateArcPulse(ep.mesh, ep.velocity, ep.reflected, clampedDt);
      }
    }

    // Deform after Rapier sync. The visible endpoints include this tick's
    // impulses while spring forces above depend only on the two rigid bodies.
    for (const ladder of this.ladders) ladder.mesh.advance(clampedDt);
    for (const {a,b,mesh,restLength} of this.tethers) {
      if (a.state.destroyed || b.state.destroyed) { mesh.visible = false; continue; }
      const start = a.mesh.position, end = b.mesh.position;
      mesh.follow(start,end,Math.max(0,restLength-start.distanceTo(end)),this.elapsed,
        Math.min(1,mesh.growth+3.4*clampedDt));
    }

    // 7. Update Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= clampedDt;
      pt.velocity.y -= pt.gravity * clampedDt;
      pt.position.addScaledVector(pt.velocity, clampedDt);
      if (pt.life <= 0) {
        this.spareParticles.push(pt);
        const last = this.particles.pop()!;
        if (i < this.particles.length) this.particles[i] = last;
      }
    }
  }
}
