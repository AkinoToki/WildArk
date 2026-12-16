import type { Vector3 } from 'three';
import type { PhaseId } from '../arts/types';

/** One resolved contact. Consumers copy the vectors before retaining them.
 * Strength is normalized to [0, 1], radius is in world metres.
 * Presentation never writes to physics or determines whether a hit succeeded. */
export interface ImpactEvent {
  kind: 'explosion' | 'cast' | 'release' | 'charge' | 'reflect' | 'returnHit'
      | 'hurt' | 'land' | 'melee' | 'shatter' | 'reflex';
  position: Vector3;
  direction?: Vector3;
  phase: PhaseId;
  strength: number;
  radius: number;
}
