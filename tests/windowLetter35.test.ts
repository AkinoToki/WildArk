import {expect,it} from 'vitest';
import {createRecoveryWorld} from '../src/recovery/sim/engine';
import {newHomestead,stations} from '../src/recovery/sim/homestead';
import {windowLetter,supplyTip} from '../src/recovery/view/WindowLetter';
import {reply,windowPost} from '../src/recovery/sim/oldTown';

it('provides one actionable prompt for the delivery, including when grain was grown before acceptance',()=>{
  const s=createRecoveryWorld(), h=newHomestead();
  const view=()=>windowLetter(s,h,windowPost);
  expect(view()).toContain('街角来信');
  expect(view()).not.toContain('data-window="pack"');
  h.windowRoute='garden';
  expect(view()).toContain('选址种田');
  h.cargo.grain=4;
  expect(view()).toContain('追踪交付');
  expect(view()).not.toContain('追踪并出发');
  delete h.windowRoute;
  h.stops[1].restored=true;
  expect(view()).toContain(reply);
  expect(view()).toContain('建同款风灯');
  expect(view()).not.toContain('交付');
});
it('links shortfalls to real supply posts including before the first pump',()=>{
  const h=newHomestead();
  expect(supplyTip(h,'shelter',stations[0])).toBe('');
  h.cargo.metal=0;
  expect(supplyTip(h,'shelter',stations[0])).toContain('旧城暖窗');
  h.cargo.seed=0;
  expect(supplyTip(h,'plot',stations[0])).toContain('寒湖种子库');
});
