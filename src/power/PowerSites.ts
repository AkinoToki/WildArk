import { sampleWorldHeight } from '../world/WorldTerrain';

// Absolute survey metres. The station leaves the R47 bench, portal ramp and
// player spawn clear. The receiver sits on the west bank of the Maplevale ford.
function site(x:number,z:number):[number,number,number] {
  return [x,sampleWorldHeight(x,z),z];
}
export const CORE_POS=site(-111,-269.6);
export const PUMP_POS=site(115.5,-266);

// On the right shoulder, opposite the left-hand tower preview. The three
// stripes are a measuring aid, never a required slot or a placement snap.
export const LINE_MARKERS=[-54,3,60].map(x=>site(x,PUMP_POS[2]+4.7));
