import { DRY, type WeatherState } from '../core/Weather';
import { insideSpur } from '../sandbox/SpurPlan';
import { insideFooting } from '../sandbox/TransitPlan';
import { MathUtils } from 'three';
import rules from '../../data/chemistry_rules.json';
import { PHASE_CONFIGS } from '../arts/EnergyCircuit';
import type { PhaseId } from '../arts/types';
import type { WaterBounds } from '../visuals/InteractiveWater';

const smooth = MathUtils.smoothstep;

// A skewed oval with zero slope at the toe. The 2 m samples on either
// side of the road must stay at grade, including the lamp and gravel strips.
function knoll(dx: number, dz: number, rx: number, rz: number, rise: number, skew: number) {
  const u = (dx + skew * dz) / rx, v = dz / rz;
  return rise * Math.max(0, 1 - u*u - v*v) ** 2;
}

function relief(x: number, z: number): number {
  // Taper the old perimeter verge into the grade of the eastern concourse.
  if (x >= 50) return 0;
  // Flatten the S2 foundation for both Rapier and render vertices. Blend
  // the verge back in over the two adjacent terrain cells at each edge.
  const apron = smooth(x, 34, 38) * smooth(z, -16, -12) * (1 - smooth(z, 0, 4));
  const side = Math.max(
    smooth(x, 38, 48), smooth(-x, 42, 48),
    smooth(-z, 42, 48), smooth(z, 34, 46),
    smooth(x, 8, 21) * smooth(z, 10, 24),
    smooth(-x, 16, 34) * smooth(-z, 20, 36)
  );
  const verge = side * (.75 + .21 * Math.sin(x * .23 + z * .18) + .13 * Math.cos(z * .35 - x * .12));
  // Stagger the two shoulders across the bend. The island appears to
  // the left of the first one before the boulders come into view.
  const roadside = smooth(Math.abs(x-roadX(z)), 4.55, 6.25);
  return (1 - apron) * (1 - smooth(x, 41, 50)) * Math.max(verge,
    roadside * knoll(x+5.8, z+1.5, 5.1, 5.5, 2.15, .42),
    roadside * knoll(x-10.7, z-1.4, 4.8, 6.3, 2.26, -.21),
    smooth(x, 6, 11) * knoll(x-13.6, z-30, 9.9, 11.9, 3.47, -.29),
    knoll(x+35, z+32, 9.2, 12, 2.15, -.52),
    knoll(x+29, z+28, 7.2, 7.6, 1.46, -.72),
    knoll(x-5, z+41, 11.9, 7.9, 3.48, .26));
}

// Share the 51×51 vertex heights between the mesh, Rapier, plant placement
// and the fire simulation. Only off-grid probes need a fresh evaluation.
const heights = Float64Array.from({length: 51*51}, (_,i) =>
  relief((i%51)*2-50,Math.floor(i/51)*2-50));
export function bank(x: number, z: number): number {
  return Math.abs(x) <= 50 && Math.abs(z) <= 50 && x%2 === 0 && z%2 === 0
    ? heights[(z/2+25)*51+x/2+25] : relief(x,z);
}

// Same triangle diagonal and interpolation as PlaneGeometry / Rapier, so roots
// meet the bank even at a crest.
export function meadowHeight(x: number, z: number): number {
  const a = Math.floor(x / 2) * 2;
  const b = Math.floor(z / 2) * 2;
  const u = (x - a) / 2, v = (z - b) / 2;
  const right = bank(a + 2, b), bottom = bank(a, b + 2);
  return u + v <= 1
    ? (1 - u - v) * bank(a, b) + u * right + v * bottom
    : (u + v - 1) * bank(a + 2, b + 2) + (1 - u) * bottom + (1 - v) * right;
}

export function roadX(z: number): number {
  return 2.25 * Math.sin((z + 9) * Math.PI * 2 / 31);
}

// Shared with the instanced foliage. Empty lab floors, water, ruined buildings
// and the road must interrupt the fire front as well as the grass silhouette.
export function isGrass(x: number, z: number, wb: WaterBounds): boolean {
  return !(insideFooting(x, z) || insideSpur(x, z) || Math.abs(x) >= 48 || Math.abs(z) >= 48
    || (x >= wb.minX - 1 && x <= wb.maxX + 1 && z >= wb.minZ - 1 && z <= wb.maxZ + 1)
    || Math.hypot(x, z - 22) < 5.1
    || (z >= -9 && z < 19 && Math.abs(x - roadX(z)) < 2.28)
    // The factory apron extends past the meadow boundary at x = 48.
    || (x > 37.65 && z > -12.35 && z < .35)
    || (x > -11 && x < 11 && z > -32 && z < -9)
    || (x > 16 && x < 32 && z > -26 && z < 9)
    || (x > 16 && x < 38 && z > -40 && z < -24)
    || (x > -28 && x < -8 && z > 16 && z < 32)
    || (x >= 4 && x < 7.8 && z >= 8 && z <= 10.6)
    || (x >= 7.8 && x <= 13.8 && z >= 8 && z <= 12)
    || (x >= -22 && x <= -14 && z >= -31 && z <= -25));
}

