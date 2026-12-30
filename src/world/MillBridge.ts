// Absolute survey coordinates. The water meets the wider shoe of the
// central pier, while the coarse physics hull follows its concrete stem.
export const MILL_BRIDGE = {
  x:120, z:-375, deck:19, halfSpan:144, spacing:36,
  width:6.8, stemWidth:4.8, stemDepth:6, shoeWidth:5.43, shoeDepth:6.66,
} as const;

/** Distance to the span, shared by physics, the live mill and the skyline. */
export function distanceToMillBridge(p:{x:number;z:number}) {
  return Math.hypot(Math.max(0,Math.abs(p.x-MILL_BRIDGE.x)-MILL_BRIDGE.halfSpan),p.z-MILL_BRIDGE.z);
}
