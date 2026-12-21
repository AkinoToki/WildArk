import RAPIER from '@dimforge/rapier3d-compat';
import { PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { clearMineBridge } from '../src/player/MineCamera';
import { PlayerCamera } from '../src/player/PlayerCamera';
import { Traversal } from '../src/player/Traversal';
import { buildShortMineCave } from '../src/recovery/world/MineCave';
import { deckY } from '../src/recovery/world/MineTerrain';

describe('inspection bridge camera', () => {
  let physics: PhysicsWorld;
  beforeEach(async () => {
    const noop=()=>{};
    physics=new PhysicsWorld(new Scene(),{onReactionLog:noop,onSound:noop,onSpRefill:noop,onFloatingNumber:noop});
    await physics.init();
    buildShortMineCave(physics);
    physics.world.updateSceneQueries();
  });
  afterEach(()=>physics.world.free());

  it.each([30,60])('clears the transverse bridge, feeders and steel arches at %i Hz', hz => {
    const camera=new PerspectiveCamera(60,16/9,.1,320);
    const position=new Vector3();
    const player={yaw:0,pitch:.16,hp:5,locomotion:'grounded' as const,steadyCam:true,position,camera,physics,lockedTarget:null};
    const view=new PlayerCamera(player,new Traversal(physics));
    const probe=new RAPIER.Ball(.082), rotation=new Quaternion();
    const sample=new Vector3(), centre=new Vector3();
    for (const z of [-13.09,-14.17,-15.39,-16.75,-18.24,-21.92]) {
      position.set(53.14,deckY(z)+.014,z);
      camera.position.copy(position).add(new Vector3(.35,1.95,3));
      for(let i=0;i<3*hz;i++) {
        const yaw=2*Math.PI*i/(3*hz);
        player.yaw=yaw;
        view.update(false,1/hz);
        if(i<hz/2)continue;
        const eye=camera.position;
        expect(player.yaw).toBe(yaw);
        expect(physics.world.intersectionWithShape(eye,rotation,probe)).toBeNull();
        expect(eye.x).toBeGreaterThan(51.38);
        expect(eye.x).toBeLessThan(54.87);
        if(eye.z<-15.4) expect(eye.y).toBeLessThan(-1.45);
        if(eye.z<-12.65 && eye.z>-14.04) expect(eye.y).toBeLessThan(-.32);
        centre.copy(position).setY(position.y+1.45);
        expect(eye.distanceTo(centre)).toBeGreaterThan(1.42);
        camera.updateMatrixWorld();
        sample.copy(centre).project(camera);
        expect(Math.max(Math.abs(sample.x),Math.abs(sample.y))).toBeLessThan(.66);
      }
    }
  });

  it('keeps the head framed at both rails, with a clear sightline across the deck', () => {
    const camera=new PerspectiveCamera(60,16/9,.1,320);
    const position=new Vector3();
    const player={yaw:0,pitch:.115,hp:5,locomotion:'grounded' as const,steadyCam:true,position,camera,physics,lockedTarget:null};
    const view=new PlayerCamera(player,new Traversal(physics));
    for(const z of [-13.1,-16.66,-18.76,-20.21,-24.43]) {
      for(const sign of [-1,1]) {
        position.set(53.55+1.15*sign,deckY(z)+.015,z);
        const from=position.clone();
        camera.position.copy(position).add(new Vector3(.35,1.8,3));
        player.yaw=sign*Math.PI/2;
        for(let i=0;i<45;i++) view.update(false,1/60);
        camera.updateMatrixWorld();
        const centre=position.clone().add(new Vector3(0,1.46,0)).project(camera);
        expect(Math.max(Math.abs(centre.x),Math.abs(centre.y))).toBeLessThan(.7);
        for(let i=0;i<45;i++) view.update(true,1/60);
        const direction=camera.getWorldDirection(new Vector3());
        expect(-sign*direction.x).toBeGreaterThan(.94);
        expect(camera.position.x).toBeLessThan(55.47);
        expect(camera.position.x).toBeGreaterThan(51.39);
        expect(position.equals(from)).toBe(true);
      }
    }
  });

  it('does not change the outdoor orbit or the pose past the chamber landing', () => {
    for (const foot of [[53,0,-14],[61,-2,-14],[53,-7.2,-32],[0,0,22]]) {
      const eye=new Vector3().fromArray(foot).add(new Vector3(3,3,2));
      const previous=eye.clone();
      clearMineBridge(new Vector3().fromArray(foot),eye);
      expect(eye.equals(previous)).toBe(true);
    }
  });
});
