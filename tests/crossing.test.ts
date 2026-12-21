import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { InputSnapshot } from '../src/core/InputManager';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { isGrass, meadowHeight } from '../src/physics/MeadowReactions';
import { PlayerController } from '../src/player/PlayerController';
import { buildCrossing } from '../src/sandbox/Crossing';
import { bearing, decks, insideFooting, transitXZ } from '../src/sandbox/TransitPlan';
import { buildMeadow } from '../src/visuals/HighlandTerrain';
import type { ProceduralMaterialSet } from '../src/visuals/ProceduralMaterials';

const mats = {meadowGround: new THREE.MeshLambertMaterial(),nightWindowWarm:new THREE.MeshStandardMaterial()} as ProceduralMaterialSet;
const scene = new THREE.Scene();
const direction = new THREE.Vector3(0,-1,0);
const forward = {moveX:0,moveZ:-1,mouseDX:0,mouseDY:0,selectSlot:null} as InputSnapshot;
let physics: PhysicsWorld;

function place(u:number,v:number,y?:number) {
  const [x,z] = transitXZ(u,v);
  return new THREE.Vector3(x, y ?? meadowHeight(x,z), z);
}

function walk(u:number, v:number, steps:number) {
  const sound = new SoundSynth();
  sound.enabled = false;
  const player = new PlayerController(scene,new THREE.PerspectiveCamera(),physics,new EnergyCircuit(),sound);
  player.position.copy(place(u,v));
  player.yaw = -bearing;
  for (let i=0;i<steps;i++) player.update(1/60,forward,false);
  return player;
}

beforeEach(async () => {
  scene.clear();
  physics = new PhysicsWorld(scene, {
    onFloatingNumber:vi.fn(), onReactionLog:vi.fn(), onSound:vi.fn(), onSpRefill:vi.fn(),
  });
  await physics.init();
  buildMeadow(physics,mats);
  buildCrossing(physics);
  physics.world.updateSceneQueries();
});

afterEach(() => physics.world.free());

describe('Line 07 crossing', () => {
  it.each([20, 30, 60])('keeps a sprint above the south knoll at %i Hz', hz => {
    const sound = new SoundSynth();
    sound.enabled = false;
    const player = new PlayerController(scene,new THREE.PerspectiveCamera(),physics,new EnergyCircuit(),sound);
    player.position.set(0,0,28.7);
    const east = {...forward, moveX:1,moveZ:0,sprint:true};
    let crest = 0;
    for (let i=0;i<hz*3;i++) {
      player.update(1/hz,east,false);
      const {x,y,z} = player.position;
      expect(y, `below the walking surface at ${x}, ${z}`).toBeGreaterThanOrEqual(meadowHeight(x,z)-.05);
      crest = Math.max(crest,y);
    }
    expect(crest).toBeGreaterThan(3);
    expect(player.position.x).toBeGreaterThan(32);
  });
  it.each(decks)('mantles the pier onto the $top m span', ({pillar,top}) => {
    const player = walk(pillar,4,173);
    expect(player.position.y).toBeCloseTo(top,2);
    expect(player.locomotion).toEqual('grounded');
    expect(isGrass(...transitXZ(pillar,0),physics.waterBounds)).toBe(false);
  });

  it('leaves the road, the central skylight and a passage through the lower hall open', () => {
    expect(physics.raycast(place(0,0,24),direction,30)?.point.y).toBeCloseTo(0,3);
    expect(physics.raycast(place(28,0,22),direction,20)?.point.y).toBeCloseTo(9.35);
    expect(physics.raycast(place(28,3.9,22),direction,20)?.point.y).toBeCloseTo(13.91);
    expect(physics.raycast(place(28,3.9,7),direction,10)?.point.y).toBeCloseTo(4.72);
    const player = walk(29.25,7.4,120);
    expect(player.position.z).toBeLessThan(place(29.25,-6.1).z);
    expect(player.locomotion).toBe('grounded');
    expect(insideFooting(29.5,28.5)).toBe(false);
    expect(isGrass(...transitXZ(28,0),physics.waterBounds)).toBe(true);
  });

  it('matches visible deck tops and broken lips to the Rapier solids, even after a reset', () => {
    for (let i=0;i<2;i++) {
      if (i===1) {
        physics.clearDynamicWorld();
        buildCrossing(physics);
        physics.world.updateSceneQueries();
      }
      scene.updateMatrixWorld();
      const spans = scene.children.filter(m => m.name.startsWith('旧线'));
      expect(spans).toHaveLength(2);
      for (const u of [-15,-3.61,4.75,11.13,20.7]) {
        const ray = new THREE.Raycaster(place(u,-.61,17),direction);
        const visual = ray.intersectObjects(spans)[0].point;
        const hit = physics.raycast(ray.ray.origin,direction,17)!;
        expect(hit.point.distanceTo(visual)).toBeLessThan(.025);
        expect(hit.body?.state.traits.has('ClimbableWall')).toBe(true);
      }
    }
  });
});
