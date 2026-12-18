import { MathUtils, type Vector3 } from 'three';
import { ROOF } from './HousePlan';

/** Authored camera volume, independent of the lazily loaded house mesh.
 * The visitor turns immediately after entering, while an outdoor-length
 * boom still extends through the glass. Start retracting on approach.
 * Keep more distance in the open central spans than at the stair turns.
 */
export function houseFraming({x,y,z}:Vector3, pitch:number) {
  if (x<62 || x>90 || z<-5 || z>22 || y>=ROOF+1.5) return 0;
  const approach = z>15
    ? 1-MathUtils.smoothstep(Math.hypot(Math.max(0,Math.abs(x-76)-2),z-15),0,7)
    : 1;
  const span = Math.min(z+5,15-z);
  const inside = 1-.25*MathUtils.smoothstep(span,3,6);
  // Looking down from the garden can put the orbit in the fig canopy.
  // Leave the horizon view open and shorten only the raised orbit.
  const canopy = MathUtils.smoothstep(pitch,.15,.63)*(1-MathUtils.smoothstep(y,ROOF,ROOF+1.5));
  return approach*MathUtils.lerp(inside,canopy,MathUtils.smoothstep(y,ROOF-1.2,ROOF));
}
