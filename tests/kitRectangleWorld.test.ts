import { describe, it, expect, vi } from 'vitest';
import { Vector3, Scene, PerspectiveCamera } from 'three';
import { SoundSynth } from '../src/core/SoundSynth';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { InputSnapshot } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { furnishLiveKitRoom } from '../src/recovery/sim/kitRoom';
import { campPorts } from '../src/recovery/sim/architecture';
import { newHomestead } from '../src/recovery/sim/homestead';
import { type StudioHouse } from '../src/recovery/sim/studio';
import { DoorWalk, inHome, nearEntrance } from '../src/recovery/world/HomePassage';
import { HomesteadScene } from '../src/recovery/world/HomesteadScene';

const idle = { moveX: 0, moveZ: 0, mouseDX: 0, mouseDY: 0, selectSlot: null } as InputSnapshot;
const vec = (x: number, y: number, z: number) => new Vector3(x, y, z);
async function sample() {
  const p = new PhysicsWorld(new Scene(), {
    onFloatingNumber: vi.fn(),
    onReactionLog: vi.fn(),
    onSound: vi.fn(),
    onImpact: vi.fn(),
    onSpRefill: vi.fn(),
  });
  await p.init();
  p.addStaticBox(vec(14, -0.5, 28), vec(20, 0.5, 20), null, '地面');
  const scene = new HomesteadScene(p),
    h = newHomestead();
  const sound = new SoundSynth();
  sound.enabled = false;
  const hero = new PlayerController(p.scene, new PerspectiveCamera(), p, new EnergyCircuit(), sound);

  hero.yaw = 1.32;
  hero.camera.position.copy(hero.position).add(vec(0, 4, 5));
  const frame=(input:InputSnapshot, id?:number)=>{
    hero.update(.03,input,false);
    p.step(.03,hero.damage);
    scene.homeFrame(hero,.03,id);
  };
  const cross=(room:StudioHouse,leaving:boolean)=>{
    expect(nearEntrance(room,hero.position)).toBe(true);
    const walker = new DoorWalk(room,leaving);
    for(let i=0;i<68;i++){
      const input=walker.steer(hero,idle,.03);
      frame(input??idle,input?room.id:undefined);
    }
    expect(hero.locomotion).toBe('grounded');
    expect(inHome(room,hero.position)).toBe(!leaving);
  };
  return {hero,p,scene,h,frame,cross};
}

describe('Full-scale assembled rectangular rooms',()=>{
  it('enters an off-centre doorway, crosses another on a shared wall, and walks back',async()=>{
    const {p,h,hero,scene,cross,frame}=await sample();
    try{
      h.tiles=[
        {id:1,at:{x:14,z:28,y:0,turn:0},roof:'roof',ridge:0,sides:['door','door','window','wall']},
        {id:2,at:{x:17.5,z:28,y:0,turn:0},roof:'roof',ridge:0,sides:['wall','wall','wall',null]},
      ];
      scene.sync(h);
      const [a,b]=scene.liveKitHomes;
      expect(a.design.width).toBe(3.5);
      expect(scene.canArrive(campPorts(h)[0].at)).toBe(true);
      hero.position.set(14,0,30.85);
      cross(a,false);
      expect(p.scene.getObjectByName('自建屋 1')!.visible).toBe(false);
      hero.yaw=0;
      for(let i=0;i<9;i++)frame({...idle,moveZ:-1,walkSpeed:3.25});
      for(let i=0;i<9;i++)frame({...idle,moveX:1,walkSpeed:3.25});
      for(let i=0;i<8;i++)frame(idle);
      cross(a,true);
      expect(inHome(b,hero.position)).toBe(true);
      expect(p.scene.getObjectByName('自建屋 2')!.visible).toBe(false);
      cross(b,true);
      expect(inHome(a,hero.position)).toBe(true);
      expect(furnishLiveKitRoom(h,b.id,[])).toBe(true);
      scene.sync(h);
      expect(scene.liveKitHomes[1]).toBe(b);
      expect(b.items).toEqual([]);
      h.tiles[1].sides[1]=null;
      scene.sync(h);
      expect(scene.liveKitHomes.map(r=>r.id)).toEqual([a.id]);
      expect(p.scene.getObjectByName('实景室内 1002')).toBeUndefined();
    }finally{p.world.free()}
  });

  it('walks in a secondary, rotated doorway and reaches a 2-bay room at the actual offset',async()=>{
    const {p,h,hero,scene,cross}=await sample();
    try{
      h.tiles=[
        {id:1,at:{x:14,z:28,y:0,turn:0},roof:'roof',ridge:0,sides:['door',null,'window','wall']},
        {id:2,at:{x:17.5,z:28,y:0,turn:0},roof:'roof',ridge:0,sides:['wall','door','wall',null]},
      ];
      scene.sync(h);
      const [room]=scene.liveKitHomes;
      expect(room.design.width).toBe(7);
      hero.position.set(20.25,0,28);
      cross(room,false);
      expect(hero.position.x).toBeCloseTo(18.38,0);
      expect(hero.position.z).toBeCloseTo(28,1);
      cross(room,true);
      hero.position.set(14,0,30.85);
      cross(room,false);
      expect(hero.position.x).toBeCloseTo(14,1);
    }finally{p.world.free()}
  });

  it('keeps the exterior stairs and supporting storey visible on a single-bay upper landing',async()=>{
    const {p,h,hero,scene,frame}=await sample();
    try{
      h.tiles=[{
        id:1,at:{x:14,z:28,y:0,turn:0},roof:'terrace',ridge:0,
        sides:['wall','window','door','wall'],stairs:0,
        upper:{roof:'roof',ridge:0,sides:['door','wall','window','wall']},
      }];
      scene.sync(h);
      const [lower,upper]=scene.liveKitHomes;
      const tile=p.scene.getObjectByName('自建屋 1')!;
      hero.position.set(14,0,35.4);
      hero.yaw=0;
      for(const sign of [-1,1]){
        for(let i=0;i<65;i++)frame({...idle,moveZ:sign,walkSpeed:3.25});
        for(let i=0;i<25;i++)frame(idle);
        expect(inHome(lower,hero.position)).toBe(false);
        expect(inHome(upper,hero.position)).toBe(sign<0);
        expect(hero.position.y).toBeCloseTo(sign<0?2.8:0,1);
        expect(tile.visible).toBe(true);
        expect(tile.children.find(n=>n.userData.part==='stairs')?.visible).toBe(true);
        expect(tile.children.find(n=>n.userData.level===1)?.visible).toBe(sign>0);
      }
    }finally{p.world.free()}
  });
});
