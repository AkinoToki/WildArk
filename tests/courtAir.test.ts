import {describe,expect,it} from 'vitest';
import {Group,Mesh,ShaderMaterial,Vector3} from 'three';
import {courtAir} from '../src/east/CourtAir';
import {courtBanks} from '../src/east/CourtBanks';
import {CanyonBatch} from '../src/east/CanyonBatch';
import {fieldWeather} from '../src/visuals/WeatherGround';

describe('空中水庭 · 街谷光雾',()=>{
  it('keeps the shaft and haze in one weather-linked pass, disabled in the street and outside the canyon',()=>{
    const g=new Group(),update=courtAir(g);
    expect(g.children).toHaveLength(1);
    const mesh=g.children[0] as Mesh;
    const mat=mesh.material as ShaderMaterial;
    expect(mat.uniforms.weather).toBe(fieldWeather);
    expect(mat.forceSinglePass).toBe(true);
    expect(mat.depthWrite).toBe(false);
    const eye=new Vector3(123,2,25);
    update(0,1,eye);
    expect(mesh.visible).toBe(false);
    update(1,.72,eye.set(125,64,13));
    expect(mesh.visible).toBe(true);
    expect(mat.uniforms.day.value).toBe(.72);
    update(2,0,eye.set(45,56,14));
    expect(mesh.visible).toBe(false);
    expect(mat.uniforms.day.value).toBe(0);
  });
  it('keeps backdrop volumes beyond the playable bank with windows on the service towers',()=>{
    const shell=new CanyonBatch(),detail=new CanyonBatch(),g=new Group();
    courtBanks(shell,detail,false);
    shell.finish(g,'outer bank',false);
    detail.finish(g,'windows',false);
    const [base,windows]=g.children as Mesh[];
    for(const {geometry} of [base,windows]){
      geometry.computeBoundingBox();
      expect(geometry.boundingBox!.min.z).toBeGreaterThan(50);
      expect(geometry.attributes.position.array.every(Number.isFinite)).toBe(true);
    }
    const cells=windows.geometry.attributes.surfacePaint.array;
    expect(cells).toContain(6);
    expect(cells).not.toContain(8);
  });
});
