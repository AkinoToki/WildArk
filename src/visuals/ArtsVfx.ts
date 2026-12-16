import * as THREE from 'three';
import { PHASE_CONFIGS } from '../arts/EnergyCircuit';
import type { PlayerController } from '../player/PlayerController';
import rules from '../../data/chemistry_rules.json';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';

/** All drifting embers, growing leaves and refracting ice splinters share one
 * dynamic draw. Rings are instanced separately, so empty scenes cost no draws. */
class EffectsBatch extends THREE.InstancedMesh {
  private pose = new THREE.Object3D();
  private tint = new THREE.Color();

  constructor(geo: THREE.BufferGeometry, capacity: number, ribbon = false) {
    super(geo, new THREE.MeshBasicMaterial({
      transparent: true, opacity: .9, depthWrite: false, vertexColors: ribbon,
      side: ribbon ? THREE.DoubleSide : THREE.FrontSide, forceSinglePass: true,
    }), capacity);
    this.frustumCulled = false;
    this.count = 0;
    this.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }

  emit(p: THREE.Vector3, w: number, h: number, d: number, color: THREE.ColorRepresentation,
    intensity: number, rx = 0, ry = 0, rz = 0, facing?: THREE.Quaternion): void {
    if (this.count >= this.instanceMatrix.count) return;
    this.pose.position.copy(p);
    this.pose.scale.set(w, h, d);
    this.pose.rotation.set(rx, ry, rz);
    if (facing) this.pose.quaternion.premultiply(facing);
    this.pose.updateMatrix();
    this.setMatrixAt(this.count, this.pose.matrix);
    this.setColorAt(this.count, this.tint.set(color).multiplyScalar(intensity));
    this.count++;
  }

  flush(): void {
    this.visible = this.count > 0;
    if (this.visible) {
      this.upload(this.instanceMatrix);
      this.upload(this.instanceColor!);
    }
  }

  private upload(attribute: THREE.InstancedBufferAttribute) {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, this.count * attribute.itemSize);
    attribute.needsUpdate = true;
  }
}

const GOLD = 0xffca32, MINT = 0x8bffc9;

