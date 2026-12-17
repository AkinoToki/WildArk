import * as THREE from 'three';
import type { SandboxBody, PhysicsWorld } from '../physics/PhysicsWorld';
import type { PlayerController } from '../player/PlayerController';
import { SingularityVfx } from '../visuals/SingularityVfx';
import { WellMarker } from '../visuals/WellMarker';
import { majorRange, WellCounters } from './WellCounters';
import { canOverload, crossesCore, pullDelta } from './Singularity';

type Target = Pick<PlayerController, 'position' | 'velocity' | 'damage' | 'locomotion' | 'sound'>;
type WellKind = 'major' | 'minor';
const burstRadius = 2.8;

class Well {
  readonly view = new SingularityVfx();
  readonly marker = new WellMarker();
  readonly center = this.view.root.position;
  age = 0;
  duration = 0;
  collapse = 0;
  major = false;
  lastWave = 0;
  active = false;

  get radius() { return this.major ? 1.55 : .58; }
  get pullRange() { return this.major ? majorRange : 9; }
  get live() { return this.active && this.age >= 0 && !this.collapse; }

  spawn(scene: THREE.Scene, x: number, z: number, major: boolean, delay: number) {
    this.active = true;
    this.major = major;
    this.duration = major ? 7 : 2.5;
    this.collapse = this.lastWave = 0;
    this.age = -delay;
    this.center.set(x, major ? 1.55 : .87, z);
    this.marker.root.position.set(x, .085, z);
    this.marker.root.visible = this.view.root.visible = false;
    scene.add(this.view.root, this.marker.root);
  }

  stop() {
    this.active = false;
    this.collapse = 0;
    this.view.root.removeFromParent();
    this.marker.root.removeFromParent();
  }
}

/** At most three wells, with a single sweep of the world's movable bodies.
 * Snapshot positions before Rapier steps. Resolve fuel before damage so a
 * last-frame overload can cancel an otherwise lethal blast. */
export class AstraGravity {
  private readonly wells: Well[] = [];
  private readonly starts = new Map<SandboxBody, THREE.Vector3>();
  private readonly impulse = new THREE.Vector3();
  private readonly hit = new THREE.Vector3();

  private readonly counters: WellCounters;
  private poiseDamage = 0;
  // Persist across interrupted wells, but never keep retired crystals alive.
  private drawn = new WeakSet<SandboxBody>();

  constructor(private readonly physics: PhysicsWorld,
    private readonly onMark?: (point: THREE.Vector3, radius: number) => void) {
    this.counters = new WellCounters(physics);
  }

  takePoiseDamage() {
    const amount = this.poiseDamage;
    this.poiseDamage = 0;
    return amount;
  }

  // The light can follow only resolved wells. A warning marker has no spill.
  lightSource(observer: THREE.Vector3) {
    let closest: Well | undefined;
    for (const w of this.wells) {
      if (w.active && w.collapse) return w;
      if (w.live && (!closest || observer.distanceToSquared(w.center) <
          observer.distanceToSquared(closest.center))) closest = w;
    }
    return closest;
  }

  get kind(): WellKind | null {
    const well = this.wells.find(w => w.active && !w.collapse);
    return well ? well.major ? 'major' : 'minor' : null;
  }
  get overloading() { return this.wells.some(w => w.collapse > 0); }

  spawn(kind: 'well' | 'horizon' | 'rain', target: THREE.Vector3) {
    this.clear();
    const count = kind === 'rain' ? 3 : 1;
    for (let i = 0; i < count; i++) {
      const well = this.wells[i] ??= new Well();
      const major = kind === 'horizon';
      const dx = [0, -3.6, 3.6][i];
      // Keep both flanks ahead of the landing lane and away from the fresh
      // southern crystal. A player can still lure a strike onto a moved geode.
      const dz = i === 0 ? 0 : -4.4;
      well.spawn(this.physics.scene, target.x + dx, Math.max(16, target.z + dz),
        major, major ? 0 : 1.1 + i * .6);
      if (major) this.counters.start(well.center);
    }
  }

  reset() {
    this.clear();
    this.drawn = new WeakSet<SandboxBody>();
  }

  wasDrawn(body: SandboxBody) { return this.drawn.has(body); }

  clear(keepCollapse = false) {
    for (const well of this.wells) if (well.active && !(keepCollapse && well.collapse)) well.stop();
    this.starts.clear();
    this.counters.stop();
    this.poiseDamage = 0;
  }

