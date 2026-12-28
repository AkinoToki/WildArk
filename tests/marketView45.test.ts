import {expect,it} from 'vitest';
import {Scene} from 'three';
import {newDistrict} from '../src/recovery/sim/district';
import {newRoster,residents,type Resident} from '../src/recovery/sim/roster';
import {createRecoveryWorld} from '../src/recovery/sim/engine';
import {newHomestead} from '../src/recovery/sim/homestead';
import {newClimate,selectPhase} from '../src/recovery/sim/climate';
import {household} from '../src/recovery/sim/neighborhood';
import {StreetNeighbors} from '../src/recovery/world/Neighbors';
import {streetWalk,passing} from '../src/recovery/world/StreetWalk';
import {mealPlace,stall,bench} from '../src/recovery/sim/market';

function sceneState(){
  const s=createRecoveryWorld();
  s.homestead=newHomestead();s.homestead.stops[1].restored=true;
  s.roster={...newRoster(),stage:'closed',trips:2};
  s.district={...newDistrict(0),enabled:true,built:3};
  s.climate=newClimate();
  return s;
}
it('uses continuous, reload-stable four-person movement over all four changes of shift',()=>{
  const s=sceneState();
  for(const who of Object.keys(residents) as Resident[]){
    let previous=streetWalk(s,who)!;
    for(let t=0;t<1201;t++){
      s.district!.elapsed=t;
      const a=streetWalk(s,who)!;
      if(t%50===0)expect(streetWalk(structuredClone(s),who)).toEqual(a);
      expect(Math.hypot(a.x-previous.x,a.z-previous.z)).toBeLessThan(.55);
      previous=a;
    }
  }
  s.district!.elapsed=60;
  expect(passing(s,streetWalk(s,'patrol')!)?.name).toBe('巡防员');
  s.roster!.stage='booked';
  expect(streetWalk(s,'helper')).toBeUndefined();
});
it('shows the correct number of meals, evening light and milestone banner and clears them across slots',()=>{
  const s=sceneState(),scene=new Scene(),view=new StreetNeighbors(scene);
  const n=s.homestead!.neighbors=household();
  n.market={work:0,queued:0,cooked:2,shared:0,eaten:0,since:800};
  const active=(name:string)=>scene.children.filter(m=>m.visible&&m.name===name).length;
  view.update(s,stall,false);
  expect(active('留碗')).toBe(2);
  expect(active('暖窗开市旗')).toBe(0);
  expect(active('早餐摊 · 檐灯')).toBe(0);
  for(const who of Object.values(residents))expect(active(who)).toBe(1);
  selectPhase(s.climate!,'night');n.market.shared++;
  view.update(s,bench,false);
  expect(active('留碗')).toBe(1);
  expect(active('暖窗开市旗')).toBe(1);
  expect(active('早餐摊 · 檐灯')).toBe(1);
  const count=scene.children.length;
  view.update(s,bench,true);
  expect(scene.children.some(m=>m.visible)).toBe(false);
  view.update(s,stall,false);
  expect(scene.children).toHaveLength(count);
  delete s.district;delete n.market;
  view.update(s,stall,false);
  expect(active('街坊志愿者')+active('巡防员')+active('早餐摊 · 檐灯')+active('留碗')).toBe(0);
});
it('keeps both meal points separate from the supply window',()=>{
  expect(mealPlace({x:110,y:0,z:24})).toBeUndefined();
  expect(mealPlace({...bench,z:21})).toEqual(bench);
  expect(mealPlace({...stall,z:21})).toEqual(stall);
  expect(mealPlace({...stall,y:3})).toBeUndefined();
});
