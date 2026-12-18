import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { Group, Scene, PerspectiveCamera, Vector3, Mesh } from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { SoundSynth } from '../src/core/SoundSynth';
import type { InputSnapshot } from '../src/core/InputManager';
import type { ProceduralMaterialSet } from '../src/visuals/ProceduralMaterials';
import { buildCloudSteps } from '../src/east/CloudSteps';

let physics:PhysicsWorld, steps:Group, animate:ReturnType<typeof buildCloudSteps>;
beforeEach(async()=>{
  physics=new PhysicsWorld(new Scene(), {
    onReactionLog:vi.fn(), onSound:vi.fn(), onSpRefill:vi.fn(), onFloatingNumber:vi.fn()
  });
  await physics.init();
  physics.addStaticBox(new Vector3(163,-.5,0),new Vector3(40,.5,47),new Group(),'东线地面');
  steps=new Group();
  animate=buildCloudSteps(steps,physics,{} as ProceduralMaterialSet);
  physics.world.updateSceneQueries();
});
afterEach(()=>physics.world.free());

describe('逐云台地',()=>{
  it('walks from the eastern exit of the canyon to the lookout and down to the dock with no jumps or flight',()=>{
    const audio=new SoundSynth();
    audio.enabled=false;
    const player=new PlayerController(physics.scene,new PerspectiveCamera(),physics,new EnergyCircuit(),audio);
    player.position.set(146,0,23);
    function walk(x:number,y:number,z:number) {
      for(let i=0; i<480; i++){
        const dx=x-player.position.x,dz=z-player.position.z;
        if(Math.hypot(dx,dz)<.2) break;
        player.update(1/60,{moveX:dx,moveZ:dz,mouseDX:0,mouseDY:0,selectSlot:null} as InputSnapshot,false);
        expect(player.locomotion).toBe('grounded');
      }
      expect(player.position.distanceTo(new Vector3(x,y,z))).toBeLessThan(.21);
    }
    walk(170,0,23);
    walk(170,13,-24);
    walk(170,13,-26);
    walk(133,0,-24);
  });

  it('rests on the painted surface with a single welded collision shell and bounded draw count',()=>{
    expect(physics.world.colliders.len()).toBe(3);
    for(const [x,y,z] of [[170,13,-26],[170,6.3,0],[149,7.4,-24],[188,15,-10]]){
      const hit=physics.raycast(new Vector3(x,28,z),new Vector3(0,-1,0),35);
      expect(hit?.point.y).toBeCloseTo(y,2);
      expect(hit?.body?.state.label).toBe('逐云台地');
    }
    const before=steps.children.slice();
    animate(0,1);
    animate(7.2,0);
    expect(steps.children.length).toBeLessThanOrEqual(7);
    steps.children.forEach((m,i)=>{
      expect(m).toBe(before[i]);
      const g=(m as Mesh).geometry;
      g.computeBoundingBox();
      expect(Number.isFinite(g.boundingBox!.max.y)).toBe(true);
    });
  });
});
