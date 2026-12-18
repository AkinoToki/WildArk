import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Group, MeshStandardMaterial, PerspectiveCamera, Scene, Vector3 } from 'three';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { SoundSynth } from '../src/core/SoundSynth';
import type { InputSnapshot } from '../src/core/InputManager';
import { buildTreeHouse, ROOF } from '../src/east/TreeHouse';
import { Letters, garden } from '../src/east/Letters';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import type { ProceduralMaterialSet } from '../src/visuals/ProceduralMaterials';

let physics:PhysicsWorld, player:PlayerController;
const mats={warmWood:new MeshStandardMaterial()} as ProceduralMaterialSet;
const turn=(x:number,z:number)=>Math.atan2(-x,-z);
beforeEach(async()=>{
  const noop=()=>{};
  physics=new PhysicsWorld(new Scene(),{
    onReactionLog:noop,onSound:noop,onSpRefill:noop,onFloatingNumber:noop,
  });
  await physics.init();
  physics.addStaticBox(new Vector3(76,-.5,5),new Vector3(19,.5,23),new Group(),'ground');
  buildTreeHouse(new Group(),physics,mats);
  physics.world.updateSceneQueries();
  const sound=new SoundSynth();
  sound.enabled=false;
  player=new PlayerController(physics.scene,new PerspectiveCamera(),physics,new EnergyCircuit(),sound);
  player.position.set(76,0,19);
});
afterEach(()=>physics.world.free());

function walk(dx:number,dz:number,distance:number){
  const yaw=turn(dx,dz); player.yaw=yaw;
  for(let i=0;i<Math.round(distance*60/8.2)+18;i++){
    player.update(1/60,{ moveX:0, moveZ:i<Math.round(distance*60/8.2)?-1:0,
      mouseDX:0, mouseDY:0, selectSlot:null } as InputSnapshot,false);
    physics.step(1/60);
  }
}

describe('Tree House · eastern office',()=>{
  it('can be walked from the street to the rooftop garden and back without flight, jumping or mantling',()=>{
    const book=new Letters();
    const bed=physics.addStaticBox(new Vector3(garden.x,garden.y+.21,garden.z),
      new Vector3(1.69,.21,.9),new Group(),'garden',['Scorched']);
    physics.world.updateSceneQueries();
    const routes=[
      [76,0,12],[66,0,12],[66,4.5,-2.6],[71,4.5,-2.6],[71,9,12],
      [66,9,12],[66,ROOF,-2.6],[76,ROOF,-2.6],[76,ROOF,12],[80.34,ROOF,12],
    ];
    for(const [x,y,z] of [...routes,...routes.slice(0,-1).reverse(),[76,0,19]]){
      const dx=x-player.position.x,dz=z-player.position.z;
      walk(dx,dz,Math.hypot(dx,dz));
      if(x===80.34){
        expect(book.observe(bed)).toBe(false);
        player.yaw=-Math.PI/2;
        player.update(1/60,{moveX:0,moveZ:0,mouseDX:0,mouseDY:0,selectSlot:4,lmbReleased:true,lmbHoldDuration:.1} as InputSnapshot,false);
        expect(book.observe(bed)).toBe(true);
      }
      expect(player.locomotion).toBe('grounded');
      expect(player.position.distanceTo(new Vector3(x,y,z)), `reached ${player.position.toArray()} on the way to x${x}, y${y}, z${z}`).toBeLessThan(.43);
    }
  });

  it('leaves a real front door and access to the recorder, but walls off the window and reception desk',()=>{
    const north=new Vector3(0,0,-1);
    expect(physics.raycast(new Vector3(76,1,18),north,11)).toBeFalsy();
    expect(physics.raycast(new Vector3(80,1,18),north,5)?.body?.state.label).toContain('橱窗');
    walk(0,-1,11.5);
    expect(player.position.z).toBeCloseTo(7.5,0);
    expect(new Letters().read(player.position,player.locomotion==='grounded')?.name).toEqual('树庭事务所');
    expect(physics.raycast(new Vector3(78.45,2,7.5),new Vector3(0,-1,0),2)?.point.y).toBeCloseTo(1,3);
    walk(1,0,1);
    expect(player.position.x).toBeGreaterThan(76.7);
  });
});
