import { describe, expect, it } from 'vitest';
import { actionHint } from '../src/ui/PrtsHud';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { compassLane, compassX } from '../src/ui/Compass';
import { phaseReadout } from '../src/ui/PhaseDisplay';

describe('PRTS compass overlay', () => {
  it('crosses north in the shorter direction and keeps the bearing at the centre', () => {
    expect(compassX(0,360,520)).toBe(50);
    expect(compassX(1,359,520)).toBeCloseTo(compassX(2,0,520));
    expect(compassX(-179,179,520)).toBeGreaterThan(50);
    expect(compassX(175,-178,520)).toBeLessThan(50);
    expect(compassX(71,0,520)).toBe(-1);
    expect(compassX(0,0,0)).toBe(-1);
  });

  it.each([304,396,550])('keeps shared bearings readable at %i CSS pixels', width => {
    const rows: number[][] = [[],[]];
    expect(compassLane(rows,-1,width)).toBe(-1);
    expect(compassLane(rows,50,width)).toBe(0);
    expect(compassLane(rows,50,width)).toBe(1);
    expect(compassLane(rows,50+85*100/width,width)).toBe(-1);
    expect(compassLane(rows,50+87*100/width,width)).toBe(0);
    expect(rows[1]).toEqual([50]);
    expect(compassX(-70,0,width)*width/100).toBeCloseTo(44);
    expect(compassX(70,0,width)*width/100).toBeCloseTo(width-44);
  });
});

describe('phase selection costs', () => {
  it('never advertises the next point during fractional regeneration', () => {
    const circuit = new EnergyCircuit();
    expect(phaseReadout('cryo',3.99,circuit)).toEqual({amount:3,tap:4,hold:12,quick:false,charged:false});
    expect(phaseReadout('cryo',11.99,circuit)).toMatchObject({amount:11,quick:true,charged:false});
    circuit.collectCore(false);
    expect(phaseReadout('kinetic',6,circuit)).toMatchObject({hold:6,quick:true,charged:true});
  });

  it('shows the SKY+ tier inversion and immediately restores the original prices on reset', () => {
    const circuit = new EnergyCircuit();
    circuit.collectCore(true);
    expect(phaseReadout('bio',3,circuit)).toEqual({amount:3,tap:4,hold:3,quick:false,charged:true});
    circuit.resetCore();
    expect(phaseReadout('bio',3,circuit)).toMatchObject({hold:12,charged:false});
    expect(circuit.getSp('bio')).toBe(100);
  });
});

describe('interaction prompt priority', () => {
  const actor = {hp:4, locomotion:'grounded', pendingTetherLabel:'箱子', lockedTargetLabel:'盾卫'} as const;
  it('keeps the attachment cue ahead of lock help but below traversal, preview and death', () => {
    expect(actionHint(actor)).toContain('箱子');
    expect(actionHint({...actor,pendingTetherLabel:null})).toContain('盾卫');
    expect(actionHint({...actor,locomotion:'climbing'})).toContain('蹬跳');
    expect(actionHint({...actor,locomotion:'defeated'})).toBe('');
    expect(actionHint({...actor,locomotion:'defeated',hp:0})).toContain('Backspace');
  });
});
