import { PHASE_ORDER } from '../arts/EnergyCircuit';
import type { InputSnapshot } from '../core/InputManager';

/** Same row-major order as the four cards. Leave a dead zone at the
 * centre and along the axes so small or ambiguous motions never switch. */
export function phaseCandidate(motion: InputSnapshot['tabMotion']) {
  if (!motion) return;
  const { x, y } = motion;
  if (Math.hypot(x, y) < 28 || Math.abs(x) < 8 || Math.abs(y) < 8) return;
  return PHASE_ORDER[(y > 0 ? 2 : 0) + (x > 0 ? 1 : 0)];
}
