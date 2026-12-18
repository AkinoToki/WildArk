import {afterEach,beforeEach,describe,expect,it} from 'vitest';
import {Group,Scene,Vector3} from 'three';
import {buildDryDock} from '../src/east/DryDock';
import {PhysicsWorld} from '../src/physics/PhysicsWorld';
import type {ProceduralMaterialSet} from '../src/visuals/ProceduralMaterials';
import {Traversal} from '../src/player/Traversal';

let physics:PhysicsWorld;
let movement:Traversal;
let group:Group;
let tick:ReturnType<typeof buildDryDock>;
beforeEach(async()=>{
  physics=new PhysicsWorld(new Scene(),{
    onReactionLog(){},onSound(){},onSpRefill(){},onFloatingNumber(){}
  });
  await physics.init();
  physics.addStaticBox(new Vector3(96,-.5,-26),new Vector3(40,.5,22),new Group(),'东线');
  group=new Group();
  tick=buildDryDock(group,physics,{} as ProceduralMaterialSet);
  movement=new Traversal(physics);
  physics.world.updateSceneQueries();
});
afterEach(()=>physics.world.free());

function walk(feet:Vector3,x:number,z:number){
  const n=Math.ceil(Math.hypot(x-feet.x,z-feet.z)*15);
  const speed=new Vector3((x-feet.x)*60/n,0,(z-feet.z)*60/n);
  for(let i=0;i<n;i++){
    speed.y=-22/60;
    movement.move(feet,speed,1/60,false);
  }
  expect(feet.x).toBeCloseTo(x,2);
  expect(feet.z).toBeCloseTo(z,2);
}

describe('光隙船坞',()=>{
  it('walks up the angled brow and down again without climbing or jumping',()=>{
    const feet=new Vector3(107,0,-30);
    walk(feet,99.15,-26);
    expect(feet.y).toBeCloseTo(3.2,1);
    walk(feet,95,-26);
    expect(feet.y).toBeCloseTo(3.8,2);
    expect(movement.canStand(feet)).toBe(true);
    walk(feet,99.15,-26);
    walk(feet,107,-30);
    expect(feet.y).toBeCloseTo(0);
  });
  it('leaves the quay and both ends accessible beneath the suspended cranes',()=>{
    const feet=new Vector3(132,0,-24);
    walk(feet,123,-39);
    walk(feet,69,-39);
    walk(feet,61,-24);
    expect(feet.y).toBeCloseTo(0);
    const top=physics.raycast(new Vector3(64.6,2,-24),new Vector3(0,1,0),10);
    expect(top?.body?.state.label).toContain('栈桥');
  });
  it('keeps the vessel and animated shafts batched through day/night updates',()=>{
    const size=group.children.length;
    expect(size).toBeLessThan(10);
    expect(group.getObjectByName('归港号 · 失事渡轮')).toBeDefined();
    tick(1,1);tick(490,0);
    expect(group.children).toHaveLength(size);
  });
});
