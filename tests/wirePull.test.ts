import { describe, expect, it, vi } from 'vitest';
import { createRecoveryWorld } from '../src/recovery/sim/engine';
import { sampleWorldHeight } from '../src/world/WorldTerrain';
import { CORE_POS, PUMP_POS } from '../src/power/PowerSites';
import { ensureGrid, placeGrid, removeGrid, type Point3 } from '../src/power/PowerGridSim';
import { WirePullController, type WireInput } from '../src/power/WirePullController';
import { pumpBearing } from '../src/power/WireHud';

function rig() {
  const grid=ensureGrid(createRecoveryWorld()), controller=new WirePullController();
  const validSite=vi.fn(()=>true);
  const east=(m:number):Point3=>[CORE_POS[0]+m,CORE_POS[1],CORE_POS[2]];
  const walk=(m:number):Point3=>{
    const x=CORE_POS[0]+m;
    return [x,sampleWorldHeight(x,PUMP_POS[2]),PUMP_POS[2]];
  };
  const step=(feet:Point3,keys:Partial<WireInput>={},dt=.016)=>controller.update(grid,dt,{
    feet,forward:[1,0],grounded:true,validSite,start:false,snap:false,place:false,cancel:false,reclaim:false,...keys,
  });
  return {grid,controller,s:controller.state,validSite,east,walk,step};
}

