import {describe,expect,it} from 'vitest';
import {Group,InstancedMesh,Matrix4,Scene,Mesh,PerspectiveCamera,ShaderMaterial} from 'three';
import {growHouseTree} from '../src/east/HouseTree';
import {canyonTowers,coastalCity} from '../src/east/CoastalCity';
import {plantVerge} from '../src/east/TerraceMeadow';
import {tuft} from '../src/visuals/MeadowPlants';

describe('东线街谷',()=>{
  it('shares scene fog with the garden and upper floors without fogging the distant sky twice',()=>{
    const root=new Group(),lamps={value:0};
    growHouseTree(root,new Scene());
    const crown=root.getObjectByName('Roof fig · crown') as Mesh;
    const tower=canyonTowers(root,lamps);
    for(const mat of [crown.material as ShaderMaterial,tower.material]){
      expect(mat.fog).toBe(true);
      expect(mat.uniforms.fogDensity).toBeDefined();
      expect(mat.vertexShader).toContain('#include <fog_vertex>');
      expect(mat.fragmentShader).toContain('#include <fog_fragment>');
    }
    expect(coastalCity(root,lamps).material.fog).toBe(false);
  });
  it('skips the eastern meadow facing away at the lake and restores it on turning back',()=>{
    const root=new Group(), camera=new PerspectiveCamera(60,16/9,.1,320);
    plantVerge(root);
    camera.position.set(-5.25,5.59,29.26);
    for (const name of ['旧城 · 风草','旧城 · 风花']) {
      const batch=root.getObjectByName(name) as InstancedMesh;
      const count=batch.count, geometry=batch.geometry, range={...geometry.drawRange};
      const render=(x:number,z:number)=>{
        camera.lookAt(x,1,z);
        camera.updateMatrixWorld();
        batch.onBeforeRender(...[null,null,camera] as unknown as Parameters<typeof batch.onBeforeRender>);
        return batch.count;
      };
      expect(render(-7.09,22.31)).toBe(0);
      expect(render(52,27)).toBe(count);
      expect(render(-12,31)).toBe(0);
      expect(render(51,-7)).toBe(count);
      expect(geometry.drawRange).toEqual(range);
      expect(geometry).toBe(tuft(name.endsWith('花')));
    }
  });
  it('uses the sandbox plant prototypes and keeps the lobby, door and rail bed clear of tall plants',()=>{
    const root=new Group(),m=new Matrix4();
    plantVerge(root);
    let street=0,west=0;
    for(const flower of [false,true]){
      const batch=root.getObjectByName(flower?'旧城 · 风花':'旧城 · 风草') as InstancedMesh;
      expect(batch.geometry).toBe(tuft(flower));
      expect(batch.count).toBeGreaterThan(0);
      for(let i=0;i<batch.count;i++){
        batch.getMatrixAt(i,m);
        const {12:x,13:y,14:z,5:h}=m.elements;
        if(!Number.isFinite(x+y+z+h)|| (x>=61 && x<=91 && z<15.9 && z>-5.5) ||
          (Math.abs(x-76)<2 && z>15 && z<23) || (Math.abs(z-23)<1.6 && h>.24))throw Error('Blocked path '+i);
        if(x<96)west++;
        if(x>100 && Math.abs(z-23)<6)street++;
      }
    }
    expect(street).toBeGreaterThan(500);
    expect(west).toBeGreaterThan(1800);
  });
});
