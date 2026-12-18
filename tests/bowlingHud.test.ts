import { describe, expect, it } from 'vitest';
import { Scene, Vector3 } from 'three';
import { bestBowling, bowlingTip, inBowlingLane } from '../src/ui/BowlingHud';
import { BowlingLane, laneSpots, icedSpots } from '../src/visuals/BowlingLane';
import type { SurfacePatch } from '../src/physics/PhysicsWorld';
import { BOWLING_RESET } from '../src/sandbox/BowlingTrial';

describe('Z-03 field coaching',()=>{
  const pad=new Vector3().copy(BOWLING_RESET);
  it('prioritises the launcher at the overlapping windmill approach and yields at the rotor',()=>{
    expect(inBowlingLane(pad)).toBe(true);
    expect(inBowlingLane(new Vector3(22.5,5.2,-29.8))).toBe(false);
    expect(inBowlingLane(new Vector3(24,15,-24))).toBe(false);
    expect(bowlingTip(pad,0,0,false)).toContain('南');
    expect(bowlingTip(pad,0,0,true)).toContain('22');
    expect(bowlingTip(pad,0,63,true)).toContain('重击');
    expect(bowlingTip(pad,0,63,true,'sliding')).toContain('滑行中');
    expect(bowlingTip(pad,0,63,true,'moved')).toContain('重摆');
    expect(bowlingTip(pad,3,0,false)).toContain('全中');
  });

  it('reads ice film at each painted guide while ignoring heat, expired or displaced patches',()=>{
    const patches=laneSpots.map(position=>({position,remainingSec:2,kind:'ice_slide',radius:3} as SurfacePatch));
    expect(icedSpots(patches)).toBe(63);
    patches[0].kind='burning_zone';
    patches[1].remainingSec=0;
    patches[2].position=patches[2].position.clone().addScalar(10);
    expect(icedSpots(patches)).toBe(56);
    const scene = new Scene();
    const marks=new BowlingLane(scene);
    marks.update(true,56);
    expect(scene.children.filter(m=>m.visible)).toHaveLength(2);
    marks.update(false,0);
    expect(scene.children.every(m=>!m.visible)).toBe(true);
  });

  it('ranks distinct targets first, contact speed second, and does not retain a mutable trial as the best',()=>{
    const good={hits:2,peakSpeed:11.5};
    expect(bestBowling(good,{hits:1,peakSpeed:19})).toBe(good);
    expect(bestBowling(good,{hits:2,peakSpeed:12}).peakSpeed).toBe(12);
    const trial={hits:3,peakSpeed:7};
    const best=bestBowling(good,trial);
    trial.hits=0;
    expect(best.hits).toBe(3);
    expect(bestBowling(best,{hits:4,peakSpeed:100})).toBe(best);
    expect(bestBowling(best,{hits:3,peakSpeed:Infinity})).toBe(best);
  });
});
