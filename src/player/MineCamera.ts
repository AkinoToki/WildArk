import { MathUtils, type Vector3 } from 'three';
import { WORLD_CONFIG } from '../recovery/sim/types';

const { cavePortal, caveExit } = WORLD_CONFIG.yard;
const grade = (cavePortal.y - caveExit.y) / (cavePortal.z - caveExit.z);

/** The ladder, lamps and wires are decorative, so the regular solid sweep
 * alone can put the eye inside one of them. Limit the orbit, not the
 * character or the aim angles. Start to open it up again in the chamber. */
export function clearMineBridge(feet: Vector3, eye: Vector3) {
  if (feet.y > -.3 || Math.abs(feet.x - cavePortal.x) > 3 ||
      feet.z > -5 || feet.z < -29 || eye.z > -3) return;
  const entry = MathUtils.smoothstep(-feet.z, 5, 9);
  const inward = entry * MathUtils.smoothstep(eye.z, -27.8, -25.8);
  const dx = eye.x - feet.x;
  // Borrow the space over the east handrail as the operator hugs it.
  const right = MathUtils.clamp(feet.x + 1.12, 54.78, 55.43);
  const edge = MathUtils.clamp(eye.x, 51.46, right);
  if (edge !== eye.x && Math.abs(dx) > .001) {
    // Shorten both horizontal axes together. A diagonal turn must not
    // steer the player as the lens reaches a side wall.
    const scale = MathUtils.lerp(1, MathUtils.clamp((edge - feet.x) / dx, 0, 1), inward);
    eye.x = feet.x + dx * scale;
    eye.z = MathUtils.lerp(feet.z, eye.z, scale);
  }
  if (eye.z < -27.8) return;
  // Crosswalk underside at -0.16 m. Duck below the arch and then follow
  // the descending ribs down to the threshold of the quartz chamber.
  const deck = cavePortal.y + (eye.z - cavePortal.z) * grade;
  const bridge = -.52 + Math.max(0, eye.z + 12.42) * 1.65;
  const shoulder = MathUtils.smoothstep(eye.x, 54.72, 55.44);
  const crown = Math.min(-1.66, deck + 3.88) - .28 * shoulder;
  const ceiling = MathUtils.lerp(bridge, crown, MathUtils.smoothstep(-eye.z, 14.04, 15.33));
  const cover = entry * MathUtils.smoothstep(eye.z, -27.8, -26.6);
  eye.y = MathUtils.lerp(eye.y, Math.min(eye.y, ceiling), cover);
  return inward;
}
