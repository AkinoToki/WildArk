import { describe, expect, it } from 'vitest';
import { chooseRoute, waypoint, routeReading, type RouteState } from '../src/ui/FieldRoute';
import { Letters, eastStart, letters } from '../src/east/Letters';
import { LAKE } from '../src/sandbox/LakePlan';
import { beacons } from '../src/sandbox/HighlandTrials';
import { HighlandTrials } from '../src/sandbox/HighlandTrials';
import { LakeTrial } from '../src/sandbox/LakeTrial';

const spawn = {x:0,y:0,z:22};
function makeState() {
  const trials = new HighlandTrials();
  trials.guardsLeft=2;
  return {trials, lake:new LakeTrial(),core:null,slope:{x:24,y:4.4,z:-24.8},bowling:{hits:0,peakSpeed:0},anchor:{x:-20,y:0,z:30},sky:{x:0,y:15.2,z:-6},
    wall:{x:0,y:1.9,z:-27},rotor:{x:22.5,y:5.2,z:-29.8},
    guard:{x:5.1,y:.6,z:-33},flight:true,bossWon:false,bossActive:false} satisfies RouteState;
}

describe('field route follows the live deployment',()=>{
  it('suggests the ring at spawn, follows the remaining relays and gives way to a different region',()=>{
    const s=makeState();
    expect(chooseRoute('auto',null,s,spawn)?.point).toMatchObject(LAKE.ring);
    expect(chooseRoute('auto','tower',s,spawn)?.point).toBe(s.rotor);
    s.lake.solutions[0]='木箱';
    expect(waypoint('lake',s,LAKE.ring).point).toMatchObject(LAKE.wheel);
    s.lake.solutions[1]='藤蔓';
    expect(waypoint('lake',s,LAKE.ring).point).toMatchObject(LAKE.tower);
    s.lake.solutions[2]='登顶';
    expect(waypoint('lake',s,spawn).point).toBe(LAKE.hub);
    // A nearby marker, or all relays latched, cannot activate the console.
    expect(s.trials.world.beacons.size).toBe(0);
  });

  it('leads from the restored ferry to the wall, real patrol and console',()=>{
    const s=makeState();
    s.trials.world.beacons.add('lake');
    const next=()=>chooseRoute('auto',null,s,LAKE.hub)!;
    expect(next().point).toBe(s.wall);
    s.trials.world.destroyedByGameplay.add('rift.wall');
    expect(next().tip).toContain('巡逻');
    expect(next().point).toBe(s.guard);
    s.trials.guardsLeft=0;
    expect(next().point).toBe(beacons.rift);
    s.trials.world.beacons.add('rift');
    expect(next().point).toBe(s.rotor);
    s.trials.world.rotorStopped=true;
    expect(next().point).toBe(beacons.tower);
  });

  it('respects pins and free play, and returns to auto after a pin is resolved',()=>{
    const s=makeState();
    expect(chooseRoute('free','golf',s,spawn)).toBeNull();
    expect(chooseRoute('tower','golf',s,spawn)?.point).toBe(s.rotor);
    s.trials.world.beacons.add('tower');
    expect(chooseRoute('tower','golf',s,spawn)?.point).toBe(s.wall);
    expect(waypoint('sky',{...s,flight:false},spawn).tip).toContain('寒湖');
  });

  it('reactivates SKY+ after an early core and stops guiding after the finale',()=>{
    const s=makeState();
    const early = {...s,core:'regular'} as const;
    expect(waypoint('sky',early,spawn).done).toBe(true);
    s.trials.world.beacons.add('rift').add('tower').add('lake');
    expect(chooseRoute('auto',null,early,spawn)).toMatchObject({code:'SKY+',done:false});
    const end={...s,core:'amplified'} as const;
    expect(chooseRoute('auto',null,end,spawn)?.stop).toBe('combat');
    expect(chooseRoute('auto',null,{...end,bossWon:true},spawn)).toBeNull();
    s.trials.world.reset();
    expect(chooseRoute('auto',null,s,spawn)?.stop).toBe('lake');
  });

  it('offers the east loop locally or after SKY+, respecting free play and the physical finale',()=>{
    const east=new Letters();
    const state={...makeState(),core:'amplified',east} as const;
    expect(chooseRoute('auto',null,state,spawn)?.stop).toBe('lake');
    expect(chooseRoute('auto',null,state,eastStart)?.stop).toBe('east');
    expect(chooseRoute('free',null,state,eastStart)).toBeNull();
    state.trials.world.beacons.add('rift').add('lake').add('tower');
    expect(chooseRoute('auto',null,state,spawn)?.code).toBe('E-01');
    for(const [i,site] of letters.entries()) east.read({...site,y:i===0?0:site.y},true);
    expect(chooseRoute('auto',null,state,spawn)).toMatchObject({code:'RF',done:false});
    east.bloomed=true;
    expect(chooseRoute('east',null,state,eastStart)?.stop).toBe('combat');
  });

  it('uses view-relative bearings even behind the player, across north or beneath the deck',()=>{
    const north={...spawn,z:0};
    expect(routeReading(spawn,north,359).angle).toBeCloseTo(1);
    expect(routeReading(spawn,north,180).direction).toBe('身后');
    expect(routeReading(spawn,north,90).direction).toBe('向左');
    expect(routeReading(spawn,north,270).direction).toBe('向右');
    expect(routeReading(spawn,{...spawn,y:15},92)).toMatchObject({distance:15,direction:'上方'});
  });
});
