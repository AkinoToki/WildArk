import {it,expect} from 'vitest';
import {MeadowReactions,isGrass} from '../src/physics/MeadowReactions';
import {createRecoveryWorld, verifyConservation} from '../src/recovery/sim/engine';
import {emberGoal,pollPlates,raiseBeacon,hotPlate,coldPlate,vent} from '../src/recovery/sim/ember';
import {relayBox,latchShore} from '../src/recovery/sim/expedition';
import {resetMinePower} from '../src/recovery/sim/mineCircuit';
import {RecoveryStore,validateSnapshot} from '../src/recovery/storage/store';

const water={minX:-40,maxX:-12,minZ:-18,maxZ:14,surfaceY:.15};
const store=new RecoveryStore(null);
it.each([true,false])('samples real grass in either order, fire first = %s',first=>{
  const s=createRecoveryWorld(),m=new MeadowReactions(water);
  for(const p of [hotPlate,coldPlate])expect(isGrass(p.x,p.z,water)).toBe(true);
  expect(raiseBeacon(s,vent,true,false)).toBe(false);
  for(const fire of [first,!first]){
    expect(m.react(fire?'thermal':'cryo',fire?hotPlate:coldPlate,1.5)).toBeGreaterThan(0);
    expect(pollPlates(s,m,true)).toBeUndefined();
    expect(pollPlates(s,m,false)).toBeTruthy();
    expect(pollPlates(s,m,false)).toBeUndefined();
    m.reset();
  }
  expect(raiseBeacon(s,vent,false,true)).toBe(false);
  expect(raiseBeacon(s,hotPlate,false,false)).toBe(false);
  expect(raiseBeacon(s,vent,false,false)).toBe(true);
  expect(raiseBeacon(s,vent,true,false)).toBe(false);
  const loaded=store.importJson(store.exportJson(s)).snapshot!;
  expect(emberGoal(loaded).done).toBe(true);
  expect(loaded.expedition?.beacon).toBe('pair');
  expect(verifyConservation(loaded).ok).toBe(true);
  m.chimney=vent;
  expect(m.hasUpdraft({...vent,y:vent.y+8})).toBe(true);
  expect(m.hasUpdraft(hotPlate)).toBe(false);
  expect(m.touchesFire(vent)).toBe(false);
});
it('requires both a real flame and a powered link to substitute the administrator for cold',()=>{
  const s=createRecoveryWorld(),m=new MeadowReactions(water);
  m.react('cryo',hotPlate,1.6);
  expect(pollPlates(s,m,false)).toBeUndefined();
  m.reset();m.react('thermal',hotPlate,1.5);
  pollPlates(s,m,false);
  expect(raiseBeacon(s,vent,true,false)).toBe(false);
  s.brake04=s.drain04=true;
  resetMinePower(s);
  latchShore(s,relayBox,false,false);
  expect(raiseBeacon(s,vent,false,false)).toBe(false);
  expect(raiseBeacon(s,vent,true,false)).toBe(true);
  expect(s.expedition?.beacon).toBe('guide');
  expect(validateSnapshot(s).valid).toBe(true);
  delete s.power04;
  expect(validateSnapshot(s).valid).toBe(false);
});