  beforeStep(dt: number, player: Target) {
    if (!this.wells.some(w => w.live)) return;
    for (const body of this.physics.bodies) {
      if (!body.isDynamic || body.state.destroyed) continue;
      const point = body.body.translation();
      // Keep the ferry mechanisms and their cargo out of the field.
      if (point.z < 16) {
        this.starts.delete(body);
        continue;
      }
      let from = this.starts.get(body);
      if (!from) this.starts.set(body, from = new THREE.Vector3());
      from.copy(point);
      if (body.state.isStasis) continue;
      for (const w of this.wells) {
        if (!w.live) continue;
        pullDelta(w.center, point, w.pullRange, w.major ? 44 : 32, dt, this.impulse);
        if (this.impulse.lengthSq() > 0) {
          this.drawn.add(body);
          body.body.applyImpulse(this.impulse.multiplyScalar(body.body.mass()), true);
        }
      }
    }

    // The player moves with a capsule controller, not a dynamic rigid body.
    // Feed its existing velocity solver so walls, dodge and steering still work.
    if (player.locomotion === 'rolling' || player.locomotion === 'dodging') {
      this.counters.release();
      return;
    }
    this.hit.copy(player.position).y += .95;
    for (const w of this.wells) {
      if (!w.live) continue;
      pullDelta(w.center, this.hit, w.pullRange, w.major ? 50 : 27, dt, this.impulse);
      if (w.major) this.counters.resist(player.position, this.impulse, w.age);
      player.velocity.x += this.impulse.x;
      player.velocity.z += this.impulse.z;
    }
  }

  private consumeFuel() {
    for (const [body, from] of this.starts) {
      if (!canOverload(body.state, this.physics.isChargedLaunch(body))) continue;
      const to = body.body.translation();
      for (const w of this.wells) {
        if (!w.live || !crossesCore(w.center, w.radius, from, to)) continue;
        this.physics.destroyBody(body);
        w.collapse = Number.EPSILON;
        this.onMark?.(w.center, w.major ? 3.2 : 2.2);
        this.clear(true);
        return true;
      }
    }
    return false;
  }

  afterStep(dt: number, player: Target, highEffects: boolean) {
    const overloaded = this.consumeFuel();
    for (const w of this.wells) {
      if (!w.active) continue;
      w.marker.root.visible = false;
      if (w.collapse) {
        w.collapse += dt / .65;
        if (w.collapse >= 1) { w.stop(); continue; }
      } else {
        if (w.major) this.poiseDamage += this.counters.drawFire(Math.min(dt, w.duration - w.age), w.age);
        w.age += dt;
        if (Math.abs(w.age) < 1e-6) w.age = 0;
        if (w.age < -1e-6) {
          if (w.age >= -1.1) w.marker.show(burstRadius, -w.age * 1.8);
          continue;
        }
        if (w.age >= w.duration - 1e-6) {
          this.onMark?.(w.center, w.major ? 2.85 : 1.82);
          if (!w.major) {
            const feet = player.position;
            if (Math.hypot(feet.x - w.center.x, feet.z - w.center.z) <= burstRadius) {
              this.hit.copy(feet).y = w.center.y;
              player.damage.contact(w.center, this.hit, true);
            }
            this.physics.spawnBurst(w.center, 0x388cff, highEffects ? 30 : 10);
            player.sound.playShatter();
          } else this.counters.stop();
          w.stop();
          continue;
        }
        if (w.major) this.wave(w, player, dt);
        else w.marker.show(burstRadius);
      }
      w.view.root.visible = true;
      // Leave a readable escape silhouette while the player is inside a well.
      this.hit.copy(player.position).y += .95;
      const visible = .34 + .66 * THREE.MathUtils.smoothstep(
        this.hit.distanceTo(w.center), w.radius * .7, w.radius + 1);
      w.view.update(w.age, w.duration, w.radius, highEffects, w.collapse, visible);
    }
    if (!this.kind && this.starts.size) this.starts.clear();
    return overloaded;
  }

  private wave(w: Well, player: Target, dt: number) {
    const wave = Math.floor(w.age / 2);
    if (!wave) return;
    const radius = (w.age - wave * 2) * 12;
    if (radius > 16) return;
    w.marker.show(radius);
    const feet = player.position;
    const distance = Math.hypot(feet.x - w.center.x, feet.z - w.center.z);
    if (w.lastWave === wave || distance < radius - 12 * dt - .55 || distance > radius + .55) return;
    w.lastWave = wave;
    if (feet.y > .5 || this.counters.blocksWave(feet, w.radius)) return;
    this.hit.copy(feet).y = .32;
    player.damage.contact(w.marker.root.position, this.hit, true);
  }
}
