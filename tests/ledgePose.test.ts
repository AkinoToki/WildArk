import { describe, it, expect, vi } from 'vitest';
import { Box3, Group, PerspectiveCamera, Scene, SkinnedMesh, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { AstraOperator } from '../src/visuals/AstraOperator';
import { RabbitRig } from '../src/visuals/RabbitRig';
import { loadRabbit } from './helpers/loadRabbit';

async function loadAstra() {
  const moduleName = 'node:fs/promises';
  const fs: { readFile(path: URL): Promise<Uint8Array> } = await import(moduleName);
  const url = new URL('../src/assets/characters/wildark-astra/Web/WildArk-Astra-Web.glb', import.meta.url);
  return new GLTFLoader().register(() => ({
    name:'HeadlessTexture', loadTexture:async () => new Texture(),
  })).parseAsync(new Uint8Array(await fs.readFile(url)).buffer,'');
}

describe('ledge rest',()=>{
  it.each(['Rabbit','Astra'])('%s sits on the deck and takes back the staff',async name=>{
    const scene = new Scene();
    const physics = new PhysicsWorld(scene,{
      onFloatingNumber:vi.fn(),onReactionLog:vi.fn(),onSound:vi.fn(),onSpRefill:vi.fn(),
    });
    await physics.init();
    try {
      physics.addStaticBox(new Vector3(0,-.15,-1.5),new Vector3(3,.15,1.5),new Group(),'deck');
      physics.world.updateSceneQueries();
      const player = new PlayerController(scene,new PerspectiveCamera(),physics,new EnergyCircuit(),new SoundSynth());
      player.position.set(0,0,0);
      player.group.position.copy(player.position);
      player.group.rotation.y = 2.86;
      const rabbit = new RabbitRig(player,await loadRabbit());
      const astra = name==='Astra' ? new AstraOperator(player,await loadAstra()) : undefined;
      astra?.activate();
      const rig=astra ?? rabbit;
      const skin=player.group.getObjectByName('WA_'+name) as SkinnedMesh;
      const bone=(id:string)=>skin.skeleton.getBoneByName('mixamorig'+id)!.getWorldPosition(new Vector3());
      player.seated=true;
      rig.update(0);
      const foot=bone('LeftFoot');
      const head=bone('Head');
      const v=new Vector3();
      let low=Infinity, travel=0, gaze=0;
      // Evaluate the actual skins on the solid side of the edge, including
      // the coat, fingertips, heels and Astra's four animated crystal tips.
      for(let frame=0;frame<16;frame++) {
        rig.update(.23);
        player.group.updateMatrixWorld(true);
        travel=Math.max(travel,foot.distanceTo(bone('LeftFoot')));
        gaze=Math.max(gaze,head.distanceTo(bone('Head')));
        for(let j=0;j<skin.geometry.attributes.position.count;j++){
          skin.getVertexPosition(j,v).applyMatrix4(skin.matrixWorld);
          if(v.z<=0) low=Math.min(low,v.y);
        }
        for(const side of ['Left','Right']){
          expect(bone(side+'Leg').z).toBeGreaterThan(.05);
          expect(bone(side+'Foot').y).toBeLessThan(-.05);
        }
      }
      expect(low).toBeGreaterThan(-.006);
      expect(low).toBeLessThan(.012);
      expect(travel).toBeGreaterThan(.035);
      expect(gaze).toBeGreaterThan(.002);
      const staff=new Box3().setFromObject(player.staffGroup,true);
      expect(staff.min.y).toBeCloseTo(0,2);
      expect(staff.max.y).toBeLessThan(.23);
      expect(staff.max.z).toBeLessThan(0);
      expect(staff.max.x).toBeLessThan(1.40); // keep the crystal off the raised service grating
      expect(player.position.lengthSq()).toBe(0);
      expect(player.group.position.equals(player.position)).toBe(true);
      expect(player.group.rotation.y).toBe(2.86);
      player.seated=false;
      rig.update(1/60);
      player.group.updateMatrixWorld(true);
      expect(new Box3().setFromObject(skin,true).min.y).toBeCloseTo(0,2);
      expect(player.castSocket.getWorldPosition(new Vector3()).y).toBeGreaterThan(1);
    }finally{physics.world.free();}
  });
});
