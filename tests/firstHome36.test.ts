import {expect,it} from 'vitest';
import {createRecoveryWorld} from '../src/recovery/sim/engine';
import {newHomestead} from '../src/recovery/sim/homestead';
import {buildStudio,dismantle,studioCost,validLayout} from '../src/recovery/sim/studio';
import {buildingBill,firstHome} from '../src/recovery/sim/firstHome';
import {diningTable,homeOptions} from '../src/recovery/world/HomeActions';
import {validateSnapshot} from '../src/recovery/storage/store';

it.each([true,false])('previews a buildable house with a walkable bedroom and a usable table, compact %s',small=>{
  const s=createRecoveryWorld(),h=newHomestead();
  s.homestead=h;
  const before=structuredClone(h);
  const at={x:14,y:0,z:28,turn:0},feet={...at,z:32};
  const {design,items}=firstHome(small);
  expect(validLayout(design,items)).toBe(true);
  expect(buildingBill(h,design,feet).some(p=>p.gap)).toBe(false);
  expect(h).toEqual(before);
  expect(buildStudio(h,design,at,feet,items)).toBe('');
  const home=h.studios![0];
  expect(h.cargo.wood).toBe(before.cargo.wood-studioCost(design).wood!);
  expect(diningTable(home,home.items.find(f=>f.kind==='chair')!)).toBeTruthy();
  expect(homeOptions(home,{x:-.5,z:0},0,s).map(a=>a.action)).toContain('sleep');
  expect(validateSnapshot(s)).toEqual({valid:true});
  dismantle(h,home.id,feet);
  expect(h.cargo).toEqual(before.cargo);
  dismantle(h,home.id,feet);
  expect(h.cargo).toEqual(before.cargo);
});
it('reports sources and never spends on a failed proposal',()=>{
  const h=newHomestead(); h.cargo.metal=0;
  const {design,items}=firstHome(true);
  const at={x:14,y:0,z:28,turn:0},feet={...at,z:32};
  expect(buildingBill(h,design,feet).find(c=>c.gap)?.source).toContain('旧城暖窗');
  const before=structuredClone(h);
  expect(buildStudio(h,design,at,feet,items)).toContain('缺');
  expect(h).toEqual(before);
});
