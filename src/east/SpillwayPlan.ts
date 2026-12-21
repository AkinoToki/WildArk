// World metres. The original level apron and the construction grid remain
// continuous under a two-centimetre film. The flood wall is on the old rim.
export const spillway = {
  x:169, half:20.4, toe:28.1, back:48, cut:5.1, film:.018,
  islandZ:36.52, rx:3.48, rz:2.22,
  wallTop:11.2, bore:7.43, spacing:10.45, ladder:163.74,
} as const;

const { x, half, toe, back, cut, islandZ, rx, rz }=spillway;

// The normal one metre setback is greater than the controller's 79 cm
// reach. Let a player touch the rungs, then walk the cap between its pylons.
// Taper both ends back to the usual limit before the wall ends.
export function southLimit(px:number, y:number) {
  const rungs=Math.min(1,Math.max(0,1.44-Math.abs(px-spillway.ladder)));
  const walk=y>spillway.wallTop-.024 ? Math.min(2.48,Math.max(0,13.6-Math.abs(px-x))) : 0;
  return back-1+Math.max(.48*rungs,walk);
}

// This is wet paving, shallow enough for a frost slide. It has no buoyancy,
// floating ice, irrigation radius or claim on the lake water inventory.
export function inSpillway(p:{x:number;y:number;z:number}) {
  if (p.z<toe || p.z>=back || Math.abs(p.y)>.055) return false;
  const u=Math.abs(p.x-x);
  if (u>half || u+toe-p.z>half-cut) return false;
  return (u/rx)**2+((p.z-islandZ)/rz)**2>1;
}