type Point = { x: number; y: number; z: number };
const SIZE = 100, HALF = SIZE / 2;
const TICKS_PER_SECOND = 10;
const BURN_TICKS = Math.round(TICKS_PER_SECOND * (PHASE_CONFIGS.thermal.t2.surfaceDuration ?? 6));
const FROST_TICKS = Math.round(TICKS_PER_SECOND * (PHASE_CONFIGS.cryo.t1.surfaceDuration ?? 10));
const GROW_TICKS = 12;
const SPREAD_STEPS = 5;

/**
 * One cell per metre, 10 Hz. The simulation and the ground / foliage shaders
 * use the very same RGBA bytes (heat, scorch, frost, regrowth). Static char
 * costs no update time. Keep the buffer alive across sandbox resets.
 */
export class MeadowReactions {
  readonly size = SIZE;
  readonly pixels = new Uint8Array(SIZE * SIZE * 4);
  readonly burning = new Set<number>();
  revision = 0;

  private readonly grass = new Uint8Array(SIZE * SIZE);
  private readonly fuel = new Uint8Array(SIZE * SIZE);
  private readonly age = new Uint8Array(SIZE * SIZE);
  private readonly spreadAt = new Uint8Array(SIZE * SIZE);
  private readonly frost = new Map<number, number>();
  private readonly growing = new Map<number, number>();
  private clock = 0;

  sheltered?: (x:number,z:number) => boolean;
  constructor(private readonly water: WaterBounds, private readonly weather: Readonly<WeatherState> = DRY) {
    for (let i = 0; i < this.grass.length; i++) {
      this.grass[i] = Number(isGrass(this.x(i), this.z(i), water));
    }
  }

  x(i: number): number { return i % SIZE - HALF + 0.5; }
  z(i: number): number { return Math.floor(i / SIZE) - HALF + 0.5; }

  /** Keep the shared texture's byte array alive across local-origin changes.
   * Park just the mutable reaction state, including partially spread fires. */
  suspend() {
    const clock = this.clock;
    const chimney = this.chimney;
    const arrays = [this.pixels,this.fuel,this.age,this.spreadAt];
    const buffers = arrays.map(a=>a.slice());
    const burning = [...this.burning], frost = [...this.frost], growing = [...this.growing];
    this.reset();
    return () => {
      this.clock = clock;
      this.chimney = chimney;
      arrays.forEach((a,i)=>a.set(buffers[i]));
      for (const cell of burning) this.burning.add(cell);
      for (const [cell,ticks] of frost) this.frost.set(cell,ticks);
      for (const [cell,ticks] of growing) this.growing.set(cell,ticks);
      this.revision++;
    };
  }

  reset(): void {
    this.chimney = undefined;
    this.burning.clear();
    this.frost.clear();
    this.growing.clear();
    this.clock = 0;
    this.pixels.fill(0);
    this.revision++;
  }

  private ignite(i: number, fuel: number): boolean {
    const p = i * 4;
    if (!this.grass[i] || this.pixels[p] || this.pixels[p + 1] || this.pixels[p + 2] || this.pixels[p + 3]) {
      return false;
    }
    this.burning.add(i);
    this.fuel[i] = fuel;
    this.age[i] = 0;
    this.spreadAt[i] = 6 + ((i * 17 ^ (i >>> 3)) % 5) - Math.round(3*this.weather.wind);
    this.pixels[p] = 255;
    return true;
  }

  canRegrow(point: Point, radius: number): boolean {
    return this.apply('bio', point, radius, true) > 0;
  }

  react(phase: PhaseId, point: Point, radius: number): number {
    return this.apply(phase, point, radius, false);
  }

  private apply(phase: PhaseId, { x, y, z }: Point, radius: number, probeRegrowth: boolean): number {
    const w = this.water;
    if (radius <= 0 || Math.abs(y - meadowHeight(x, z)) > 1.5
      || (x >= w.minX && x <= w.maxX && z >= w.minZ && z <= w.maxZ)) return 0;

    let changed = 0;
    const {wet,wind} = this.weather;
    const reach = Math.round(SPREAD_STEPS + 3*wind - 4*wet);
    const growth = Math.round(GROW_TICKS*(1-.5*wet));
    const firstRow = Math.max(0, Math.floor(z - radius) + HALF);
    const lastRow = Math.min(SIZE - 1, Math.floor(z + radius) + HALF);
    const firstCol = Math.max(0, Math.floor(x - radius) + HALF);
    const lastCol = Math.min(SIZE - 1, Math.floor(x + radius) + HALF);
    for (let row = firstRow; row <= lastRow; row++) {
      for (let col = firstCol; col <= lastCol; col++) {
        const i = row * SIZE + col, p = i * 4;
        if (!this.grass[i] || (x - this.x(i)) ** 2 + (z - this.z(i)) ** 2 > radius * radius) continue;

        const covered=this.sheltered?.(this.x(i),this.z(i));
        if (phase === 'thermal') {
          if (this.ignite(i, Math.max(1,covered ? SPREAD_STEPS : reach))) changed++;
        } else if (phase === 'cryo') {
          this.burning.delete(i);
          this.pixels[p] = 0;
          this.frost.set(i, FROST_TICKS);
          this.pixels[p + 2] = 255;
          changed++;
        } else if (phase === 'bio' && this.pixels[p + 1] && !this.burning.has(i) && !this.growing.has(i)) {
          if (probeRegrowth) return 1;
          // New shoots show through as green, damp turf. Retain the frost
          // timer as a firebreak even after the visible ice has melted.
          this.pixels[p + 2] = Math.min(42, this.pixels[p + 2]);
          this.growing.set(i, covered ? GROW_TICKS : growth);
          this.pixels[p + 3] = 255;
          changed++;
        } else if (phase === 'kinetic' && this.burning.has(i) && this.fuel[i]) {
          // Fan a live front on the next tick, never replenish spent fuel.
          this.spreadAt[i] = this.age[i] + 1;
          changed++;
        }
      }
    }
    if (changed) this.revision++;
    return changed;
  }

