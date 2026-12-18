import { Group, Mesh, Points, ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { houseLight } from '../src/east/HouseLight';
import { tea } from '../src/east/HouseInterior';

describe('Tree House interior light',()=>{
  it('shares weather with the motes and extinguishes shafts but keeps lamp pools at night',()=>{
    const room=new Group();
    const set=houseLight(room);
    const sheets=room.children[0] as Mesh;
    const dust=room.children[1] as Points;
    expect(room.children).toHaveLength(2);
    expect(sheets.isMesh && dust.isPoints).toBe(true);
    const glaze=sheets.material as ShaderMaterial;
    const motes=dust.material as ShaderMaterial;
    expect(glaze.uniforms.sky).toBe(motes.uniforms.sky);
    expect(glaze.forceSinglePass).toBe(true);
    expect(glaze.depthWrite || motes.depthWrite).toBe(false);
    set(2,1,0,76,1,12);
    expect(glaze.uniforms.sky.value).toBe(1);
    set(3,1,1,76,1,12);
    expect(glaze.uniforms.sky.value).toBeCloseTo(.03);
    set(4,0,0,76,1,12);
    expect(glaze.uniforms.sky.value).toBe(0);
    expect(glaze.uniforms.weight.value).toBe(1);
    expect(motes.uniforms.clock.value).toBe(4);
    expect(sheets.visible).toBe(true);
  });

  it('keeps particles local to the three floors and reuses both batches when the viewer returns',()=>{
    const room=new Group();
    const set=houseLight(room);
    const [sheets,dust]=room.children;
    const geometry=(dust as Points).geometry;
    const p=geometry.getAttribute('position');
    const a=geometry.getAttribute('aSeed');
    for(let i=0;i<p.count;i++){
      if(a.getY(i)>0) {
        expect([p.getX(i),p.getY(i),p.getZ(i)].map(v=>+v.toFixed(3))).toEqual([tea.x,tea.y,tea.z]);
      } else {
        expect(p.getY(i)%4.5).toBeGreaterThan(.25);
        expect(p.getY(i)%4.5).toBeLessThan(3.6);
        expect(p.getZ(i)).toBeGreaterThan(-4.5);
      }
    }
    set(1,1,0,170,13,-26);
    expect(sheets.visible || dust.visible).toBe(false);
    set(2,1,0,76,2.6,13.4);
    expect(sheets.visible && dust.visible).toBe(true);
    expect((dust as Points).geometry.getAttribute('position')).toBe(p);
  });
});
