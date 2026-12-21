import { describe, expect, it, vi } from 'vitest';
import { Box3, Frustum, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { skyUniforms } from '../src/visuals/SkyField';
import { behindTenement, buildSpillway } from '../src/east/Spillway';
import { inSpillway, southLimit } from '../src/east/SpillwayPlan';
import type { PhysicsWorld } from '../src/physics/PhysicsWorld';

describe('白汀泄水堤',()=>{
  it('keeps foundations clear, steps up only at the lower ladder and confines the upper walk',()=>{
    const physics={addStaticBox:vi.fn()};
    const root=new Group();
    buildSpillway(root,physics as unknown as PhysicsWorld,skyUniforms());
    expect(physics.addStaticBox).toHaveBeenCalledOnce();
    const [at,half]=physics.addStaticBox.mock.calls[0];
    expect(at.z-half.z).toBeGreaterThanOrEqual(48);
    expect(at.y-half.y).toBeCloseTo(2.8);
    expect(southLimit(163.74,0)).toBeGreaterThan(47.25);
    expect(southLimit(169,0)).toBe(47);
    expect(southLimit(169,11.2)).toBeGreaterThan(48);
    expect(southLimit(139,11.2)).toBe(47);
    expect(southLimit(192,22)).toBe(47);
    const rocks=root.getObjectByName('白汀湾 · 水磨石与沉积带')!;
    expect(new Box3().setFromObject(rocks).max.y).toBeLessThan(.27);
  });

  it('aligns the wet stone with both corners and excludes the central landing',()=>{
    const wet=(x:number,z:number,y=0)=>inSpillway({x,y,z});
    expect(wet(159,34)).toBe(true);
    expect(wet(169,36)).toBe(false);
    expect(wet(169,34.1)).toBe(true);
    expect(wet(169,34.1,.31)).toBe(false);
    expect(wet(189,29)).toBe(false);
    expect(wet(149,29)).toBe(false);
    expect(wet(169,27.95)).toBe(false);
  });

  it('beds all three streams against the curved pipe and carries their cores to the pool',()=>{
    const root=new Group();
    buildSpillway(root,{addStaticBox:vi.fn()} as unknown as PhysicsWorld,skyUniforms());
    const spray=root.getObjectByName('白汀湾 · 泄洪与飞沫') as Mesh;
    const p=spray.geometry.getAttribute('position'), flow=spray.geometry.getAttribute('flow');
    for (const x of [158.55,169,179.45]) {
      const lip:number[]=[], plunge:number[]=[];
      for(let i=0;i<p.count;i++) {
        if (flow.getX(i)!==0 || Math.abs(p.getX(i)-x)>2) continue;
        if (Math.abs(p.getZ(i)-47.38)<.09) lip.push(p.getY(i));
        if(p.getY(i)<.1) plunge.push(p.getZ(i));
      }
      expect(lip.length).toBeGreaterThan(16);
      expect(Math.min(...lip)).toBeCloseTo(7.43-1.89,1);
      expect(Math.max(...lip)).toBeLessThan(7.43);
      expect(Math.max(...lip)-Math.min(...lip)).toBeGreaterThan(1.25);
      expect(plunge.length).toBeGreaterThan(16);
      expect(Math.min(...plunge)).toBeGreaterThan(43);
      expect(Math.max(...plunge)).toBeLessThan(46);
    }
  });

  it('retains the distant jet cores and reuses their buffers during a return to shore',()=>{
    const root=new Group();
    const update=buildSpillway(root,{addStaticBox:vi.fn()} as unknown as PhysicsWorld,skyUniforms());
    const camera=new PerspectiveCamera(63,1.777,.1,500);
    const active=(x:number,y:number,z:number)=>{
      camera.position.set(x,y,z);
      camera.lookAt(169,5,48);
      camera.updateMatrixWorld();
      update(camera.position,new Frustum().setFromProjectionMatrix(
        camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse)));
      const meshes:Mesh[]=[];
      root.traverseVisible(o=>{ if(o instanceof Mesh)meshes.push(o); });
      return meshes;
    };
    const near=active(168,1.3,28);
    expect(near.length).toBeLessThanOrEqual(4);
    const jet=near.find(o=>o.name.includes('飞沫'))!;
    const draw=jet.geometry.drawRange.count;
    for (const o of near) {
      for (const data of Object.values(o.geometry.attributes)) {
        expect(data.count).toBe(o.geometry.getAttribute('position').count);
        expect(data.array.every(Number.isFinite)).toBe(true);
      }
    }
    const far=active(170,14,-26);
    expect(far).toContain(jet);
    expect(jet.geometry.drawRange.count).toBeLessThan(draw/3);
    expect(jet.geometry.drawRange.start+jet.geometry.drawRange.count).toBe(jet.geometry.index!.count);
    expect(behindTenement(new Vector3(105,1,23))).toBe(true);
    expect(active(105,1,23)).not.toContain(jet);
    expect(active(125,65,14)).toContain(jet);
    expect(active(168,1.3,28)).toEqual(near);
    expect(jet.geometry.drawRange.count).toBe(draw);
  });
});
