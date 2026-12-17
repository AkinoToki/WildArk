import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { EnergyCircuit, PHASE_ORDER } from '../src/arts/EnergyCircuit';
import { readLandmark } from '../src/ui/Compass';

describe('Highland rewards', () => {
  it.each([false, true])('grants the same SKY+ upgrade after early collection = %s', early => {
    const energy = new EnergyCircuit();
    if (early) energy.collectCore(false);
    for (const phase of PHASE_ORDER) expect(energy.getCost(phase,'t2')).toBe(early ? 6 : 12);
    energy.collectCore(true);
    for (const phase of PHASE_ORDER) {
      expect(energy.getCost(phase,'t1')).toBe(4);
      expect(energy.getCost(phase,'t2')).toBe(3);
      const sp = energy.getSp(phase);
      expect(energy.trySpend(phase,'t2')).toBe(true);
      expect(energy.getSp(phase)).toBe(sp-3);
    }
    energy.resetAll(); // Restoring SP alone must not discard a core.
    expect(energy.getCost('kinetic','t2')).toBe(3);
    energy.resetCore();
    expect(energy.resonanceCoreUnlocked).toBe(false);
    expect(energy.getCost('kinetic','t2')).toBe(12);
  });

  it('shows the renewed SKY pickup even if the first one was taken', () => {
    const mark = {id:'sky',shortCode:'SKY',position:new Vector3(0,15.2,-6),label:'SKY',color:'#fff'};
    const feet = new Vector3(0,0,-6);
    expect(readLandmark(mark,feet,0,true)).toBeNull();
    expect(readLandmark({...mark,refreshed:true},feet,0,true)?.label).toBe('SKY+ ↑15m');
    expect(readLandmark({...mark,id:'tower',shortCode:'Z-04',complete:true},feet,0,true)?.label).toBe('✓Z-04 0m');
  });
});
