import { describe, expect, it } from 'vitest';
import { vistas } from '../src/visuals/VistaCamera';
import { PerspectiveCamera, Ray, Vector3 } from 'three';
import { OBB } from 'three/addons/math/OBB.js';
import { CityVolumes, bayMasses } from '../src/east/CityVolumes';

function volumes() {
  const city=new CityVolumes();
  bayMasses(city);
  const unit=new OBB(new Vector3(),new Vector3(.5,.5,.5));
  return city.matrices.map((matrix,i)=>({
    group:city.parcels[i*4],
    hanging:city.parcels[i*4+1]===6,
    bounds:unit.clone().applyMatrix4(matrix),
  }));
}

describe('破断楼群',()=>{
  it('ties every remnant back to its own core, even where two tilted envelopes overlap',()=>{
    const parts=volumes();
    const groups=new Set(parts.map(p=>p.group));
    expect(groups.size).toBeGreaterThanOrEqual(4);
    for(const group of groups){
      const solid=parts.filter(p=>p.group===group && !p.hanging);
      const connected=new Set(solid.filter(p=>p.bounds.center.y-p.bounds.halfSize.y<0));
      // Set iteration also visits newly reached neighbours. A hanging
      // plant cannot be the sole physical link between two floors.
      for(const a of connected) for(const b of solid){
        if(!connected.has(b) && a.bounds.intersectsOBB(b.bounds)) connected.add(b);
      }
      expect(connected.size).toBe(solid.length);
      const curtains=parts.filter(p=>p.group===group && p.hanging);
      expect(curtains.length).toBeGreaterThan(0);
      for(const {bounds} of curtains) {
        const up=new Vector3().setFromMatrix3Column(bounds.rotation,1);
        expect(up.y).toBeCloseTo(1,6);
        expect(solid.some(p=>p.bounds.intersectsOBB(bounds))).toBe(true);
      }
    }
  });
  it('breaks the three long outlines at the bay lookout with both real masonry and daylight',()=>{
    const shot=vistas[7].near;
    const camera=new PerspectiveCamera(shot.fov,16/9,.1,320);
    camera.position.fromArray(shot.position);
    camera.lookAt(new Vector3().fromArray(shot.target));
    camera.updateMatrixWorld();
    const parts=volumes().filter(p=>!p.hanging);
    // Sweep small strips in the 1440 × 810 framing. Ignore ivy, and
    // isolate each tower so the next building cannot fill a missing bay.
    function coverage(seed:number,x:number,top:number,bottom:number) {
      const solids=parts.filter(p=>p.group===seed);
      const ray=new Ray(camera.position),hit=new Vector3();
      let total=0,occupied=0;
      for(let u=x-4;u<=x+4;u+=2) for(let y=top;y<bottom;y+=3){
        ray.direction.set(u/720-1,1-y/405,0).unproject(camera).sub(camera.position).normalize();
        if(solids.some(p=>p.bounds.intersectRay(ray,hit))) occupied++;
        total++;
      }
      return occupied/total;
    }
    for(const ratio of [coverage(.27,676,60,171),coverage(.27,676,188,287),coverage(.85,435,95,315)]){
      expect(ratio).toBeGreaterThan(.28);
      expect(ratio).toBeLessThan(.82);
    }
    expect(coverage(.27,600,60,284)).toBeGreaterThan(.9);
  });

  it('leaves a through opening between the occupied floors behind the broken tramway',()=>{
    const parts=volumes().filter(p=>!p.hanging);
    // Sweep the west wing from the bay. The burnt-out floor still
    // contains isolated posts and cables but has no intact back wall.
    function hits(y:number) {
      let count=0;
      for(let x=158;x<164;x+=.25) {
        const ray=new Ray(new Vector3(x,y,70),new Vector3(0,0,1));
        if(parts.some(({bounds})=>{
          const hit=bounds.intersectRay(ray,new Vector3());
          return hit && hit.z<97;
        })) count++;
      }
      return count;
    }
    expect(hits(17)).toBeGreaterThan(21);
    for(const y of [24,25,26]) expect(hits(y)).toBeLessThan(12);
    expect(hits(35)).toBeGreaterThan(21);
  });
});
