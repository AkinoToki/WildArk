import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { bank, isGrass, meadowHeight, roadX } from '../src/physics/MeadowReactions';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { spurs } from '../src/sandbox/SpurPlan';
import { buildSpurWalls } from '../src/sandbox/SpurWalls';
import { buildMeadow } from '../src/visuals/HighlandTerrain';
import type { ProceduralMaterialSet } from '../src/visuals/ProceduralMaterials';

describe('old line approach', () => {
  it('keeps the road, landing pad and launch positions flat between sloping banks', () => {
    for (let z=-9; z<=18.5; z+=.125) for (const edge of [-2.05,0,2.05]) {
      expect(meadowHeight(roadX(z)+edge,z), `road at ${z}`).toBe(0);
    }
    for (const [x,z] of [[-6,18],[6,18],[5,22],[4,25],[-12,14],[-18,18],[-8,4],[14,-15]]) {
      expect(meadowHeight(x,z), String([x,z])).toBe(0);
    }
    // Both halves of each cell must meet the controller's walkable normal.
    let steepest = 0;
    for (let z=-50;z<50;z+=2) for (let x=-50;x<50;x+=2) {
      const b = bank(x+2,z), c = bank(x,z+2);
      for (const a of [bank(x,z),bank(x+2,z+2)]) {
        steepest = Math.max(steepest, Math.hypot(a-b,a-c)/2);
      }
    }
    expect(1/Math.hypot(1,steepest)).toBeGreaterThan(.68);
  });

  it('uses the wall cuts for climbing, cover and vegetation without blocking the trial route', async () => {
    const scene = new THREE.Scene();
    const physics = new PhysicsWorld(scene,{
      onFloatingNumber:vi.fn(), onReactionLog:vi.fn(), onSpRefill:vi.fn(), onSound:vi.fn(),
    });
    await physics.init();
    try {
      buildMeadow(physics,{meadowGround:new THREE.MeshLambertMaterial()} as ProceduralMaterialSet);
      buildSpurWalls(physics);
      physics.world.updateSceneQueries();
      scene.updateMatrixWorld();
      const down = new THREE.Vector3(0,-1,0);
      for (const {x,z,yaw,length,runs} of spurs) {
        let start = -length/2;
        for (const [width,height] of runs) {
          const mid = start+width/2;
          const eye = new THREE.Vector3(x+mid*Math.cos(yaw),10,z-mid*Math.sin(yaw));
          const surface = physics.raycast(eye,down,12)!;
          expect(surface.point.y).toBeCloseTo(height,4);
          expect(surface.body?.state.traits.has('ClimbableWall')).toBe(true);
          expect(isGrass(eye.x,eye.z,physics.waterBounds)).toBe(false);
          start += width;
        }
      }
      const fromSpawn = new THREE.Vector3(0,3.1,29.7);
      const boulder = new THREE.Vector3(-5,1,-10);
      const cover = physics.raycast(fromSpawn,boulder.clone().sub(fromSpawn).normalize(),38);
      expect(cover?.body?.state.traits.has('ClimbableWall')).toBe(true);
      expect(physics.raycast(new THREE.Vector3(0,1,22),new THREE.Vector3(0,0,-1),31)).toBeNull();
    } finally { physics.world.free(); }
  });
});
