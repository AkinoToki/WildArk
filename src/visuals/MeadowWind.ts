import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { PlayerController } from '../player/PlayerController';
import { isGrass, meadowHeight } from '../physics/MeadowReactions';

const SIZE = 256, CELLS = SIZE * SIZE, METRES = 100, STEP = METRES / SIZE;
const DOWN = new THREE.Vector3(0, -1, 0);
const smooth = THREE.MathUtils.smoothstep;

type Walker = Pick<PlayerController, 'position' | 'velocity' | 'locomotion'>;
type Field = Pick<PhysicsWorld, 'bodies' | 'waterBounds' | 'raycast'>;

/**
 * Horizontal lean of the canopy in world XZ. RG8 zero is (128,128).
 * Only touched texels advance. Heat, frost and regrowth stay in MeadowReactions.
 */
export class MeadowWind {
  readonly pixels = new Uint8Array(CELLS * 2).fill(128);
  readonly texture = new THREE.DataTexture(this.pixels, SIZE, SIZE, THREE.RGFormat);
  private readonly active = new Uint16Array(CELLS);
  private readonly x = new Float32Array(CELLS);
  private readonly z = new Float32Array(CELLS);
  private readonly life = new Float32Array(CELLS);
  private readonly rate = new Float32Array(CELLS);
  private count = 0;
  private readonly waves = Array.from({ length: 8 }, () => ({
    x: 0, z: 0, front: 0, radius: 0, strength: 0,
  }));
  private next = 0;
  private elapsed = 0;
  private tick = 1 / 20;
  private readonly up = new THREE.Vector3();
  private readonly inverse = new THREE.Quaternion();

  constructor() {
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
  }

  setQuality(high: boolean): void {
    this.tick = 1 / (high ? 30 : 20);
  }

  reset(): void {
    for (const wave of this.waves) wave.radius = 0;
    this.next = this.elapsed = this.count = 0;
    this.life.fill(0);
    this.pixels.fill(128);
    this.texture.needsUpdate = true;
  }

  shock(position: THREE.Vector3, radius: number, strength: number): void {
    const { x, y, z } = position;
    if (radius <= 0 || Math.abs(y - meadowHeight(x, z)) > 2.4 || strength <= 0) return;
    const wave = this.waves[this.next++ % this.waves.length];
    wave.x = x;
    wave.z = z;
    wave.front = 0;
    wave.radius = Math.min(14, radius);
    wave.strength = Math.min(1, strength);
  }

  // The same brush paints a moving footprint or an outward travelling annulus.
  // A passing edge cannot erase the deeper crease left by the centre.
  private press(x: number, z: number, width: number, power: number, duration: number,
                vx = 0, vz = 0, front = 0): void {
    const extent = front + width;
    const col0 = Math.max(0, Math.floor((x - extent) / STEP + SIZE / 2));
    const col1 = Math.min(SIZE - 1, Math.floor((x + extent) / STEP + SIZE / 2));
    const row0 = Math.max(0, Math.floor((z - extent) / STEP + SIZE / 2));
    const row1 = Math.min(SIZE - 1, Math.floor((z + extent) / STEP + SIZE / 2));
    const travel = .85 / Math.max(1, Math.hypot(vx, vz));
    for (let row = row0; row <= row1; row++) {
      const dz = (row + .5 - SIZE / 2) * STEP - z;
      for (let col = col0; col <= col1; col++) {
        const dx = (col + .5 - SIZE / 2) * STEP - x;
        const distance = Math.sqrt(dx * dx + dz * dz);
        const amount = power * (1 - smooth(Math.abs(distance - front), .24 * width, width));
        if (amount < .025) continue;
        const i = row * SIZE + col;
        if (this.life[i] > 0) {
          const sx = this.pixels[2*i] - 128, sz = this.pixels[2*i+1] - 128;
          if (sx*sx + sz*sz > (127 * amount) ** 2) continue;
        } else {
          this.active[this.count++] = i;
        }
        const ux = dx / width + vx * travel, uz = dz / width + vz * travel;
        const scale = amount / Math.max(.05, Math.sqrt(ux * ux + uz * uz));
        this.x[i] = ux * scale;
        this.z[i] = uz * scale;
        this.life[i] = 1;
        this.rate[i] = 1 / duration;
      }
    }
  }

