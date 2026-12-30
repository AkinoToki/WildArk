import { describe, it, expect } from 'vitest';
import { FrameWorkBudget, finishAssembly } from '../src/core/FrameWorkBudget';
import { assembleTerrain, terrainGeometry } from '../src/world/WorldTerrain';

describe('per-render-frame assembly budget',()=>{
  it('reserves foreground time and charges overruns before admitting background work',()=>{
    let now=0;
    const budget=new FrameWorkBudget(6,2,()=>now);
    budget.measure('background',()=>now+=4);
    expect(budget.remaining('background')).toBe(0);
    expect(budget.remaining('near')).toBe(2);
    budget.measure('near',()=>now+=3);
    expect(budget.remaining('near')).toBe(0);
    budget.beginFrame();
    budget.measure('near',()=>now+=3.5);
    expect(budget.remaining('background')).toBe(2.5);
    expect(()=>budget.measure('background',()=>{now+=3;throw Error('cancel');})).toThrow('cancel');
    expect(budget.remaining('near')).toBe(0);
    budget.beginFrame();
    expect(budget.remaining('background')).toBe(4);
  });

  it('builds identical terrain with pauses inside a tile or a synchronous drain',()=>{
    const tile={x:100,z:-200};
    for(const near of [true,false]) {
      const job=assembleTerrain(tile,near);
      for(let i=0;i<5;i++) expect(job.next().done).toBe(false);
      const a=finishAssembly(job), b=terrainGeometry(tile,near);
      for(const name of ['position','normal','color']) {
        const v=a.attributes[name].array, w=b.attributes[name].array;
        expect(v.length).toBe(w.length);
        expect(v.every((x,i)=>x===w[i])).toBe(true);
      }
      expect(a.index!.array.every((x,i)=>x===b.index!.array[i])).toBe(true);
      a.dispose(); b.dispose();
    }
  });
});
