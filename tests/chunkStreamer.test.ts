import { describe, it, expect, vi } from 'vitest';
import { Scene, Vector3 } from 'three';
import { FrameWorkBudget } from '../src/core/FrameWorkBudget';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { ChunkStreamer, chunkRange } from '../src/world/ChunkStreamer';
import { offsetOf, toWorld } from '../src/world/WorldRegistry';
import * as terrain from '../src/world/WorldTerrain';

const noop=()=>{};
const zero={x:0,z:0};
const down=new Vector3(0,-1,0);

async function exercise(run:(chunks:ChunkStreamer,p:PhysicsWorld)=>void,budget?:FrameWorkBudget) {
  const p=new PhysicsWorld(new Scene(),{
    onFloatingNumber:noop,onReactionLog:noop,onSound:noop,onSpRefill:noop,
  });
  await p.init();
  const chunks=new ChunkStreamer(p.scene,p,budget);
  try {
    run(chunks,p);
    chunks.dispose();
    expect(p.world.colliders.len()).toBe(0);
    expect(p.bodyByHandle.size).toBe(0);
    expect(p.scene.children).toHaveLength(0);
  } finally {
    chunks.dispose();
    p.world.free();
  }
}

describe('ChunkStreamer',()=>{
  it('uses the nearest tile edge and independent train and player radii',()=>{
    const range=(d:number,t?:number)=>chunkRange(zero,{x:200+d,z:20},t==null?undefined:{x:-t,z:30});
    expect(range(259.99)).toEqual({detail:'near',collision:true});
    expect(range(260)).toEqual({detail:'near',collision:false});
    expect(range(280)).toEqual({detail:'mid',collision:false});
    expect(range(649.99,120)).toEqual({detail:'mid',collision:false});
    expect(range(650,119.99)).toEqual({detail:'far',collision:true});
    expect(chunkRange(zero,{x:-200,z:-200})).toEqual({detail:'mid',collision:false});
  });

  it('keeps a stable queryable collider on a seam, rebases it and unloads it without resetting Rapier',()=>exercise((chunks,p)=>{
    const point={x:-100,z:0};
    chunks.update(point,zero);
    const hit=(x:number,z:number)=>p.raycast(new Vector3(x,30,z),down,45);
    const first=hit(-102,1)!;
    expect(first.body?.staticShell).toBe(true);
    expect(p.bodies).toHaveLength(0);
    expect(p.world.colliders.len()).toBe(p.bodyByHandle.size);
    const stats=chunks.stats();
    expect(stats.near+stats.mid+stats.far).toBe(42);
    expect(stats.trees).toBeGreaterThan(0);
    for(const x of [-100.01,-100,-99.99]) for(const z of [-.01,0,.01])
      expect(hit(x,z)?.point.y).toBeCloseTo(terrain.worldHeight(x,z),4);
    const origin=offsetOf('highlands');
    chunks.update(point,origin);
    expect(hit(-102-origin.x,1-origin.z)?.body).toBe(first.body);
    expect(chunks.stats()).toEqual(stats);
    const world=p.world;
    chunks.update({x:655,z:568},zero);
    expect(hit(-102,1)).toBeNull();
    expect(first.body?.state.destroyed).toBe(true);
    expect(p.world).toBe(world);
    const beforeTrain=chunks.stats();
    const renderGeometry=vi.spyOn(terrain,'assembleTerrain');
    try {
      chunks.update({x:655,z:568},zero,point);
      expect(renderGeometry).not.toHaveBeenCalled();
      expect(chunks.stats().collisionTriangles).toBeGreaterThan(beforeTrain.collisionTriangles);
      expect(chunks.stats().triangles).toBe(beforeTrain.triangles);
    } finally { renderGeometry.mockRestore(); }
    expect(hit(-102,1)?.point.y).toBeCloseTo(terrain.worldHeight(-102,1),4);
    expect(p.world.colliders.len()).toBe(p.bodyByHandle.size);
    chunks.update({x:655,z:568},zero);
    expect(chunks.stats()).toEqual(beforeTrain);
  }));

  it('preserves the local floor under load, cancels stale jobs and finishes the latest view',async()=>{
    let now=0, cost=1;
    const budget=new FrameWorkBudget(6,2,()=>now+=cost);
    await exercise((chunks,p)=>{
      const west={x:-630,z:-525},east={x:550,z:480};
      chunks.update(west,zero);
      const first=chunks.stats();
      expect(first.pending).toBeGreaterThan(0);
      expect(first.near).toBeGreaterThan(0);
      expect(p.raycast(new Vector3(west.x,24,west.z),down,30)?.point.y)
        .toBeCloseTo(terrain.sampleWorldHeight(west.x,west.z),4);
      // A second update within this frame may not buy another slice.
      chunks.update(west,zero);
      expect(chunks.stats()).toEqual(first);
      budget.beginFrame();
      chunks.update(west,zero);
      expect(budget.remaining('near')).toBe(0);
      p.clearDynamicWorld();
      chunks.update(east,zero);
      expect(chunks.stats().pending).toBeGreaterThan(0);
      expect(p.raycast(new Vector3(west.x,24,west.z),down,30)).toBeNull();
      cost=.02;
      for(let i=0;i<60 && chunks.stats().pending;i++) {
        budget.beginFrame();
        chunks.update(east,zero);
      }
      const stats=chunks.stats();
      expect(stats.pending).toBe(0);
      const desired=terrain.WORLD_CHUNKS.map(t=>chunkRange(t,east));
      for(const d of ['near','mid','far'] as const)
        expect(stats[d]).toBe(desired.filter(v=>v.detail===d).length);
      expect(stats.physics).toBe(desired.filter(v=>v.collision).length);
      expect(chunks.root.getObjectByName('高原地表 -700,-600')).toBeUndefined();
      // Leave partially constructed jobs for exercise() to cancel on dispose.
      chunks.update(west,zero);
      expect(chunks.stats().pending).toBeGreaterThan(0);
    },budget);
  });

  it('remounts exact floor openings after a world reset, without leaking old handles',()=>exercise((chunks,p)=>{
    for(const region of ['outpost07','quarry04','outpost07'] as const) {
      const location=toWorld(region,{x:53,z:-10});
      chunks.update(location,offsetOf(region));
      const ray=(x:number,z:number)=>p.raycast(new Vector3(x,1,z),down,3);
      expect(ray(53,-10)).toBeNull();
      expect(ray(50.01,-15.99)).toBeNull();
      for(const [x,z] of [[49.99,-10],[56.01,-10],[53,-16.01],[53,-3.99]])
        expect(ray(x,z)?.point.y).toBeCloseTo(0,4);
      expect(p.world.colliders.len()).toBe(p.bodyByHandle.size);
      p.clearDynamicWorld();
    }
    chunks.update(zero,zero);
    expect(p.raycast(new Vector3(0,30,0),down,45)?.body).toBeDefined();
  }));
});
