import type { SandboxEntityState } from '../arts/types';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Inward change of velocity, in m/s. Multiply by actual body mass for a Rapier impulse. */
export function pullDelta(center: Vec3, point: Vec3, range: number, acceleration: number, dt: number, out: Vec3): Vec3 {
  const x = center.x - point.x, y = center.y - point.y, z = center.z - point.z;
  const distanceSq = x*x + y*y + z*z;
  if (range <= 0 || acceleration <= 0 || dt <= 0 || distanceSq >= range * range) {
    out.x = out.y = out.z = 0;
    return out;
  }
  // The force and its slope both vanish at the outer boundary. Smooth the
  // direction over the inner 20 cm so the force goes to zero at the centre.
  const falloff = 1 - distanceSq / (range * range);
  const core = .2;
  const inverse = distanceSq < core * core
    ? (1.5 - .5 * distanceSq / (core * core)) / core
    : 1 / Math.sqrt(distanceSq);
  const scale = acceleration * dt * falloff * falloff * inverse;
  out.x = x * scale;
  out.y = y * scale;
  out.z = z * scale;
  return out;
}

/** Sweep one physics step against the event horizon, including tangencies and resting bodies. */
export function crossesCore(center: Vec3, radius: number, from: Vec3, to: Vec3): boolean {
  if (radius <= 0) return false;
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const x = center.x - from.x, y = center.y - from.y, z = center.z - from.z;
  const lengthSq = dx*dx + dy*dy + dz*dz;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, (x*dx + y*dy + z*dz) / lengthSq));
  return (x - t*dx) ** 2 + (y - t*dy) ** 2 + (z - t*dz) ** 2 <= radius * radius;
}

/** A volatile cluster carries its own energy even before ignition. */
export function canOverload(state: SandboxEntityState, charged: boolean): boolean {
  return !state.destroyed && state.hp > 0 && !state.isStasis &&
    state.traits.has('MovableBody') && !state.traits.has('CombatUnit') &&
    (state.traits.has('VolatileOriginium') || state.isBurning || charged);
}