  private nearby({ x, z }: Point, radius: number, required: number): boolean {
    for (const i of this.burning) {
      if ((x - this.x(i)) ** 2 + (z - this.z(i)) ** 2 <= radius * radius && --required === 0) return true;
    }
    return false;
  }

  hasFrost(p:Point,radius:number):boolean {
    for(const i of this.frost.keys())
      if(this.pixels[i*4+2]>42 && (this.x(i)-p.x)**2+(this.z(i)-p.z)**2<=radius*radius)return true;
    return false;
  }

  // A restored ridge chimney is a wind source, never a combustion cell.
  chimney?:Point;
  hasUpdraft(pos: Point): boolean {
    const v=this.chimney;
    if(v&&pos.y>=v.y-1&&pos.y<=v.y+14&&(pos.x-v.x)**2+(pos.z-v.z)**2<3.6**2)return true;
    if (this.burning.size < 3) return false;
    const height = pos.y - meadowHeight(pos.x, pos.z);
    return height >= -0.5 && height <= rules.sandbox.updraftHeight
      && this.nearby(pos, rules.sandbox.updraftRadius, 3);
  }

  touchesFire(pos: Point): boolean {
    const cell = (Math.floor(pos.z) + HALF) * SIZE + Math.floor(pos.x) + HALF;
    return this.burning.size > 0 && !this.frost.has(cell) && Math.abs(pos.y - meadowHeight(pos.x, pos.z)) <= 1.5
      && this.nearby(pos, rules.thermal.fireSpreadRadius, 1);
  }

  /** Return true when it is time to transfer heat to nearby physical objects. */
  step(dt: number): boolean {
    this.clock += dt * TICKS_PER_SECOND;
    if (this.clock < 1 - 1e-8) return false;
    while (this.clock >= 1 - 1e-8) {
      this.clock--;
      if (!this.burning.size && !this.frost.size && !this.growing.size) continue;
      this.revision++;
      // A fixed frontier prevents freshly ignited cells advancing inside the
      // same tick. Downwind (+X, -Z) costs less fuel than crossing the wind.
      for (const i of [...this.burning]) {
        const p = i * 4;
        const shower = this.weather.rain > .5 && !this.sheltered?.(this.x(i),this.z(i));
        const age = this.age[i] = Math.min(BURN_TICKS, this.age[i] + (shower ? 3 : 1));
        this.pixels[p + 1] = Math.min(255, age * 8);
        this.pixels[p] = Math.round(255 * (1 - (age / BURN_TICKS) ** 3));
        if (age >= BURN_TICKS) this.burning.delete(i);
        if (shower || age !== this.spreadAt[i] || !this.fuel[i]) continue;
        const fuel = this.fuel[i];
        this.fuel[i] = 0;
        this.ignite(i + 1, fuel - 1);
        this.ignite(i - SIZE, fuel - 1);
        if (this.weather.wind > .72) continue;
        if (fuel >= 2) this.ignite(i + SIZE, fuel - 2);
        if (fuel >= 3) this.ignite(i - 1, fuel - 3);
      }

      for (const [i, ticks] of this.frost) {
        const b = 4 * i + 2;
        this.pixels[b] = Math.min(this.pixels[b], Math.round(255 * (ticks - 1) / FROST_TICKS));
        if (ticks === 1) this.frost.delete(i);
        else this.frost.set(i, ticks - 1);
      }
      for (const [i, ticks] of this.growing) {
        const p = i * 4;
        this.pixels[p + 1] = Math.round(this.pixels[p + 1] * (ticks - 1) / ticks);
        this.pixels[p + 3] = Math.round(this.pixels[p + 3] * (ticks - 1) / ticks);
        if (ticks === 1) this.growing.delete(i);
        else this.growing.set(i, ticks - 1);
      }
    }
    return this.burning.size > 0;
  }
}
