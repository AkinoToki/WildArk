import type { Vector3 } from 'three';

// A broad western turn clears the towers. The eastern end flattens so the
// flukes pass between the two tilted arches. Omit the breathing displacement
// when tracking with a lens to keep the horizon steady.
export function whalePosition(out:Vector3,seconds:number,breathing=true) {
  const a=seconds*.065, s=Math.sin(a), c=Math.cos(a);
  return out.set(171+17*s-7*s*s,28.3+10*s*s+2*(1-c)+(breathing?1.14*Math.sin(seconds*.51):0),-35-5.5*c);
}
