// The yellow/black kerbs separate the ferry and the seedbed from Z-05.
// The turret keeps its full range along the western and southern lanes.
export function inLiveRange(p: {x:number; z:number}) {
  return p.z >= 18 && (p.x <= -12 || p.z >= 25);
}
