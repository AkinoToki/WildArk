import RAPIER from '@dimforge/rapier3d-compat';
import { Group, MeshStandardMaterial, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three';
import { afterEach,beforeEach,describe,expect,it } from 'vitest';
import { buildTreeHouse,ROOF } from '../src/east/TreeHouse';
import { aimCast } from '../src/player/CastTarget';
import { PlayerCamera } from '../src/player/PlayerCamera';
import { Traversal } from '../src/player/Traversal';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import type { ProceduralMaterialSet } from '../src/visuals/ProceduralMaterials';

const mats={warmWood:new MeshStandardMaterial()} as ProceduralMaterialSet;
let physics:PhysicsWorld;
beforeEach(async()=>{
  const noop=()=>{};
  physics=new PhysicsWorld(new Scene(),{onReactionLog:noop,onSound:noop,onSpRefill:noop,onFloatingNumber:noop});
  await physics.init();
  physics.addStaticBox(new Vector3(76,-.5,5),new Vector3(19,.5,32),new Group(),'ground');
  buildTreeHouse(new Group(),physics,mats);
  physics.world.updateSceneQueries();
});
afterEach(()=>physics.world.free());

function rig(){
  const camera=new PerspectiveCamera(60,16/9,.1,320);
  const position=new Vector3(76,0,21);
  camera.position.set(76.35,3.18,28.8);
  const player={yaw:0,pitch:.08,hp:10,locomotion:'grounded' as const,steadyCam:true,position,camera,physics,lockedTarget:null};
  const view=new PlayerCamera(player,new Traversal(physics));
  return {player,position,camera,view};
}

describe('east office camera',()=>{
  it.each([30,60,120])('rounds the glass doors and stair turns without a hard cut at %i Hz', hz=>{
    const {player,position,camera,view}=rig();
    const previous=new Vector3(), center=new Vector3();
    const probe=new RAPIER.Ball(.12), rotation=new Quaternion();
    const turns=Math.round(hz/3);
    let heading=0, nearest=Infinity, fastest=0;
    // A running approach and a 90-degree left turn in one third of a second.
    // Continue through the alternating flights using their real slab openings.
    const path=[
      [76,0,12],[66,0,12],[66,0,10],[66,4.5,-1],[66,4.5,-2.6],
      [71,4.5,-2.6],[71,4.5,-1],[71,9,10],[71,9,12],[66,9,12],
      [66,9,10],[66,ROOF,-1],[66,ROOF,-2.6],
    ];
    for(const [x,y,z] of path){
      const from=position.clone(),to=new Vector3(x,y,z);
      const next=Math.atan2(from.x-to.x,from.z-to.z);
      const turn=Math.atan2(Math.sin(next-heading),Math.cos(next-heading));
      const steps=Math.ceil(from.distanceTo(to)*hz/8.2);
      for(let frame=1;frame<=turns+steps;frame++){
        previous.copy(camera.position);
        position.lerpVectors(from,to,Math.max(0,(frame-turns)/steps));
        player.yaw=heading+turn*Math.min(1,frame/turns);
        view.update(false,1/hz);
        center.copy(position).setY(position.y+1.5);
        nearest=Math.min(nearest,camera.position.distanceTo(center));
        fastest=Math.max(fastest,camera.position.distanceTo(previous)*hz);
        expect(physics.world.intersectionWithShape(camera.position,rotation,probe)).toBeNull();
      }
      heading=next;
    }
    expect(nearest).toBeGreaterThan(2);
    expect(fastest).toBeLessThan(25);
    expect(camera.fov).toBe(60);
  });

  it('preserves outdoor reach, keeps high views under the fig and still aims at the flowerbed',()=>{
    const {player,position,camera,view}=rig();
    const bed=physics.addStaticBox(new Vector3(83,ROOF+.21,12),new Vector3(1.69,.21,.9),new Group(),'garden',['Scorched']);
    physics.world.updateSceneQueries();
    position.set(80.34,ROOF,12);
    player.yaw=-Math.PI/2;
    camera.position.set(72,ROOF+3.2,12);
    const settle=(pitch:number,aiming=false)=>{
      player.pitch=pitch;
      for(let i=0;i<120;i++) view.update(aiming,1/60);
    };
    settle(.65);
    expect(camera.position.y-ROOF).toBeLessThan(4.3);
    for(const pitch of [.4,.6,.8]){
      settle(pitch,true);
      expect(aimCast(physics,camera,false,'bio').hit?.body).toBe(bed);
    }
    settle(0);
    expect(position.x-camera.position.x).toBeCloseTo(7.8,3);
    expect(camera.position.y-ROOF).toBeCloseTo(2.55,3);
    expect(camera.position.z-position.z).toBeCloseTo(.35,3);
  });
});
