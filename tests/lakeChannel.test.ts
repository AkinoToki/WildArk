import {describe,expect,it} from 'vitest';
import {createRecoveryWorld} from '../src/recovery/sim/engine';
import {
  fedByLake, flat, newHomestead, place, stations, tend, tickHomestead,
  useStation, validateHomestead, type HomesteadState,
} from '../src/recovery/sim/homestead';
import {channelFlowing, lakeIrrigates, onSilt, silt} from '../src/recovery/sim/lakeChannel';
import {successionRules} from '../src/recovery/sim/succession';

const at = {x:silt.x,z:silt.z,y:0,turn:0};
const feet = {...at,z:at.z+2.25};
function repair(h:HomesteadState) {
  expect(h.cargo.metal).toBe(3);
  useStation(h,0,stations[0]);
  expect(h.stops[0].restored).toBe(false);
  useStation(h,0,stations[0]);
  expect(h.cargo.metal).toBe(0);
  expect(h.stops[0].restored).toBe(true);
}
function step(h:HomesteadState,n:number) {
  for (let i=0;i<n;i++) tickHomestead(h,false);
}

describe('晴天 / 寒湖湖渠对照',()=>{
  it.each([
    ['repair',false],['clear',false],['repair',true],['clear',true],
  ] as const)('%s first, with flowers = %s',(first,flowers)=>{
    const save=createRecoveryWorld(), h:HomesteadState=save.homestead=newHomestead();
    expect(flat(at,stations[0])).toBeGreaterThan(12);
    expect(place(h,'plot',at,feet)).toBe('');
    if (flowers) expect(place(h,'flowers',{...at,x:at.x+2.25},feet)).toBe('');
    const plot=h.pieces[0];
    if (first==='repair') repair(h); else h.channelCleared=true;
    expect(channelFlowing(h)).toBe(false);
    step(h,240);
    expect(plot).toMatchObject({growth:0,waterMl:0,pollinated:0,boost:0});
    expect(h.ledger).toMatchObject({collectedMl:0,consumedMl:0});
    expect(h.succession?.sites[0]?.wetTicks ?? 0).toBe(0);
    if (first==='clear') repair(h); else h.channelCleared=true;
    expect(fedByLake(h,plot)).toBe(true);
    step(h,239);
    expect(plot.growth).toBe(239);
    expect(h.ledger.consumedMl).toBe(1195);
    step(h,1);
    expect(plot).toMatchObject({growth:240,pollinated:flowers?240:0,boost:0,waterMl:0});
    if (flowers) expect(h.succession?.sites[0]?.wetTicks).toBe(successionRules.retentionTicks);
    step(h,100);
    expect(h.ledger).toMatchObject({collectedMl:1200,consumedMl:1200});
    expect(h.flaskMl).toBe(2400);
    expect(validateHomestead(save)).toBe(true);
    tend(h,plot,feet);
    expect(h.cargo.grain).toBe(flowers?4:2);
    expect(h.ledger.harvests).toBe(1);
    expect(validateHomestead(save)).toBe(true);
  });

  it('keeps the original spring edge, slope tolerance and other dry fields independent',()=>{
    const h=newHomestead();
    const old={...stations[0],z:17,turn:0};
    const outside={...at,x:at.x-3.5};
    expect(place(h,'plot',old,feet)).toBe('');
    expect(place(h,'plot',outside,feet)).toBe('');
    expect(place(h,'plot',at,feet)).toBe('');
    repair(h);
    step(h,40);
    expect(h.pieces.map(p=>p.growth)).toEqual([40,0,0]);
    h.channelCleared=true;
    step(h,45);
    expect(h.pieces.map(p=>p.growth)).toEqual([85,0,45]);
    expect(h.ledger).toMatchObject({collectedMl:650,consumedMl:650});
    expect(onSilt(outside)).toBe(false);
    expect(lakeIrrigates(h,{...at,y:1.4})).toBe(true);
    expect(lakeIrrigates(h,{...at,y:1.401})).toBe(false);
    expect(lakeIrrigates(h,{...old,z:17.01})).toBe(false);
    expect(lakeIrrigates(h,{...old,y:1.401})).toBe(false);
  });

  it('leaves S6 data intact and rejects malformed progress',()=>{
    const save=createRecoveryWorld();
    save.homestead=newHomestead();
    expect(save.homestead.channelCleared).toBeUndefined();
    expect(validateHomestead(save)).toBe(true);
    for (const channelCleared of [null,1,'true',{}]) {
      expect(validateHomestead({...save,homestead:{...save.homestead,channelCleared} as HomesteadState})).toBe(false);
    }
  });
});
