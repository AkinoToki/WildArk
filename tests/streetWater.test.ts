import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { StreetWater } from '../src/east/StreetWater';

const p=(x:number,h=0)=>new Vector3(x,h,23);

describe('street and spillway water contacts',()=>{
  it('leaves short alternating marks on the ground and no wake in the air or at rest',()=>{
    const water=new StreetWater();
    const active=()=>water.steps.filter(s=>s.w>0);
    water.update(.02,p(120),true);
    expect(active()).toHaveLength(0);
    water.update(.02,p(120.5),true);
    water.update(.02,p(121),true);
    water.update(.02,p(121.95),true);
    expect(active()).toHaveLength(2);
    expect((water.steps[0].y-23)*(water.steps[1].y-23)).toBeLessThan(0);
    water.update(.12,p(122,1.5),true);
    water.update(.6,p(123.4,1.6),true);
    expect(active()).toHaveLength(2);
    water.update(.4,p(123.4,.04),true);
    expect(active()).toHaveLength(1);
    expect(active()[0].w).toBe(1);
    water.update(1,p(123.4),true);
    expect(active()).toHaveLength(0);
  });

  it('clears the trail on reset and keeps only the reflected figure in a stationary vista',()=>{
    const water=new StreetWater();
    water.update(.03,p(110),true);
    water.update(.03,p(111),true);
    expect(water.steps[0].w).toBeGreaterThan(0);
    water.update(.03,p(178),true);
    expect(water.steps.some(s=>s.w)).toBe(false);
    water.update(.03,p(179),false);
    expect(water.actor.toArray()).toEqual([179,0,23,1]);
    expect(water.steps.some(s=>s.w)).toBe(false);
    water.update(.03,null,false);
    expect(water.actor.w).toBe(0);
  });

  it('emits the same number of marks along a short walk at 30 and 60 Hz',()=>{
    function walk(fps:number) {
      const water=new StreetWater();
      let contacts=0;
      for(let i=0;i<=fps*2;i++) {
        water.update(1/fps,p(110+i*6/fps),true);
        contacts+=water.steps.filter(s=>s.z===0 && s.w>0).length;
      }
      return contacts;
    }
    expect(walk(30)).toBe(13);
    expect(walk(60)).toBe(walk(30));
  });
});