  private contacts(player: Walker, field: Field): void {
    const { position: p, velocity: v, locomotion: state } = player;
    const altitude = p.y - meadowHeight(p.x, p.z);
    if (state === 'riding' && altitude < 5) {
      const floor = field.raycast(p, DOWN, altitude + .15);
      if (floor && floor.distance > altitude - .2) {
        const lift = 1 - smooth(altitude, 1, 5);
        this.press(p.x, p.z, 2.1 + altitude * .46, .94 * lift, .85);
      }
    } else if (Math.abs(altitude) < .18 && (state === 'grounded' || state === 'crouching'
        || state === 'rolling' || state === 'dodging')) {
      const speed = Math.hypot(v.x, v.z);
      if (speed > .25) {
        const weight = state === 'rolling' ? 1 : smooth(speed, 4, 13) * .6;
        this.press(p.x, p.z, .94 + .53 * weight, .61 + .38 * weight, 1 + 4 * weight, v.x, v.z);
      }
    }

    for (const b of field.bodies) {
      if (!b.isDynamic || b.state.destroyed || b.state.isStasis) continue;
      const q = b.mesh.position;
      if (!isGrass(q.x, q.z, field.waterBounds)) continue;
      const shape = b.collider.shape;
      let drop: number, radius: number;
      if (shape instanceof RAPIER.Ball) {
        radius = drop = shape.radius;
      } else if (shape instanceof RAPIER.Cuboid) {
        // Project the rotating box onto vertical so a tilted crate rests on its corner.
        const h = shape.halfExtents;
        const up = this.up.set(0, 1, 0).applyQuaternion(this.inverse.copy(b.mesh.quaternion).invert());
        drop = Math.abs(up.x) * h.x + Math.abs(up.y) * h.y + Math.abs(up.z) * h.z;
        radius = Math.max(h.x, h.z);
      } else continue;
      if (Math.abs(q.y - drop - meadowHeight(q.x, q.z)) > .15) continue;
      this.press(q.x, q.z, radius + .68, .97, 3.8, b.prevVel.x, b.prevVel.z);
    }
  }

  update(dt: number, player: Walker, field: Field): void {
    this.elapsed += dt;
    if (this.elapsed + 1e-8 < this.tick) return;
    const elapsed = Math.floor((this.elapsed + 1e-8) / this.tick) * this.tick;
    this.elapsed -= elapsed;
    this.contacts(player, field);
    for (const wave of this.waves) {
      if (!wave.radius) continue;
      const step = Math.min(wave.radius - wave.front, elapsed * 16);
      const progress = wave.front / wave.radius;
      this.press(wave.x, wave.z, .86 + step * .5, wave.strength * (1 - .6 * progress),
        .68 + 1.45 * (1 - progress) ** 3, 0, 0, wave.front + step * .5);
      wave.front += step;
      if (wave.front >= wave.radius) wave.radius = 0;
    }

    if (this.count === 0) return;
    for (let j = this.count - 1; j >= 0; j--) {
      const i = this.active[j];
      const t = this.life[i] = Math.max(0, this.life[i] - this.rate[i] * elapsed);
      const strength = 127 * smooth(t, .04, .97);
      this.pixels[2*i] = 128 + Math.round(this.x[i] * strength);
      this.pixels[2*i+1] = 128 + Math.round(this.z[i] * strength);
      if (t === 0) this.active[j] = this.active[--this.count];
    }
    this.texture.needsUpdate = true;
  }
}
