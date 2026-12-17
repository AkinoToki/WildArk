import * as THREE from 'three';
import { ArtsPlumes, Plume } from './ArtsPlumes';
import { PHASE_CONFIGS } from '../arts/EnergyCircuit';
import type { PlayerController } from '../player/PlayerController';
import rules from '../../data/chemistry_rules.json';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';

/** Solid leaves, staff glints and ice splinters share a dynamic draw.
 * Orbit ribbons and the translucent plumes each have their own batch. */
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
  private readonly plumes: ArtsPlumes;
  private high = true;
  private readonly tangent = new THREE.Vector3();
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
    this.plumes = new ArtsPlumes(physics.scene);
  }

  setQuality(high: boolean) { this.high = high; }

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
      if (body.stasisCage) this.plumes.bindCage(body.stasisCage);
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
    // The mesh carries the leaves. Concentrate the spores on new growth,
    // and keep the traveling highlights on the actual slack arc.
    for (const {mesh,height} of this.physics.ladders) {
      if (mesh.growth >= 1) continue;
      for (let i=0;i<(this.high ? 16 : 6);i++) {
        const step = i*.007;
        this.p.set((i%2 ? -.46 : .46)+.14*Math.sin(i+this.clock*4),
          height*(mesh.growth-step),.26).applyQuaternion(mesh.quaternion).add(mesh.position);
        this.plumes.emit(Plume.Spore,this.p,THREE.Object3D.DEFAULT_UP,.28,1,MINT,
          Math.min(1,8*(1-mesh.growth))*(1-5*step));
      }
    }
    for (const {mesh} of this.physics.tethers) {
      if (!mesh.visible) continue;
      const count = this.high ? 14 : 6;
      for (let i=0;i<count;i++) {
        const u = (i/count+this.clock*.23)%1;
        if (u>mesh.growth) continue;
        mesh.sample(u,this.p).y += .12*Math.sin(9*u+i);
        this.plumes.emit(Plume.Spore,this.p,THREE.Object3D.DEFAULT_UP,.16,1,MINT,.7*Math.sin(Math.PI*u));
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
        const count = this.high ? (hasUpdraft ? 36 : 15) : (hasUpdraft ? 15 : 6);
        for (let i = 0; i < count; ++i) {
          const u = (i * .618 + age * (.69 + i % 4 * .064)) % 1;
          const angle = i * 2.4 + u * 3.72, span = radius * (.21 + .63 * ((i * .373) % 1));
          const r = span * (1 - u * .44), x = Math.cos(angle), z = Math.sin(angle);
          const flame = i % 3 === 0;
          const rise = flame ? 1.12 + .61*(i%5)/4 : hasUpdraft ? rules.sandbox.updraftHeight * .75 : 2.8;
          const alpha = Math.sin(Math.PI * u) * fade;
          this.p.set(x * r, .115 + u * rise, z * r).add(position);
          if (flame) {
            this.tangent.set(-.24*z, 1, .24*x);
            this.plumes.emit(Plume.Flame, this.p, this.tangent, .36+.09*(i%4)/3, 2.1, 0xff7431, .88*alpha, u, i*.317);
          } else {
            // Differentiate the shrinking helix with respect to u. The
            // streaks turn inward with the flow instead of pointing up.
            this.tangent.set(-3.72*z*r-.44*x*span, rise, 3.72*x*r-.44*z*span);
            this.plumes.emit(Plume.Spark, this.p, this.tangent, .102, 2.5+2*u,
              i % 4 ? 0xff7431 : 0xffdb79, alpha);
          }
        }
      } else if (patch.kind === 'ice_slide') {
        this.p.copy(patch.mesh.position).addScaledVector(patch.normal,.062);
        this.plumes.emit(Plume.Frost, this.p, patch.normal, radius, 1, 0xadf4ff, .78*fade, 1-fade);
        for (let i = 0; i < (this.high ? 22 : 9); ++i) {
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
      // Width and initial lifetime stay fixed when the particle pool
      // compacts, unlike an array index. Use them to vary the silhouettes.
      if (spark) {
        const streak = 2.5 + Math.min(2, velocity.length()*.2);
        this.plumes.emit(Plume.Spark, position, velocity, width*.83*size, streak, rgb, size);
        if (this.high && rgb.g < .36 && width > .22) {
          this.plumes.emit(Plume.Flame, position, velocity, width*1.68, 1.45, rgb, .72*size,
            1-alpha, maxLife*11);
        }
      } else if (rgb.g > rgb.b*1.18 && rgb.g > rgb.r*1.6) {
        this.plumes.emit(Plume.Spore, position, velocity, width*1.33*size, 1, rgb, size);
      } else {
        const spin = (1 - alpha) * 6 + i++;
        this.motes.emit(position, width * size * .455, height * size * (ice ? 1.38 : .86), width * size * .386,
          ice && i % 3 === 1 ? 0xb6f7ff : rgb, 1.91, spin, spin * .65, spin * .38);
      }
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
    this.plumes.begin(this.clock);
    if (player) this.gather(player);
    this.kinetic(dt);
    this.growth();
    this.impact.set(Infinity, Infinity, Infinity);
    this.fields();
    this.bursts(dt);
    this.plumes.flush();
    this.motes.flush();
    this.rings.flush();
  }
}
