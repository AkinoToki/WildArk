import { afterEach, describe, expect, it, vi } from 'vitest';
import { isVisitSafe, visitAt, VISIT_IDS, VisitTracker } from '../src/cinematic/VisitTracker';
import { scratchStore } from '../src/core/Playtest';
import { REGIONS, toWorld } from '../src/world/WorldRegistry';

const player={
  hp:5, locomotion:'grounded', seated:false, swinging:false, castTimer:0,
  chargeRatio:0, tacticalReflexTimer:0, lockedTarget:null, damage:{immunity:0},
} as const;
const clear={combat:false};
const key='wildark.visits.v1';
function memory() {
  const store=scratchStore();
  vi.stubGlobal('localStorage',store);
  return store;
}
afterEach(()=>vi.unstubAllGlobals());

describe('first visits',()=>{
  it('reaches all seven footprints at the actual boundary, independent of the nearest simulation origin',()=>{
    memory();
    const tracker=new VisitTracker();
    for(const {id,boundsRadius,anchor:[x,y,z]} of REGIONS) {
      expect(visitAt({x:x+boundsRadius+.01,y,z})).toBeUndefined();
      const site=visitAt({x:x+boundsRadius,y,z});
      expect(tracker.update(site,true)).toBe(id);
      expect(tracker.start(id)).toBe(true);
      expect(tracker.update(undefined,true)).toBeUndefined();
      expect(tracker.update(visitAt({x,y,z}),true)).toBeUndefined();
    }
    expect(new VisitTracker().visitedRegions).toEqual(REGIONS.map(r=>r.id));
  });

  it('identifies the deck and gallery by their real height, footprint and region',()=>{
    const sky=(x:number,y:number,z:number)=>visitAt(toWorld('highlands',{x,y,z}));
    expect(sky(0,14,-6)).toBe('skyPlus');
    expect(sky(-5.5,14,-.5)).toBe('skyPlus');
    expect(sky(-5.51,14,-.5)).toBe('highlands');
    expect(sky(0,0,-6)).toBe('highlands');
    expect(sky(0,16,-6)).toBe('highlands');
    const gallery={x:82,y:-12,z:-14};
    expect(visitAt(toWorld('quarry04',gallery))).toBe('deepMine04');
    expect(visitAt(toWorld('outpost07',gallery))).toBeUndefined();
    expect(visitAt(toWorld('quarry04',{...gallery,x:77}))).toBeUndefined();
    expect(visitAt(toWorld('quarry04',{...gallery,y:-22}))).toBeUndefined();
    expect(visitAt(toWorld('quarry04',{...gallery,y:0}))).toBe('quarry04');
  });

  it('defers combat, climbing, free fall and cable emergencies until the first safe step',()=>{
    const store=memory();
    const tracker=new VisitTracker();
    const enter=(safe:boolean)=>tracker.update('maplevale',safe);
    for(const locomotion of ['airborne','climbing','riding','gliding','rolling','dodging','defeated'] as const)
      expect(enter(isVisitSafe({...player,locomotion},clear))).toBeUndefined();
    for(const gate of [{combat:true},{combat:false,busy:true},{combat:false,cableTaut:true}])
      expect(enter(isVisitSafe(player,gate))).toBeUndefined();
    for(const action of [{hp:0},{seated:true},{swinging:true},{castTimer:.1},{chargeRatio:.1},
      {tacticalReflexTimer:.1},{damage:{immunity:.1}}])
      expect(enter(isVisitSafe({...player,...action},clear))).toBeUndefined();
    expect(tracker.start('maplevale')).toBe(false);
    expect(store.getItem(key)).toBeNull();
    expect(enter(isVisitSafe({...player,locomotion:'crouching'},clear))).toBe('maplevale');
    expect(tracker.start('maplevale')).toBe(true);
    expect(enter(isVisitSafe(player,clear))).toBeUndefined();
  });

  it('drops stale offers after leaving, danger or a site change, and retries failed camera handoffs',()=>{
    memory();
    const tracker=new VisitTracker();
    expect(tracker.update('outpost07',true)).toBe('outpost07');
    tracker.update(undefined,true);
    expect(tracker.start('outpost07')).toBe(false);
    tracker.update('outpost07',true);
    tracker.update('outpost07',false);
    expect(tracker.start('outpost07')).toBe(false);
    tracker.update('outpost07',true);
    expect(tracker.update('whitecove',true)).toBe('whitecove');
    expect(tracker.start('outpost07')).toBe(false);
    expect(tracker.update('whitecove',true)).toBe('whitecove');
    expect(tracker.start('whitecove')).toBe(true);
    expect(tracker.visitedRegions).toEqual(['whitecove']);
  });

  it('persists all nine independently on takeover, even when skipped, with no writes on replay',()=>{
    const store=memory();
    const write=vi.spyOn(store,'setItem');
    const tracker=new VisitTracker();
    expect(VISIT_IDS).toHaveLength(9);
    for(const id of VISIT_IDS) {
      expect(tracker.start(id,true)).toBe(false);
      expect(tracker.update(id,true)).toBe(id);
      expect(tracker.start(id)).toBe(true);
      // Simulate immediate skip and reload, without any completion callback.
      const reload=new VisitTracker();
      expect(reload.update(id,true)).toBeUndefined();
      expect(reload.start(id)).toBe(false);
      expect(reload.start(id,true)).toBe(true);
    }
    expect(write).toHaveBeenCalledTimes(9);
    expect(new VisitTracker().visitedRegions).toEqual(VISIT_IDS);
  });

  it('leaves v1 recovery slots intact and filters corrupt, duplicate and unknown entries',()=>{
    const store=memory();
    const legacy='{"header":{"schemaVersion":1},"rewards":{"firstIrrigation":true}}';
    store.setItem('wildark.recovery.v1.slot0',legacy);
    for(const value of ['{','null','[]','{"visitedRegions":"quarry04"}']) {
      store.setItem(key,value);
      expect(new VisitTracker().visitedRegions).toEqual([]);
    }
    store.setItem(key,JSON.stringify({visitedRegions:['quarry04','quarry04','fake',{},null,0]}));
    const tracker=new VisitTracker();
    expect(tracker.visitedRegions).toEqual(['quarry04']);
    tracker.update('deepMine04',true);
    tracker.start('deepMine04');
    expect(new VisitTracker().visitedRegions).toEqual(['quarry04','deepMine04']);
    expect(store.getItem('wildark.recovery.v1.slot0')).toBe(legacy);
  });

  it('keeps discoveries across tabs and retains session progress if storage is blocked',()=>{
    memory();
    const left=new VisitTracker(), right=new VisitTracker();
    left.update('highlands',true);
    left.start('highlands');
    right.update('skyPlus',true);
    right.start('skyPlus');
    expect(new VisitTracker().visitedRegions).toEqual(['highlands','skyPlus']);
    const denied=()=>{throw Error('blocked');};
    vi.stubGlobal('localStorage',{getItem:denied,setItem:denied});
    const session=new VisitTracker();
    session.update('singularity',true);
    expect(session.start('singularity')).toBe(true);
    expect(session.start('singularity',true)).toBe(true);
    expect(session.update('singularity',true)).toBeUndefined();
  });
});
