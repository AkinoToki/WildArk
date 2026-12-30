import { expect, it } from 'vitest';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { InputSnapshot } from '../src/core/InputManager';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { ChunkStreamer } from '../src/world/ChunkStreamer';
import { WorldFrame } from '../src/world/WorldFrame';
import { getRegion, toLocal, toWorld, type RegionId } from '../src/world/WorldRegistry';
import { roadDistance, worldHeight } from '../src/world/WorldTerrain';

// The seven perimeter roads cross the bisectors at their midpoints. The four
// short interior borders are offset along the bisector: their direct roads
// actually pass through a third region, so fly over the wilderness as well.
const crossings: [RegionId, RegionId, number?][] = [
  ['frostlake','outpost07'], ['outpost07','maplevale'], ['maplevale','quarry04'],
  ['quarry04','whitecove'], ['whitecove','singularity'], ['singularity','highlands'],
  ['highlands','frostlake'], ['outpost07','highlands',105], ['outpost07','singularity',71],
  ['maplevale','singularity',44], ['maplevale','whitecove',-150],
];

it('flies through all eleven regional borders with real skimmer inputs and uninterrupted support',async()=>{
  const noop=()=>{};
  const physics=new PhysicsWorld(new Scene(),{
    onFloatingNumber:noop,onReactionLog:noop,onSound:noop,onSpRefill:noop,
  });
  await physics.init();
  const chunks=new ChunkStreamer(physics.scene,physics);
  const frame=new WorldFrame(physics,(p,o)=>chunks.update(p,o));
  const sound=new SoundSynth();
  sound.enabled=false;
  const camera=new PerspectiveCamera();
  const player=new PlayerController(physics.scene,camera,physics,new EnergyCircuit(),sound);
  const down=new Vector3(0,-1,0);
  try {
    for(const [from,to,offset=0] of crossings) {
      const label=from+' → '+to;
      const a=new Vector3(...getRegion(from).anchor), b=new Vector3(...getRegion(to).anchor);
      const direction=b.clone().sub(a).normalize();
      const border=a.lerp(b,.5).addScaledVector(new Vector3(direction.z,0,-direction.x),offset);
      if(!offset) expect(roadDistance(border.x,border.z)).toBeCloseTo(0,7);
      const start=border.clone().addScaledVector(direction,-10);
      start.y=worldHeight(start.x,start.z);
      player.resetPosition();
      player.position.copy(toLocal(from,start));
      frame.enter(from,player.position);
      camera.position.copy(player.position);
      player.yaw=Math.atan2(-direction.x,-direction.z);
      const input={moveX:0,moveZ:-1,mouseDX:0,mouseDY:0,selectSlot:null,
        sprint:true,jumpHeld:true,ridePressed:true} as InputSnapshot;
      let switches=0;
      // Only simulate the 20 m around each boundary. Never move the player
      // manually between takeoff and the last sample on the opposite side.
      for(let tick=0;tick<34;tick++) {
        player.update(1/30,input,false);
        input.ridePressed=false;
        const before=toWorld(frame.region,player.position);
        const momentum=player.velocity.clone(), boom=camera.position.clone().sub(player.position);
        if(frame.follow(player.position,camera.position,player.group.position)) {
          switches++;
          expect(frame.region,label).toBe(to);
          expect(momentum.dot(direction),label).toBeGreaterThan(19);
          expect(player.velocity.equals(momentum),label).toBe(true);
          expect(camera.position.clone().sub(player.position).distanceTo(boom),label).toBeLessThan(1e-7);
          expect(player.group.position.distanceTo(player.position),label).toBeLessThan(1e-7);
        }
        const global=toWorld(frame.region,player.position);
        expect(new Vector3().copy(global).distanceTo(before),label).toBeLessThan(1e-7);
        const floor=physics.raycast(player.position,down,25);
        expect(floor?.point.y,label).toBeCloseTo(worldHeight(global.x,global.z),4);
      }
      const end=new Vector3().copy(toWorld(frame.region,player.position));
      expect(end.sub(border).dot(direction),label).toBeGreaterThan(10);
      expect(switches,label).toBe(1);
      expect(player.locomotion,label).toBe('riding');
    }
  } finally {
    chunks.dispose();
    physics.world.free();
  }
},30000);