describe('cable traversal',()=>{
  it.each(['snap','place'])('runs three continuous legs east, then seats the pump via %s',action=>{
    const {grid,s,walk,step}=rig();
    expect(step(walk(-3.32),{start:true})).toBe('start');
    expect(s.previewValid).toBe(false);
    for (const m of [60,120,180]) {
      const feet=walk(m-3.6);
      step(feet);
      const x=CORE_POS[0]+m, z=PUMP_POS[2]-1.8;
      expect(s.previewPos![0]).toBeCloseTo(x);
      expect(s.previewPos![1]).toBeCloseTo(sampleWorldHeight(x,z));
      expect(s.previewPos![2]).toBeCloseTo(z);
      expect(s.previewValid).toBe(true);
      expect(step(feet,{place:true})).toBe('place');
      expect(s.active).toBe(true);
      expect(s.sourceNodeId).toBe(grid.nodes.at(-1)!.id);
      expect(s.currentLengthM).toBeLessThan(6);
      expect(s.previewValid).toBe(false);
    }
    expect(grid.kits).toBe(5);
    const receiver:Point3=[PUMP_POS[0]-4,PUMP_POS[1],PUMP_POS[2]];
    step(receiver);
    expect(s.snapTargetNodeId).toBe('pump');
    expect(s.newlyPoweredPreviewIds).toContain('pump');
    expect(grid.nodes[1].powered).toBe(false);
    expect(step(receiver,{[action]:true})).toBe('connect');
    expect(s.active).toBe(false);
    expect(grid.links).toHaveLength(4);
    expect(grid.nodes[1]).toMatchObject({powered:true,hopDistance:4});
    expect(grid.kits).toBe(5);
  });

  it('allows the final cable connection after all kits have been used',()=>{
    const {grid,s,walk,step}=rig();
    step(walk(0),{start:true});
    for (let m=25;m<=200;m+=25) expect(step(walk(m),{place:true})).toBe('place');
    expect(grid.kits).toBe(0);
    expect(step(walk(210),{place:true})).toBe('invalid');
    expect(s.hint).toContain('材料');
    expect(step(walk(222.5),{snap:true})).toBe('connect');
    expect(grid.nodes[1].powered).toBe(true);
    expect(grid.kits).toBe(0);
  });

  it('requires a nearby live source and does not consume a kit for F, invalid terrain or cancellation',()=>{
    const {grid,s,walk,step,validSite}=rig();
    expect(step(PUMP_POS,{start:true})).toBeUndefined();
    expect(step(walk(20),{start:true})).toBeUndefined();
    expect(step(walk(0),{start:true,grounded:false})).toBe('invalid');
    expect(step(walk(0),{start:true})).toBe('start');
    expect(step(walk(21),{snap:true})).toBe('invalid');
    validSite.mockReturnValue(false);
    expect(step(walk(21),{place:true})).toBe('invalid');
    expect(s.previewValid).toBe(false);
    expect(s.hint).toContain('受阻');
    expect(step(walk(21),{cancel:true,place:true})).toBe('cancel');
    expect(s).toMatchObject({active:false,previewPos:null,sourceNodeId:null,snapTargetNodeId:null});
    expect(grid).toMatchObject({kits:8,revision:0});
  });

  it('keeps travel live beyond 75m, allows walking back and only retracts past 85m',()=>{
    const {s,grid,east,step}=rig();
    expect(step(east(5.5),{start:true})).toBe('start');
    step(east(75),{forward:[-1,0]});
    expect(s.currentLengthM).toBe(75);
    expect(s.previewValid).toBe(true);
    step(east(75));
    expect(s.hint).toContain('落点超距');
    expect(step(east(75.01),{forward:[-1,0],place:true})).toBe('invalid');
    expect(s.hint).toContain('张力');
    expect(step(east(85),{grounded:false})).toBeUndefined();
    expect(s.active).toBe(true);
    step(east(53),{grounded:false});
    expect(s.previewValid).toBe(false);
    step(east(53));
    expect(s.previewValid).toBe(true);
    expect(step(east(85.01),{place:true})).toBe('break');
    expect(s.active).toBe(false);
    expect(grid.revision).toBe(0);
  });

  it('switches to a pylon and previews passive coverage without mutating the live grid',()=>{
    const {grid,s,walk,step}=rig();
    step(walk(0),{start:true});
    for(const m of [56,116,176]) expect(step(walk(m),{place:true})).toBe('place');
    expect(step(walk(208),{start:true})).toBe('switch');
    expect(s.kind).toBe('subPylon');
    expect(s.newlyPoweredPreviewIds).toEqual(['pump']);
    expect(grid.nodes[1].powered).toBe(false);
    expect(step(walk(208),{place:true})).toBe('place');
    expect(grid.nodes[1].powered).toBe(true);
    expect(s.active).toBe(true);
    expect(step(walk(208),{start:true})).toBe('switch');
    expect(s.kind).toBe('relayTower');
  });

  it('holds X on the same aimed tower, cancels progress on turning, refunds once per key press',()=>{
    const {grid,s,walk,step}=rig();
    const a=placeGrid(grid,'core','relayTower',walk(30))!;
    const b=placeGrid(grid,a.id,'subPylon',walk(37))!;
    const feet=walk(33.5);
    step(feet,{reclaim:true},.7);
    expect(s.nearId).toBe(b.id);
    expect(s.reclaim).toBeCloseTo(.7);
    step(feet,{reclaim:true,forward:[-1,0]},.35);
    expect(s.nearId).toBe(a.id);
    expect(s.reclaim).toBeCloseTo(.35);
    step(feet);
    expect(s.reclaim).toBe(0);
    expect(step(feet,{reclaim:true,forward:[-1,0]},1)).toBe('remove');
    expect(grid.kits).toBe(7);
    expect(b.powered).toBe(false);
    expect(step(feet,{reclaim:true},1)).toBeUndefined();
    expect(grid.kits).toBe(7);
    step(feet);
    expect(step(feet,{reclaim:true},1)).toBe('remove');
    expect(grid.kits).toBe(8);
  });

  it('drops the hand cable when the supply tower is cut, retaining built legs',()=>{
    const {grid,s,walk,step}=rig();
    step(walk(0),{start:true});
    step(walk(30),{place:true});
    const first=s.sourceNodeId!;
    step(walk(60),{place:true});
    removeGrid(grid,first);
    expect(step(walk(62))).toBe('break');
    expect(s.active).toBe(false);
    expect(grid.nodes.at(-1)!.powered).toBe(false);
  });

  it('indicates the direction of the receiver relative to the camera heading',()=>{
    const feet:Point3=[0,0,0];
    expect(pumpBearing(feet,[0,-1],[10,0,0])).toMatchObject({angle:90,turn:'向右'});
    expect(pumpBearing(feet,[1,0],[0,0,-10])).toMatchObject({angle:-90,turn:'向左'});
    expect(pumpBearing(feet,[0,1],[0,0,10]).turn).toBe('前方');
    expect(pumpBearing(feet,[0,1],[0,0,-10]).turn).toBe('身后');
  });
});
