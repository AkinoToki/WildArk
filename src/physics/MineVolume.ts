import type {Vector3} from 'three';

type Point = Pick<Vector3,'x'|'y'|'z'>;

// These coordinates describe the underground cut only. The surface and the
// southern extension retain their independent world limits.
export function inDeepMine({x,y,z}: Point) {
  if (y > -1 || y < -39) return false;
  return (x>=59.8 && x<=74.5 && z>=-37 && z<=-32 && y>=-14)
    || (x>=69 && x<=78 && z>=-37 && z<=-10 && y>=-14)
    || (x>=77 && x<=165 && z>=-45 && z<=20);
}

export function inMine(p:Point) {
  const {x,y,z}=p;
  if (y>.1) return false;
  return (y>=-9 && ((x>=49.9 && x<=56.1 && z>=-26.6 && z<=-3.8)
    || (x>=45.65 && x<=60.4 && z>=-45.2 && z<=-25.5))) || inDeepMine(p);
}

// Flat, permanent stretches of the public walkways with a setback from every
// edge. Excludes the scale, tracks, lift, retractable spans and machine hull.
export function onMineLanding({x,y,z}:Point) {
  if (Math.abs(y+12)<.06) return (x>78 && x<85 && z>-30 && z< -10)
    || (x>79 && x<96 && z> -31.8 && z< -29)
    || (x>93 && x<97 && z> -39.6 && z< -31)
    || (x>99 && x<132 && z> -40.1 && z< -37.3)
    || (x>=132 && x<162 && z> -38.6 && z< -33.3);
  if (Math.abs(y+20)<.06) return x>152.3 && x<156.9 && z> -14.7 && z< -9.3;
  if (Math.abs(y+22)<.06) return (x>78.5 && x<96 && z>7.3 && z<8.65)
    || (x>93 && x<104.5 && z>10.2 && z<15);
  return Math.abs(y+27)<.06 && x>119 && x<162 && z>9.4 && z<12.25;
}
