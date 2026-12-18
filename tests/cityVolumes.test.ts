import * as T from 'three';
import { describe,expect,it } from 'vitest';
import { canyonTowers, coastalCity } from '../src/east/CoastalCity';
import { streetCrowns,streetFloor } from '../src/east/CityVolumes';
import { EAST_WALL } from '../src/east/Bounds';
import { getBrushField } from '../src/visuals/BrushField';
import { vistas } from '../src/visuals/VistaCamera';

const cube=new T.Box3(new T.Vector3(-.5,-.5,-.5),new T.Vector3(.5,.5,.5));

describe('东线巨构',()=>{
  it('clears the player zone even at the outer corners of inclined spans and ivy',()=>{
    const coast=coastalCity(new T.Group(),{value:0}),frame=new T.Matrix4();
    const style=coast.geometry.getAttribute('parcel');
    const walls=new Set<number>();
    let pendants=0;
    for(let i=0;i<coast.count;i++){
      coast.getMatrixAt(i,frame);
      const bounds=cube.clone().applyMatrix4(frame);
      if (bounds.min.x<=EAST_WALL && bounds.min.z<=70) throw Error('Offshore piece '+i);
      if(style.getY(i)===6) pendants++;
      if (style.getY(i)<3 && bounds.max.y>60) walls.add(style.getX(i));
    }
    expect(walls.size).toBeGreaterThanOrEqual(4);
    expect(pendants).toBeGreaterThan(0);
    expect(coast.geometry.index?.count).toBe(36);
  });
  it('keeps air between the bridge ends and a massive silhouette on either side',()=>{
    const coast=coastalCity(new T.Group(),{value:0});
    const eye=new T.Vector3().fromArray(vistas[7].near.position);
    const ray=new T.Raycaster();
    function intersects(x:number,y:number,z:number){
      ray.set(eye,new T.Vector3(x,y,z).sub(eye).normalize());
      ray.far=130;
      return ray.intersectObject(coast).length>0;
    }
    expect(intersects(184,54,72)).toBe(false);
    expect(intersects(151,54,85)).toBe(true);
    expect(intersects(224,54,65)).toBe(true);
  });
  it('maps the same stone and glass to both batches with two solid street extensions',()=>{
    const parent=new T.Group(),lamps={value:.42},m=new T.Matrix4();
    const near=canyonTowers(parent,lamps),far=coastalCity(parent,lamps);
    expect(near.material.uniforms.pigment.value).toBe(getBrushField());
    expect(near.material.uniforms.lamps).toBe(far.material.uniforms.lamps);
    expect(near.castShadow).toBe(true);
    const glazing=near.geometry.getAttribute('parcel');
    let wings=0;
    for(let i=0;i<near.count;i++){
      if(glazing.getY(i)>2)continue;
      near.getMatrixAt(i,m);
      const wall=cube.clone().applyMatrix4(m);
      const site=streetCrowns[wings++];
      expect(wall.min.y).toBeCloseTo(site.floors*streetFloor,4);
      expect(wall.max.y).toBeCloseTo(site.top,4);
      expect(wall.max.z-wall.min.z).toBeCloseTo(site.d,4);
    }
    expect(wings).toBe(2);
    expect(near.count*12).toBeLessThan(600);
  });
});
