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
