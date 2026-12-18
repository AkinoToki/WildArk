import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { lightDock } from '../src/east/DockLight';
import { TransitFabric } from '../src/visuals/TransitFabric';
import { fieldWeather } from '../src/visuals/WeatherGround';

function layOut() {
  const group=new T.Group();
  const ship=new TransitFabric();
  ship.box(0,0,0,1,1,1,0x917788);
  const deck=ship.mesh(new T.Vector3()).material;
  const update=lightDock(group,[deck]);
  const shafts=group.getObjectByName('船坞 · 天光') as T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
  const dust=group.getObjectByName('船坞 · 光尘') as T.Points<T.BufferGeometry,T.ShaderMaterial>;
  return {group,deck,update,shafts,dust};
}

describe('Light through the broken gantry',()=>{
  it('fits each shaft and all drifting specks inside the same three projected openings',()=>{
    const {group,shafts,dust}=layOut();
    const planes=shafts.geometry.getAttribute('position');
    const motes=dust.geometry.getAttribute('position');
    expect(planes.count).toBe(18);
    expect(motes.count).toBe(555);
    for(const [attr,spread] of [[planes,.001],[motes,2.15]] as const) {
      for(let i=0;i<attr.count;i++) {
        const slot=78+14*Math.floor(3*i/attr.count);
        const projected=attr.getX(i)+.23*(attr.getZ(i)+28)-.32*(14-attr.getY(i));
        expect(Math.abs(projected-slot)).toBeLessThanOrEqual(spread);
      }
    }
    expect(shafts.material.depthWrite).toBe(false);
    expect(shafts.material.forceSinglePass).toBe(true);
    expect(group.children.some(o=>o instanceof T.Light)).toBe(false);
  });
  it('uses one live daylight and weather state on the painted ship, mist, dust and tide',()=>{
    const {group,deck,shafts,update,dust}=layOut();
    const tide=group.getObjectByName('船坞 · 潮水') as T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
    const shader={...T.ShaderLib.standard,uniforms:{}} as T.WebGLProgramParametersWithUniforms;
    deck.onBeforeCompile(shader,{} as T.WebGLRenderer);
    expect(shader.fragmentShader).toContain('vec3 wfWorld =');
    expect(shader.fragmentShader).toContain('dockLight(wfWorld)');
    expect(shader.uniforms.dockWeather).toBe(fieldWeather);
    for(const m of [shafts.material,dust.material,tide.material]){
      expect(m.uniforms.daylight).toBe(shader.uniforms.dockSun);
      expect(m.uniforms.dockWeather).toBe(fieldWeather);
    }
    const dustPositions=dust.geometry.getAttribute('position').array.slice();
    const version=deck.version;
    for(const day of [1,.25,0,1]){
      update(88.4+day,day);
      expect(shader.uniforms.dockSun.value).toBe(day);
      expect(dust.material.uniforms.clock.value).toBe(88.4+day);
    }
    expect(deck.version).toBe(version);
    expect(dust.geometry.getAttribute('position').array).toEqual(dustPositions);
  });
});
