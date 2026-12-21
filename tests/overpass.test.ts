import type {InputSnapshot} from '../src/core/InputManager';
import {jibPoint} from '../src/east/CourtPlan';
import {streetCrowns} from '../src/east/CityVolumes';
import {afterAll,beforeAll,describe,expect,it,vi} from 'vitest';
import {Group,LOD,Mesh,PerspectiveCamera,Scene,Vector3} from 'three';
import {PhysicsWorld} from '../src/physics/PhysicsWorld';
import {Traversal} from '../src/player/Traversal';
import {buildOverpass} from '../src/east/Overpass';
import type {ProceduralMaterialSet} from '../src/visuals/ProceduralMaterials';

const scene=new Scene(), group=new Group();
const physics=new PhysicsWorld(scene,{
  onReactionLog:vi.fn(),onSound:vi.fn(),onSpRefill:vi.fn(),onFloatingNumber:vi.fn()
});
let animate:ReturnType<typeof buildOverpass>;
beforeAll(async()=>{
  await physics.init();
  physics.addStaticBox(new Vector3(120,-.5,23),new Vector3(42,.5,23),new Group(),'草坡');
  animate=buildOverpass(group,physics,{} as ProceduralMaterialSet);
  physics.world.updateSceneQueries();
});
afterAll(()=>physics.world.free());

