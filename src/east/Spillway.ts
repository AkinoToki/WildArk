import * as T from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { SkyUniforms } from '../visuals/SkyField';
import { urbanPass } from './CityPass';
import { floodWall } from './FloodWall';
import { spillSurface } from './SpillSurface';
import { spillFlow } from './SpillFlow';
import { floodShore } from './FloodShore';

// A solid southern block in Overpass covers the spillway from most of the
// tramway. Test the angular limits of the entire wall and the spray against
// the near / far corners of that block. The water on the ground can still
// be visible through the gap, and the tower is taller than the apartments.
export function behindTenement(eye:T.Vector3) {
  const {x,y,z}=eye;
  if(x>=129.8 || y<.1 || y>16 || z>39) return false;
  const near=130.1-x,far=142.65-x;
  return z+(39.5-z)*far/(192-x)>29.5 && z+(52-z)*near/(146-x)<44.45
    && y+(23-y)*far/(168-x)<20;
}

export function buildSpillway(parent:T.Group,physics:PhysicsWorld,sky:SkyUniforms) {
  const works=new T.Group(), wall=new T.Group(), rocks=new T.Group();
  const bounds=new T.Box3(new T.Vector3(145,-1,25),new T.Vector3(193,23,52));
  const sockets=new T.Box3(new T.Vector3(146,-1,39.5),new T.Vector3(192,23,52));
  floodWall(wall,physics,sky);
  works.add(wall,rocks);
  parent.add(works);
  const wash=urbanPass==='paint' ? spillFlow(wall,sky) : undefined;
  if (urbanPass==='paint'){
    spillSurface(works,sky);
    floodShore(rocks);
  }
  return (eye:T.Vector3,frustum:T.Frustum)=>{
    const reach=bounds.distanceToPoint(eye);
    works.visible=reach<159 && frustum.intersectsBox(bounds);
    if(!works.visible) return;
    rocks.visible=reach<43;
    wall.visible=frustum.intersectsBox(sockets) && !behindTenement(eye);
    if(wall.visible) wash?.(sockets.distanceToPoint(eye));
  };
}
