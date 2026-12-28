import { expect,it } from 'vitest';
import { FirstWalk } from '../src/ui/FirstWalk';
const field={x:0,z:0,phase:'thermal' as const,nearLake:false,relays:0,reached:false,casting:false,aiming:false,free:false};
it('reacts to movement, aiming and real relay latches, even a crate-first solution',()=>{
  const tips=new FirstWalk();
  tips.start('field',false,0,0);
  expect(tips.step(.1,field)).toContain('WASD');
  expect(tips.step(.1,field)).toBeUndefined();
  expect(tips.step(.1,{...field,z:4})).toContain('浮环');
  expect(tips.step(.1,{...field,z:4,phase:'cryo'})).toContain('造冰');
  expect(tips.step(.1,{...field,z:4,phase:'kinetic'})).toContain('木箱');
  expect(tips.step(.1,{...field,nearLake:true,phase:'cryo',aiming:true})).toContain('左键');
  expect(tips.step(20,{...field,nearLake:true})).toContain('木箱');
  expect(tips.step(.1,{...field,nearLake:true,phase:'kinetic'})).toContain('站在木箱后');
  expect(tips.step(.1,{...field,relays:1})).toContain('外勤');
  expect(tips.step(.1,field)).toBeUndefined();
});
it('respects veterans, direct entry and a free exploration choice',()=>{
  const tips=new FirstWalk();
  tips.start('lake',true,0,0);expect(tips.step(.1,field)).toBeUndefined();
  tips.start('mine',false,0,0);expect(tips.step(.1,field)).toBeUndefined();
  tips.start('field',false,0,0);expect(tips.step(.1,{...field,free:true})).toBeUndefined();
  expect(tips.step(.1,field)).toBeUndefined();
});
it('keeps one goal until the bridge is physically on, then offers the broadcast once',()=>{
 const tips=new FirstWalk();
 tips.start('field',false,0,0);
 for(const relays of [1,2,3]){
   const s={...field,relays};
   const tip=tips.step(.1,s);
   expect(tip).toContain(relays===3?'按 F':relays+'/3');
   expect(tip).not.toMatch(/广播|面包|终端/);
   expect(tips.step(.1,s)).toBeUndefined();
 }
 expect(tips.step(.1,{...field,reached:true,relays:3})).toContain('广播');
 expect(tips.step(.1,field)).toBeUndefined();
});
