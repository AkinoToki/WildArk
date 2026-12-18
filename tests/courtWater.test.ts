import { describe, expect, it } from 'vitest';
import { BufferGeometry, Group, Mesh, ShaderMaterial } from 'three';
import { courtWater } from '../src/east/CourtWater';
import { canal } from '../src/east/CourtPlan';
import { getBrushField } from '../src/visuals/BrushField';
import { cloudUniforms } from '../src/visuals/CloudLight';
import { fieldWeather } from '../src/visuals/WeatherGround';

function fixture() {
  const group=new Group();
  const update=courtWater(group);
  expect(group.children).toHaveLength(1);
  const {geometry,material}=group.children[0] as Mesh<BufferGeometry,ShaderMaterial>;
  const {position,flow,uv}=geometry.attributes;
  return {update,material,geometry,position,flow,uv};
}

describe('空中水庭 · 屋顶引水',()=>{
  it('fits the round inlet and lands inside the channel at surface level',()=>{
    const {position,flow}=fixture();
    const jet=Array.from({length:position.count},(_,i)=>i).filter(i=>flow.getX(i)===2);
    const radii=jet.map(i=>Math.hypot(position.getX(i)-canal.x,position.getZ(i)-canal.inlet));
    const heights=jet.map(i=>position.getY(i));
    expect(Math.max(...radii)).toBeLessThan(.43);
    expect(Math.max(...heights)).toBeCloseTo(canal.spout,4);
    expect(Math.min(...heights)).toBeCloseTo(canal.water,4);
  });

  it('spills from the whole lip and falls under gravity clear of the building',()=>{
    const {position,flow,uv}=fixture();
    const edges:number[]=[];
    let low=Infinity;
    for(let i=0;i<position.count;i++) {
      if(flow.getX(i)!==1)continue;
      const t=uv.getY(i);
      expect(position.getY(i)).toBeCloseTo(canal.water-4.905*t*t,4);
      low=Math.min(low,position.getY(i));
      if(t===0){
        expect(position.getZ(i)).toBeCloseTo(canal.lip,4);
        edges.push(position.getX(i));
      } else expect(position.getZ(i)).toBeLessThan(canal.lip);
    }
    expect(low).toBeLessThan(5);
    expect(Math.min(...edges)).toBeCloseTo(canal.x-canal.width/2,4);
    expect(Math.max(...edges)).toBeCloseTo(canal.x+canal.width/2,4);
  });

  it('uses one transparent batch for ribbons, mist and spray with the shared weather clock',()=>{
    const {geometry,material,position,flow,update}=fixture();
    expect(geometry.index!.count/3).toBeLessThan(1200);
    expect(position.array.every(Number.isFinite)).toBe(true);
    expect(flow.count).toBe(position.count);
    expect(material.forceSinglePass).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.fog).toBe(true);
    const u=material.uniforms;
    expect(u.weather).toBe(fieldWeather);
    expect(u.waCloudTime).toBe(cloudUniforms.waCloudTime);
    expect(u.pigment.value).toBe(getBrushField());
    update(.1,1);
    update(97,0);
    expect(u.seconds.value).toBe(97);
    expect(u.daylight.value).toBe(0);
    expect(geometry.attributes.position).toBe(position);
  });
});
