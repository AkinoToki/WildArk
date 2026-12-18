import { BufferGeometry, Float32BufferAttribute, Uint8BufferAttribute, Group, LOD, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { describe, it, expect } from 'vitest';
import { gardenLod, GardenParts } from '../src/east/GardenLod';
import { plantHouse } from '../src/east/HouseGarden';
import { vistas, type Frame } from '../src/visuals/VistaCamera';

function display() {
  const shell=new Group();
  plantHouse({shell,box(){},solid(){},fixtures:[],assemble(){}});
  shell.updateMatrixWorld();
  const mesh=shell.getObjectByName('Tree House · window boxes & meadow') as Mesh;
  const lod=mesh.parent as LOD;
  const camera=new PerspectiveCamera();
  const countAt=(x:number,y:number,z:number)=>{
    camera.position.set(x,y,z);
    camera.updateMatrixWorld();
    lod.update(camera);
    return mesh.visible ? mesh.geometry.drawRange.count/3 : 0;
  };
  return {mesh,lod,countAt};
}

describe('tree house planting',()=>{
  it('sorts whole folds without detaching their normals, colours or wind weights',()=>{
    const plants=new GardenParts(), vines=new GardenParts();
    plants.keep(3,43,44);
    vines.keep(6,67,68);
    const g=new BufferGeometry();
    const tri=[0,0,0, 1,0,0, 0,1,0];
    g.setAttribute('position',new Float32BufferAttribute([...tri,...tri.map(x=>x+2),...tri.map(x=>x+4)],3));
    g.setAttribute('color',new Float32BufferAttribute([...Array(9).fill(0),...Array(18).fill(1)],3));
    g.setAttribute('ivyFlex',new Uint8BufferAttribute([0,0,0,120,120,120,170,170,170],1,true));
    const mesh=new Mesh(g);
    const lod=gardenLod(mesh,plants,vines);
    const camera=new PerspectiveCamera();
    camera.position.set(0,0,55);
    camera.updateMatrixWorld();
    lod.update(camera);
    expect(g.drawRange).toEqual({start:0,count:6});
    const {position,color,ivyFlex,normal}=g.attributes;
    expect([0,3,6].map(i=>position.getX(i))).toEqual([2,4,0]);
    expect([0,3,6].map(i=>color.getX(i))).toEqual([1,1,0]);
    expect(Array.from(ivyFlex.array)).toEqual([120,120,120,170,170,170,0,0,0]);
    expect(ivyFlex.normalized).toBe(true);
    expect(normal.getZ(3)).toBeCloseTo(1);
  });

  it('keeps the whole planted facade at both office angles and saves shadow and colour work across the valley',()=>{
    const {mesh,lod,countAt}=display();
    const geometry=mesh.geometry;
    const full=geometry.attributes.position.count/3;
    expect(full).toBeGreaterThan(60000);
    expect(lod.children).toHaveLength(1);
    expect(mesh.customDepthMaterial).toBeDefined();
    expect(mesh.castShadow && mesh.receiveShadow).toBe(true);
    const at=({position:[x,y,z]}:Frame)=>countAt(x,y,z);
    for(const frame of [vistas[3].near,vistas[3].far]){
      expect(at(frame)).toBe(full);
    }
    const far=at(vistas[5].near);
    const dock=at(vistas[6].near);
    expect(at(vistas[6].far)).toBeLessThan(full*.8);
    expect(far).toBeLessThan(full*.06);
    expect(dock).toBeLessThan(full*.5);
    expect(dock).toBeGreaterThan(0);
    expect(countAt(76,29,5)).toBe(full);
    expect(mesh.geometry).toBe(geometry);
  });

  it('thins progressively, including directly overhead, and restores all the same buffers',()=>{
    const {mesh,countAt}=display();
    const g=mesh.geometry;
    const a=g.attributes;
    const p=a.position, flex=a.ivyFlex;
    expect(a.color.count).toBe(p.count);
    expect(a.ivyFlex.count).toBe(p.count);
    const center=g.boundingBox!.getCenter(new Vector3());
    let remaining=p.count/3, peak=0;
    for(let i=0;i<500;i++) {
      const count=countAt(center.x,center.y+i*.25,center.z);
      expect(Number.isInteger(count)).toBe(true);
      expect(count).toBeLessThanOrEqual(remaining);
      peak=Math.max(peak,remaining-count);
      remaining=count;
    }
    expect(peak).toBeLessThan(1250);
    expect(remaining).toBe(0);
    expect(mesh.visible).toBe(false);
    expect(countAt(76,1.9,12)).toBe(p.count/3);
    expect(g.attributes.position).toBe(p);
    expect(g.attributes.ivyFlex).toBe(flex);
  });
});