describe('east overpass',()=>{
  it('keeps the view from the grain counter clear of the south window frames',()=>{
    const walk=new Traversal(physics);
    for (const x of [106.9,107.95,109]) {
      const feet=new Vector3(x,0,26.3), view=new Vector3(x-.9,2.9,34.05);
      walk.constrainCamera(feet,view,false);
      expect(view.z).toBeLessThan(33.5-.85);
      expect(view.z).toBeGreaterThan(30);
      expect(feet.y).toBe(0);
    }
  });
  it('leaves a four metre walkway and the field recorder position clear',()=>{
    const movement=new Traversal(physics);
    for(const z of [21,23,25]){
      const pos=new Vector3(96,0,z);
      const velocity=new Vector3(6,0,0);
      for(let i=0;i<500;++i) movement.move(pos,velocity,1/60,false);
      expect(pos.x).toBeCloseTo(146);
      expect(pos.y).toBeCloseTo(0);
      expect(pos.z).toBeCloseTo(z);
    }
    expect(movement.canStand(new Vector3(121,0,24.4))).toBe(true);
  });
  it('anchors the banked deck to usable, climbable solids above the passage',()=>{
    const ray=(z:number)=>physics.raycast(new Vector3(114,29,z),new Vector3(0,-1,0),29)!;
    const lo=ray(18),hi=ray(26);
    expect(lo.body?.state.label).toBe('倒悬高架');
    expect(lo.body).toBe(hi.body);
    expect(lo.point.y).toBeGreaterThan(6);
    expect(hi.point.y).toBeGreaterThan(lo.point.y+3);
    expect(hi.normal.y).toBeGreaterThan(.68);
    const wall=physics.raycast(new Vector3(137,1,23),new Vector3(0,0,-1),12);
    expect(wall?.body?.state.traits.has('ClimbableWall')).toBe(true);
    expect(physics.raycast(new Vector3(115.9,1,23),new Vector3(0,0,1),7)?.body?.state.label).toBe('养护履车');
  });
  it.each(streetCrowns)('can climb from the street to the raised roof at x=$x',site=>{
    const movement=new Traversal(physics),velocity=new Vector3();
    const sign=site.z>23 ? -1 : 1;
    // A fallen slab covers the foot of the north wall. Start on the
    // actual walkable surface rather than inside the rubble collider.
    const start=new Vector3(site.x+.8,3,site.z+sign*(site.d/2+.57));
    const support=physics.raycast(start,new Vector3(0,-1,0),4)!;
    expect(support.body?.state.label).toBe(sign>0?'塌落路板':'草坡');
    const feet=support.point.clone();
    feet.y+=.04;
    expect(movement.grab(feet,new Vector3(0,0,-sign),new Group())).toBe(true);
    const forward={moveX:0,moveZ:-1} as InputSnapshot;
    let state:ReturnType<Traversal['climb']>='climbing';
    for(let tick=0;tick<1260 && state==='climbing';tick++) {
      state=movement.climb(feet,velocity,forward,1/60);
    }
    expect(state).toBe('grounded');
    expect(feet.y).toBeCloseTo(site.top+.4,3);
    expect(movement.canStand(feet)).toBe(true);
    const plant=physics.raycast(new Vector3(site.x+1,site.top+4,site.z),new Vector3(0,-1,0),6);
    expect(plant?.body?.state.label).toBe('屋面机房');
    expect(plant?.point.y).toBeCloseTo(site.top+2.05,3);
  });

  it('walks across the roof seam onto the cantilever and over both canal kerbs',()=>{
    const walk=new Traversal(physics);
    for(const [x,y,z,steps] of [[131,61.66,13,53],[120.5,49.52,32.4,54]]){
      const feet=new Vector3(x,y,z);
      for(let i=0;i<steps;i++){
        expect(walk.move(feet,new Vector3(-6,-1,0),1/60,false)).toBe(true);
      }
      expect(feet.y).toBeCloseTo(y,3);
      expect(feet.x).toBeCloseTo(x-steps/10,3);
      expect(walk.canStand(feet)).toBe(true);
    }
    const down=(x:number,z:number)=>physics.raycast(new Vector3(x,65,z),new Vector3(0,-1,0),20);
    expect(down(125.72,14.5)?.body?.state.label).toBe('水庭 · 检修台');
    expect(down(125.72,15)).toBeFalsy();
    expect(down(116.6,30.3)?.body?.state.label).toBe('水庭 · 泄水口');
    expect(down(116.6,29.7)).toBeFalsy();
  });

  it('walks both ways along the diagonal beam with no hidden floor beyond the torn end',()=>{
    const walk=new Traversal(physics);
    const feet=new Vector3(...jibPoint(0));
    for(const sign of [1,-1]){
      const speed=sign*6*Math.SQRT1_2;
      for(let i=0;i<92;i++) {
        expect(walk.move(feet,new Vector3(speed,-1,speed),1/60,false)).toBe(true);
      }
      const goal=new Vector3(...jibPoint(sign>0?9.2:0));
      expect(feet.distanceTo(goal)).toBeLessThan(.01);
      expect(walk.canStand(feet)).toBe(true);
    }
    const support=(s:number,u=0)=>physics.raycast(new Vector3(...jibPoint(s,u,1)),new Vector3(0,-1,0),3);
    expect(support(9.4)?.body?.state.label).toBe('水庭 · 断梁');
    expect(support(10.51)).toBeFalsy();
    expect(support(8.03,1.22)).toBeFalsy();
    expect(support(8.03,-1.22)).toBeFalsy();
  });

  it('keeps a fixed set of render batches across day and night and reuses finite vertex data',()=>{
    const batches=()=>{
      const objects:Mesh[]=[];
      group.traverseVisible(obj=>{if ((obj as Mesh).geometry) objects.push(obj as Mesh);});
      return objects;
    };
    const lod=group.children.find(obj=>obj instanceof LOD) as LOD;
    const camera=new PerspectiveCamera();
    group.updateMatrixWorld();
    lod.update(camera);
    expect(batches()).toHaveLength(1);
    camera.position.set(103,1.7,23);
    camera.updateMatrixWorld();
    lod.update(camera);
    const before=batches();
    expect(before.length).toBeGreaterThan(1);
    expect(before.length).toBeLessThanOrEqual(6);
    animate(0,1);animate(120,0);animate(397,1);
    const after=batches();
    expect(after).toHaveLength(before.length);
    before.forEach((obj,index)=>{
      expect(after[index]).toBe(obj);
      const geo=obj.geometry;
      expect(geo.getAttribute('position').array.every(Number.isFinite)).toBe(true);
      for(const a of Object.values(geo.attributes)) expect(a.count).toBe(geo.getAttribute('position').count);
    });
  });
});
