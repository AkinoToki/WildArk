import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MeshStandardMaterial, Scene, Vector3 } from 'three';
import { EastLine } from '../src/east/EastLine';
import { windRing } from '../src/east/WhaleTrail';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import type { ProceduralMaterialSet } from '../src/visuals/ProceduralMaterials';
import { WorldFrame } from '../src/world/WorldFrame';

describe('Whitecove beyond the former retaining walls', () => {
  const noop=()=>{};
  const physics=new PhysicsWorld(new Scene(),{
    onReactionLog:noop,onSound:noop,onSpRefill:noop,onFloatingNumber:noop,
  });
  const frame=new WorldFrame(physics,noop);
  const city={x:120,z:0};
  const down=new Vector3(0,-1,0), east=new Vector3(1,0,0), south=new Vector3(0,0,1);
  const cast=(x:number,y:number,z:number,dir=down,d=150)=>physics.raycast(new Vector3(x,y,z),dir,d);
  let line:EastLine;
  beforeAll(async()=>{
    await physics.init();
    frame.enter('frostlake',{x:0,z:0});
    line=frame.capture('whitecove',()=>new EastLine(physics,{
      warmWood:new MeshStandardMaterial(),stonePath:new MeshStandardMaterial(),
    } as ProceduralMaterialSet));
    frame.enter('whitecove',city);
  },30000);
  afterAll(()=>physics.world.free());

  it('keeps the old exits and wind ring open, with a solid base only under the spillway',()=>{
    expect(cast(192,1,43,east,5)).toBeNull();
    expect(cast(164,1,46,south,5)?.point.z).toBeCloseTo(48);
    expect(cast(86,1,46,south,5)).toBeNull();
    expect(cast(windRing.x,windRing.y+5,windRing.z)?.point.y).toBeCloseTo(13);
    expect(cast(80.34,17,12)?.point.y).toBeCloseTo(13.5);
  });

  it('preserves the outer coast, broken peaks and tilted towers across re-entry and reset',()=>{
    const solid=()=>{
      expect(cast(97.5,1,50,south,10)?.point.z).toBeCloseTo(54);
      expect(cast(131,70,-82)?.point.y).toBeGreaterThan(30);
      expect(cast(143,120,86)?.point.y).toBeGreaterThan(60);
      expect(cast(242,130,34)?.point.y).toBeGreaterThan(90);
      expect(cast(189,35,87)?.point.y).toBeCloseTo(17.72);
      expect(cast(97.5,1,50,south,10)?.body?.staticShell).toBe(true);
    };
    solid();
    const count=physics.world.colliders.len();
    frame.enter('highlands',{x:0,z:0});
    expect(cast(143,120,86)).toBeNull();
    frame.beforeDraw();
    expect(line.root.visible).toBe(false);
    frame.afterDraw();
    frame.enter('whitecove',city);
    solid();
    physics.clearDynamicWorld();
    frame.capture('whitecove',()=>line.reset());
    frame.enter('whitecove',city);
    solid();
    expect(physics.world.colliders.len()).toBe(count);
  });
});