// Two tapered strokes and a sharp leading rim. Colour is modulated per
// instance so the same small mesh can draw both focus and stasis effects.
function orbit() {
  const xyz: number[] = [], rgba: number[] = [], triangles: number[] = [];
  for (let side = 0; side < 2; ++side) {
    for (let i = 0; i <= 20; ++i) {
      const t = i / 20, angle = side * Math.PI + 2.82 * t;
      const strength = Math.sin(Math.PI * t ** 1.54);
      const w = .081 * strength, r = .97 + .049 * t;
      const offset = xyz.length / 3;
      for (let j = 0; j < 3; j++) {
        const radius = r + (j === 2 ? .39 : j - 1) * w;
        xyz.push(radius * Math.cos(angle), radius * Math.sin(angle), w * (j - 1) * .56);
        const c = j === 1 ? 1.56 : .73;
        rgba.push(c, c, c, j ? .68 + .32 * strength : 0);
        if (i && j) {
          const p = offset + j;
          triangles.push(p - 4, p - 3, p, p - 4, p, p - 1);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
  geometry.setIndex(triangles);
  return geometry;
}

/** Samples public world state after each physics tick. No extra hit tests, timers
 * on gameplay entities, or changes to the physics callback graph. */
export class ArtsVfx {
  private motes = new EffectsBatch(new THREE.OctahedronGeometry(1), 1024);
  private rings = new EffectsBatch(orbit(), 72, true);
  private clock = 0;
  private p = new THREE.Vector3();
  private readonly focus = new THREE.Vector3();
  private impact = new THREE.Vector3();
  private born = new WeakMap<object, number>();
  private charge = new WeakMap<SandboxBody, number>();
  private pulses = Array.from({ length: 16 }, () => ({ position: new THREE.Vector3(), age: 1, strength: 0 }));
  private next = 0;
  private world: PhysicsWorld['world'];

  constructor(private physics: PhysicsWorld) {
    this.world = physics.world;
    this.rings.visible = this.motes.visible = false;
    physics.scene.add(this.motes, this.rings);
  }

  private age(key: object): number {
    const time = this.born.get(key);
    if (time !== undefined) return this.clock - time;
    this.born.set(key, this.clock);
    return 0;
  }

  private kinetic(dt: number): void {
    for (const body of this.physics.bodies) {
      if (body.state.destroyed) continue;
      const before = this.charge.get(body) ?? 0;
      if (before === 0 && !body.state.isStasis) continue;
      const center = body.mesh.position;
      const ratio = body.state.isStasis ? body.stasisStoredPower / rules.sandbox.stasisMaxImpulse : 0;
      if (ratio !== before) {
        this.charge.set(body, ratio);
        const pulse = this.pulses[this.next++ % this.pulses.length];
        pulse.age = 0;
        pulse.position.copy(center);
        pulse.strength = ratio || before + .55;
      }
      if (!body.state.isStasis) continue;
      const compression = 1 - THREE.MathUtils.smoothstep(body.state.stasisTimer, 0, .32);
      const angle = this.clock * 1.65 + compression * 1.2;
      const r = 1.5 + .06 * Math.sin(angle * 2) - compression * .57;
      for (const side of [-1, 1]) {
        this.rings.emit(center, r, r, 1.3, ratio > .96 ? 0xffa119 : GOLD,
          1.67 + ratio, 1.13 * side, angle, side * angle * .73);
      }
      // Twelve moving charge ticks leave the existing directional arrow clear.
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6 + angle;
        const lit = i < ratio * 12;
        this.p.set(Math.cos(a) * r, 0, Math.sin(a) * r).add(center);
        this.motes.emit(this.p, .045, lit ? .21 : .071, .045, lit ? 0xff8e24 : GOLD, lit ? 3 : 1);
      }
    }
    for (const pulse of this.pulses) {
      if (pulse.age >= 1) continue;
      pulse.age += dt * 2.8;
      const r = .68 + (1.6 + pulse.strength) * (1 - (1 - pulse.age) ** 2);
      if (pulse.age < 1) this.rings.emit(pulse.position, r, r, 1 - pulse.age, GOLD,
        2.1 + 1.2 * (1 - pulse.age), Math.PI / 2, 0, pulse.age * 1.5);
    }
  }

  private growth(): void {
    for (const ladder of this.physics.ladders) {
      const growth = 1 - (1 - Math.min(1, this.age(ladder) * 2.3 + .095)) ** 2;
      ladder.mesh.scale.y = growth;
      const { normal, basePos, height } = ladder;
      for (let i = 0; i < 22; i++) {
        const side = i % 2 ? -1 : 1, shift = side * .562;
        const progress = (i + .5) / 22;
        if (progress > growth) break;
        const size = Math.min(1, 12 * (growth - progress));
        this.p.copy(basePos).addScaledVector(normal, .18);
        this.p.x += normal.z * shift;
        this.p.z -= normal.x * shift;
        this.p.y += height * progress;
        this.motes.emit(this.p, .1 * size, .247 * size, .055 * size, i % 3 ? MINT : 0x54de74,
          .92, 0, ladder.mesh.rotation.y, -side * (.74 + .18 * Math.sin(this.clock * 3 + i)));
      }
    }
    for (const tether of this.physics.tethers) {
      const growth = Math.min(1, this.age(tether) * 3.4);
      for (let i = 0; i < 16; i++) {
        const phase = (i + this.clock * 3) % 16 / 16;
        if (phase > growth) continue;
        this.p.lerpVectors(tether.a.mesh.position, tether.b.mesh.position, phase);
        this.p.y += .124 * Math.sin(phase * 35 + this.clock);
        this.motes.emit(this.p, .069, .158, .061, MINT, 1.64, 0, 0, i);
      }
    }
  }

  private fields(): void {
    for (const patch of this.physics.patches) {
      const age = this.age(patch);
      if (age === 0) this.waterHit(patch.position);
      const fade = Math.min(1, age * 8 + .1, patch.remainingSec * 2);
      const { position, radius, hasUpdraft } = patch;
      if (patch.kind === 'burning_zone') {
        const count = hasUpdraft ? 45 : 13;
        for (let i = 0; i < count; ++i) {
          const u = (i * .618 + age * (.69 + i % 4 * .064)) % 1;
          const angle = i * 2.4 + u * 3.72, r = radius * (.38 + .42 * (i % 3) / 2) * (1 - u * .44);
          const size = Math.sin(Math.PI * u) * fade;
          this.p.set(Math.cos(angle) * r, .115 + u * (hasUpdraft ? rules.sandbox.updraftHeight * .75 : 1.85),
            Math.sin(angle) * r).add(position);
          this.motes.emit(this.p, .058 * size, (hasUpdraft ? .42 : .196) * size, .058 * size,
            i % 4 ? 0xff7431 : 0xffdb79, 2.7, .36 * Math.cos(angle), 0, .36 * Math.sin(angle));
        }
      } else if (patch.kind === 'ice_slide') {
        for (let i = 0; i < 22; ++i) {
          const a = i * 2.4, r = radius * (.48 + i % 7 * .079);
          const s = (.09 + .07 * Math.sin(age * 3.5 + i)) * fade;
          this.p.set(Math.cos(a) * r, .121, Math.sin(a) * r).applyQuaternion(patch.mesh.quaternion).add(position);
          this.motes.emit(this.p, .32 * s, s, .32 * s, 0xadf4ff, 1.95, 0, a, .41);
        }
      }
    }
  }

  private waterHit(point: THREE.Vector3): void {
    if (this.physics.isInWater(point) && this.impact.distanceToSquared(point) > .16) {
      this.impact.copy(point);
      this.physics.callbacks.onWaterRipple?.(point.x, point.z, 1);
    }
  }

  private bursts(dt: number): void {
    let i = 0;
    for (const particle of this.physics.particles) {
      const { position, life, maxLife, velocity, color: rgb, width, height } = particle;
      if (particle.fresh) {
        particle.fresh = false;
        if (height < .8) this.waterHit(this.p.copy(position).addScaledVector(velocity, -dt));
      }
      const alpha = life / maxLife, size = Math.sqrt(alpha);
      const ice = rgb.b > rgb.r * 1.3 && rgb.b > rgb.g;
      const spark = rgb.r > rgb.b * 1.6;
      const spin = height > .8 ? 0 : (1 - alpha) * 6 + i++;
      this.motes.emit(position, width * size * .455, height * size * (ice ? 1.38 : .86), width * size * .386,
        ice && i % 3 === 1 ? 0xb6f7ff : rgb, spark ? 3.1 : 1.91, spin, spin * .65, spin * .38);
    }
  }

  // Use the same two instance batches for the convergence at the staff tip.
  // Its position follows the current skinned hand, even when the camera orbits.
  private gather(player: PlayerController): void {
    const k = player.chargeRatio;
    if (k < .12 || !player.staffGroup.visible) return;
    const ready = player.highArtReady;
    const phase = PHASE_CONFIGS[player.activePhase];
    const center = player.castSocket.getWorldPosition(this.focus);
    const facing = player.camera.quaternion;
    const radius = ready ? .249 + .018 * Math.sin(this.clock * 7) : .49 - .22 * k;
    const angle = this.clock * 3.4 + k * 1.7;
    this.rings.emit(center, radius, radius, 1, ready ? phase.accentHex : phase.colorHex,
      1.35 + k * 1.3, .48 * (1 - k), 0, angle, facing);
    // Gather inward in staggered pairs. At full charge the shrinking focus
    // settles into a single four-point glint on the outer crest.
    const n = ready ? 4 : 8;
    for (let i = 0; i < n; i++) {
      const t = (this.clock * 1.76 + i * .618) % 1;
      const a = angle + i * Math.PI * 2 / n + (ready ? 0 : t);
      const reach = ready ? radius : radius + .38 * (1 - t);
      const size = ready ? .031 : k * .044 * Math.sin(Math.PI * t);
      this.p.set(reach * Math.cos(a), reach * Math.sin(a), .04 * Math.sin(2*a))
        .applyQuaternion(facing).add(center);
      this.motes.emit(this.p, size, size * (ready ? 1.8 : 2.8), size, phase.accentHex,
        2.5, 0, 0, a + 1.2, facing);
      if (ready && i === 0) {
        const glint = .13 + .061 * Math.cos(this.clock * 10);
        this.motes.emit(this.p, .019, glint, .019, 0xfffbea, 3, 0, 0, -.23, facing);
        this.motes.emit(this.p, glint * .74, .014, .014, 0xfffbea, 3, 0, 0, -.23, facing);
      }
    }
  }

  update(dt: number, player?: PlayerController): void {
    this.clock += dt;
    if (this.world !== this.physics.world) {
      this.world = this.physics.world;
      for (const pulse of this.pulses) pulse.age = 1;
    }
    this.motes.count = this.rings.count = 0;
    if (player) this.gather(player);
    this.kinetic(dt);
    this.growth();
    this.impact.set(Infinity, Infinity, Infinity);
    this.bursts(dt);
    this.fields();
    this.motes.flush();
    this.rings.flush();
  }
}
