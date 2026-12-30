import type { Object3D, Vector3 } from 'three';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import { nearestRegion, offsetOf, toLocal, toWorld, type RegionId } from './WorldRegistry';

type Point = { x: number; z: number };
type Bank = Pick<PhysicsWorld, 'bodies' | 'tethers' | 'patches' | 'ladders' | 'enemyProjectiles'> & { resume?: () => void };

function emptyBank(): Bank {
  return { bodies: [], tethers: [], patches: [], ladders: [], enemyProjectiles: [] };
}

/**
 * R47 machines, actors and save records retain their own metre coordinates.
 * The player and camera share one floating origin. Change it in the wilderness,
 * never while crossing a doorway, riding an elevator or standing on a bridge.
 * A parked actor keeps its exact handle and state but cannot participate in
 * Rapier queries, area damage, lock-on, SP rewards or target selection.
 */
export class WorldFrame {
  region: RegionId = 'frostlake';
  private active = false;
  private readonly banks = new Map<RegionId,Bank>();
  private readonly owners = new WeakMap<Object3D,RegionId>();
  private readonly hidden: Object3D[] = [];
  private readonly enabledParts = new WeakMap<SandboxBody,number[]>();
  private creating?: RegionId;

  constructor(private physics: PhysicsWorld,
    private stream: (global: Point, origin: Point) => void) {
    physics.frame = this;
  }

  get origin() { return offsetOf(this.region); }

  bind(id: RegionId, ...objects: Object3D[]) {
    for (const object of objects) this.owners.set(object,id);
  }

  /** Called by PhysicsWorld only for local actors, never streamed terrain. */
  register(sb: SandboxBody) {
    this.bind(this.creating ?? this.region,sb.mesh);
  }

  /** Capture additions at construction time, including query-only colliders. */
  capture<T>(id: RegionId, build: () => T): T {
    const previous = this.creating;
    this.creating = id;
    const added = ({child}: {child: Object3D}) => this.bind(this.creating!,child);
    const scene = this.physics.scene;
    scene.addEventListener('childadded',added);
    try {
      return build();
    } finally {
      scene.removeEventListener('childadded',added);
      this.creating = previous;
      if (this.active && !previous) this.partition(this.region);
    }
  }

  private bank(id: RegionId) {
    let bank = this.banks.get(id);
    if (!bank) this.banks.set(id,bank = emptyBank());
    return bank;
  }

  private partition(id: RegionId) {
    const p = this.physics;
    let keep = 0;
    for (const sb of p.bodies) {
      const owner = this.owners.get(sb.mesh) ?? this.region;
      if (owner === id) { p.bodies[keep++] = sb; continue; }
      this.bank(owner).bodies.push(sb);
      if (!sb.state.destroyed) {
        // A rigid-body toggle alone reaches scene queries on the NEXT
        // simulation step. Toggle the child colliders too for same-frame
        // clearance checks, preserving closed gates and retractable spans.
        const parts: number[] = [];
        for (let i=0;i<sb.body.numColliders();i++) {
          const c = sb.body.collider(i);
          if (c.isEnabled()) { parts.push(i); c.setEnabled(false); }
        }
        this.enabledParts.set(sb,parts);
        sb.body.setEnabled(false);
      }
      if (sb.stasisArrow) this.bind(owner,sb.stasisArrow);
      if (sb.stasisCage) this.bind(owner,sb.stasisCage);
    }
    p.bodies.length = keep;
  }

  /** Used for dispatch, travel and respawn before doing clearance queries. */
  enter(id: RegionId, local: Point) {
    const change = !this.active || this.region !== id;
    if (change) {
      const p = this.physics;
      const old = this.bank(this.region);
      if (this.region !== id) {
        const meadow = p.meadow.suspend(), steam = p.climate.suspendSteam();
        old.resume = () => { meadow(); steam(); };
      }
      for (const key of ['tethers','ladders','patches','enemyProjectiles'] as const) {
        for (const item of p[key]) this.bind(this.region,item.mesh);
        Object.assign(old,{[key]:p[key]});
      }
      this.partition(id);
      const next = this.bank(id);
      for (const sb of next.bodies) {
        if (!sb.state.destroyed) {
          sb.body.setEnabled(true);
          for (const i of this.enabledParts.get(sb) ?? []) sb.body.collider(i).setEnabled(true);
          this.enabledParts.delete(sb);
        }
        p.bodies.push(sb);
      }
      next.bodies.length = 0;
      next.resume?.();
      p.tethers = next.tethers;
      p.patches = next.patches;
      p.ladders = next.ladders;
      p.enemyProjectiles = next.enemyProjectiles;
      this.banks.delete(id);
      p.pendingTetherTarget = null;
      p.particles.length = 0;
      this.region = id;
      this.active = true;
    }
    this.stream(toWorld(id,local),this.origin);
    if (change) this.physics.world.updateSceneQueries();
  }

  follow(feet: Vector3, camera: Vector3, model: Vector3) {
    const point = toWorld(this.region,feet);
    const id = nearestRegion(point);
    if (id === this.region) {
      this.stream(point,this.origin);
      return false;
    }
    const local = toLocal(id,point);
    const dx = local.x-feet.x, dz = local.z-feet.z;
    for (const p of [feet,camera,model]) { p.x+=dx; p.z+=dz; }
    this.enter(id,feet);
    return true;
  }

  clamp(feet: Point) {
    const o = this.origin;
    feet.x = Math.max(-699.5-o.x,Math.min(699.5-o.x,feet.x));
    feet.z = Math.max(-599.5-o.z,Math.min(599.5-o.z,feet.z));
  }

  /** Preserve per-object LOD, weather, cutaway and quest visibility. */
  beforeDraw(extra: Object3D[] = []) {
    const hide = (o: Object3D) => {
      const owner = this.owners.get(o);
      if (o.visible && owner && owner !== this.region) {
        o.visible = false;
        this.hidden.push(o);
      }
    };
    this.physics.scene.children.forEach(hide);
    extra.forEach(hide);
  }

  afterDraw() {
    for (const o of this.hidden) o.visible = true;
    this.hidden.length = 0;
  }

  forget(sb: SandboxBody) {
    const owner = this.owners.get(sb.mesh);
    const parked = owner && this.banks.get(owner)?.bodies;
    if (!parked) return;
    const i = parked.indexOf(sb);
    if (i >= 0) parked.splice(i,1);
  }

  /** An explicit reset owns *all* banks, including suspended spells. */
  beforeReset() {
    this.afterDraw();
    for (const bank of this.banks.values()) {
      this.physics.bodies.push(...bank.bodies);
      this.physics.ladders.push(...bank.ladders);
      this.physics.patches.push(...bank.patches);
      this.physics.tethers.push(...bank.tethers);
      this.physics.enemyProjectiles.push(...bank.enemyProjectiles);
    }
    this.banks.clear();
    this.active = false;
  }
}

export function inRegion<T>(physics: PhysicsWorld, id: RegionId, build: () => T) {
  return physics.frame ? physics.frame.capture(id,build) : build();
}
