import { urbanPass } from './CityPass';
import type { CityVolumes } from './CityVolumes';

// One sunken reservoir beyond the playable embankment. Unlike the inland
// city, the inner faces open into the same light well, with their feet in
// shadow. Negative layer numbers distinguish its limestone and water.
export function reservoirLots(x:number,z:number) {
  return (x>171 && x<212 && z<118 && z>75) || (x>146 && x<230 && z>118 && z<136);
}

// Shared roof planes keep the scrub rooted as the towers lean.
export const intakeTowers = [
  [176.9,97,6.24,7.1,38.7,.18,-.042], [184.8,102,6.75,8.4,56.6,.72,.021],
  [192.9,98,5.86,7.21,43.15,.56,.005], [204,94.8,6.6,7.9,51,.35,.018],
  [201.6,86.7,5.1,5.6,34,.8,-.074], [180.1,89.5,4.7,5.24,31.7,.31,.058],
] as const;

export function reservoir(city:CityVolumes) {
  const shelf=city.section(188,0,86,0,0,.46,-1,19);
  shelf(1,-20,4,37,11,26,0);
  shelf(2,10,5,38,17,28,1);
  // The lip overhangs tall, open intake bays.
  shelf(2,16.68,4.6,39,17.47,29,3);
  shelf(2,11,-8.4,39,12.2,4.5,3);
  for(const x of [-16,-10,-4,2,8,14,20])shelf(x,11,-9.46,1.58,17,1.98,3);
  shelf(3,14.15,-10.64,36,14.62,.54,4);
  shelf(21,-18,9,7,20.3,22,2);
  // Four stepped towers and a sheared stair core. Retain a gap between
  // the bridge and the prominent tower, visible from the old seat.
  for(const [x,z,w,d,top,seed,spin] of intakeTowers) {
    const wing=city.section(x,0,z,.07,spin,seed,-1,top);
    wing(0,-16,0,w,top-4.23,d,seed>.53?0:2);
    // Breach one corner of the crown, leaving narrow decks on two sides.
    const broken=seed>.43 && seed<.75;
    if(broken){
      wing(.43,top-4.31,1.12,w-.86,top,d-2.26,1);
      wing(w*.14,top-4.31,-d*.5+.61,w*.56,top-.71,1.44,0);
      wing(-w*.23,top-2.53,-d*.5+.3,w*.46,top-2.18,2.16,3,-.17);
    }else wing(.43,top-4.31,.53,w-.86,top,d-1.08,1);
    wing(w*.39,-5,0,1.46,top-.36,d+.62,3);
    if(urbanPass==='mass') continue;
    for(const u of [-.39,-.265,.025,.29])wing(w*u,17,-d*.5,.23,top-4.12,.62,3);
    wing(0,top-4.53,0,w+.61,top-3.84,d+.58,3);
    wing(.39,top-.34,.52,w-.43,top+.13,d-.58,3);
    wing(-w*.23,top-12,-d*.5-.31,w*.59,top-3.92,.52,6);
    if(seed>.45)wing(.58,top-7,-d*.5+.36,.57*w,top+.17,.77,6);
    if(broken){
      wing(-w*.39,top-3.1,-d*.5+.23,.21,top+.63,.22,4,-.174);
      wing(-w*.46,top-2.3,-d*.5+.36,.17,top+.39,.21,4,.03);
      wing(-w*.41,top-.19,.54,1.32,top+.52,d-.96,3);
    }
    if(seed<.4 || seed>.63) {
      wing(-w*.12,top-15.52,0,w+.11,top-15.2,d+.59,3);
      wing(-w*.24,top-20.9,-d*.5-.3,w*.53,top-15.09,.75,6);
    }
  }
  // Beyond the roofs a massive viaduct disappears into cloud.
  const ring=city.section(184,0,125,.048,0,.78,-1,57);
  ring(14,37.07,1.5,109,49.5,13,2);
  ring(4,48.7,1,92,51.1,14,3);
  ring(25,50.9,3,64,55.6,9,3);
  for(const x of [-35,-6,28,47])ring(x,-19,1,7,43,12,0);
  if(urbanPass==='mass')return;
  ring(15,40.33,-5.46,99,40.97,.139,4);
  ring(-23,49.8,0,3.4,54.9,4,3);
  ring(24,54.83,0,.31,58.19,.48,4,-.095);
  ring(23.48,57.16,0,1.31,57.36,.38,4,-.29);
  // Open arcade, missing walkway, and the flooded central garden.
  shelf(7.4,16.6,-7.9,17,18.26,2.8,3);
  shelf(-4.37,17.11,-6.27,7.72,18.04,5.72,3);
  shelf(-13.49,17,-.95,8.42,19.1,5.1,1);
  shelf(15,17,.43,7.18,19,6.25,3);
  shelf(10.75,17,.7,1.6,17.98,9.64,3);
  shelf(-5.13,17,4.9,10.6,18.02,2.1,3);
  shelf(.14,16.8,11,22.4,18.83,4.37,1);
  shelf(-4,9.3,-9.94,8,17.56,.97,6);
  shelf(12.49,5.8,-9.91,9.1,17.58,.91,6);
  shelf(6.12,10.71,-10.35,4.16,17.59,.81,6);
  shelf(-5.07,28.82,10,8.73,30.18,2.3,3,.094);
  shelf(.31,27.05,10,5.8,27.73,2.55,4,-.74);
  shelf(2.02,25.25,10,2.1,25.8,2.87,3);
  city.section(189,0,87,.039,0,.17,-2,17.72)(0,17.48,0,22.2,17.72,14.93,3);
}
