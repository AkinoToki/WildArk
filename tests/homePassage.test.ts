import { describe, it, expect, vi } from 'vitest';
import { Vector3, Scene, PerspectiveCamera } from 'three';
import { SoundSynth } from '../src/core/SoundSynth';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { InputSnapshot } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { kitRooms, furnishKitRoom } from '../src/recovery/sim/kitRoom';
import { newHomestead } from '../src/recovery/sim/homestead';
import { arrange, preset, studioDoor, type StudioHouse } from '../src/recovery/sim/studio';
import { DoorWalk, doorSetting, inHome, localFeet, nearEntrance, coversVisitor } from '../src/recovery/world/HomePassage';
import { HomesteadScene } from '../src/recovery/world/HomesteadScene';

const idle = { moveX: 0, moveZ: 0, mouseDX: 0, mouseDY: 0, selectSlot: null } as InputSnapshot;
const vec = (x: number, y: number, z: number) => new Vector3(x, y, z);
import {apertures,controls,stream} from '../src/recovery/sim/homeWater';
import {tickHomestead} from '../src/recovery/sim/homestead';
async function sample(turn: number, raining=false) {
  const p = new PhysicsWorld(new Scene(), {
    onFloatingNumber: vi.fn(),
    onReactionLog: vi.fn(),
    onSound: vi.fn(),
    onImpact: vi.fn(),
    onSpRefill: vi.fn(),
  }, raining ? {rain:1,wind:.48,mist:.35,wet:1} : undefined);
  await p.init();
  p.addStaticBox(vec(14, -0.5, 28), vec(20, 0.5, 20), null, '地面');
  const scene = new HomesteadScene(p),
    h = newHomestead();
  const sound = new SoundSynth();
  sound.enabled = false;
  const hero = new PlayerController(p.scene, new PerspectiveCamera(), p, new EnergyCircuit(), sound);
  const design = preset();
  const house: StudioHouse = { id: 1, design, items: arrange(design), at: { x: 14, y: 0, z: 28, turn } };
  h.studios = [house];
  scene.sync(h);
  hero.position.copy(studioDoor(house));
  hero.yaw = 1.32;
  hero.camera.position.copy(hero.position).add(vec(0, 4, 5));
  const frame = (input: InputSnapshot, dt: number, walking = false) => {
    hero.update(dt, input, false);
    p.step(dt, hero.damage);
    return scene.homeFrame(hero, dt, walking ? 1 : undefined);
  };
  return { hero, house, p, frame, scene, h };
}

describe('地面层真实通行', () => {
  it.each([0, 1, 2, 3])(
    'moves through the doorway with the real capsule in both directions, turn %i',
    async (turn) => {
      const { hero, house, p, frame, scene } = await sample(turn);
      try {
        hero.position.add(vec(1.14, 0, 0.58).applyAxisAngle(vec(0, 1, 0), (turn * Math.PI) / 2));
        expect(nearEntrance(house, hero.position)).toBe(true);
        for (const leaving of [false, true]) {
          const walk = new DoorWalk(house, leaving);
          const dt = turn % 2 ? 0.05 : 1 / 60;
          let view;
          for (let i = 0; i < 1.75 / dt; i++) {
            const before = hero.position.clone();
            const guided = walk.steer(hero, idle, dt);
            view = frame(guided ?? idle, dt, !!guided);
            expect(before.distanceTo(hero.position)).toBeLessThan(0.25);
          }
          expect(inHome(house, hero.position)).toBe(!leaving);
          expect(nearEntrance(house, hero.position)).toBe(true);
          expect(Boolean(view)).toBe(!leaving);
          expect(hero.locomotion).toBe('grounded');
        }
        scene.sync(newHomestead());
        expect(p.scene.getObjectByName('实景室内 1')).toBeUndefined();
      } finally {
        p.world.free();
      }
    },
  );
  it('enters the recessed L doorway, leaves the cutout outside, restores kit roofs and retires the room when a wall opens', async () => {
    const { hero, p, scene, h } = await sample(0);
    try {
      h.studios = [];
      h.tiles = [
        {
          id: 1,
          at: { x: 14, y: 0, z: 28, turn: 0 },
          sides: [null, null, 'wall', 'wall'],
          roof: 'roof',
          ridge: 0,
        },
        {
          id: 2,
          at: { x: 17.5, y: 0, z: 28, turn: 0 },
          sides: ['door', 'wall', 'window', null],
          roof: 'roof',
          ridge: 0,
        },
        {
          id: 3,
          at: { x: 14, y: 0, z: 31.5, turn: 0 },
          sides: ['wall', 'window', null, 'wall'],
          roof: 'roof',
          ridge: 0,
        },
      ];
      scene.sync(h);
      const [room] = kitRooms(h);
      hero.position.copy(studioDoor(room));
      expect(inHome(room, hero.position)).toBe(false);
      const tile = p.scene.getObjectByName('自建屋 2')!;
      for (const leaving of [false, true]) {
        const walk = new DoorWalk(room, leaving);
        for (let i = 0; i < 65; i++) {
          const guided = walk.steer(hero, idle, 0.03);
          hero.update(0.03, guided ?? idle, false);
          p.step(0.03, hero.damage);
          scene.homeFrame(hero, 0.03, guided ? room.id : undefined);
        }
        expect(nearEntrance(room, hero.position)).toBe(true);
        expect(inHome(room, hero.position)).toBe(!leaving);
        expect(tile.visible).toBe(leaving);
        if (!leaving) {
          const active = scene.liveElbows[0];
          expect(furnishKitRoom(h, room.id, [])).toBe(true);
          scene.sync(h);
          expect(scene.liveElbows[0]).toBe(active);
          expect(active.items).toHaveLength(0);
          expect(scene.homeFrame(hero, 0.03)).toBeDefined();
          expect(tile.visible).toBe(false);
        }
        expect(hero.position.x).toBeCloseTo(17.5, 1);
      }
      h.tiles[2].sides[0] = null;
      scene.sync(h);
      expect(scene.liveElbows).toHaveLength(0);
      expect(p.scene.getObjectByName('实景室内 1001')).toBeUndefined();
    } finally {
      p.world.free();
    }
  });

  it('accepts manual entry, stops at a table and refreshes the occupied floor when it is removed', async () => {
    const { hero, p, frame, scene, h, house } = await sample(0);
    try {
      hero.yaw = 0;
      const forward = { ...idle, moveZ: -1, walkSpeed: 3 };
      for (let i = 0; i < 44; i++) frame(forward, 0.03);
      expect(inHome(house, hero.position)).toBe(true);
      expect(localFeet(house, hero.position).z).toBeGreaterThan(0.84);
      expect(coversVisitor(house, [{ kind: 'chair', x: 0, z: 1, turn: 0, level: 0 }], hero.position)).toBe(
        true,
      );
      house.items = [];
      scene.sync(h);
      for (let i = 0; i < 22; i++) frame(forward, 0.03);
      expect(localFeet(house, hero.position).z).toBeLessThan(0.1);
      for (let i = 0; i < 50; i++) frame({ ...idle, moveZ: 1, walkSpeed: 3 }, 0.03);
      expect(inHome(house, hero.position)).toBe(false);
    } finally {
      p.world.free();
    }
  });
  it('cancels assistance on input and never warps through a blocked landing', async () => {
    const { hero, p, frame, house } = await sample(0);
    try {
      const w = new DoorWalk(house, false);
      expect(w.steer(hero, { ...idle, moveX: 1 }, 0.05)).toBeUndefined();
      p.addStaticBox(vec(14, 1, 30.36), vec(0.88, 1, 0.11), null, '堵住入口');
      p.world.updateSceneQueries();
      for (let i = 0; i < 48; i++) frame(w.steer(hero, idle, 0.05) ?? idle, 0.05);
      expect(w.steer(hero, idle, 0.05)).toBeUndefined();
      expect(inHome(house, hero.position)).toBe(false);
    } finally {
      p.world.free();
    }
  });
});

it('checks the shelter query, streaks and puddles across a real window and a slot reload', async () => {
  const {hero,house,h,p,scene,frame}=await sample(1,true);
  try {
    const a=apertures(house.design)[1],end=stream(house,a,.48)!.end;
    hero.position.copy(vec(end.x,.16,end.z).applyAxisAngle(vec(0,1,0),Math.PI/2).add(house.at));
    const point=hero.position.clone();
    expect(p.climate.rainAt(point)).toBe(0);
    controls(house).modes.w0='open';
    tickHomestead(h,true,true);
    frame(idle,.05);
    expect(p.climate.rainAt(point)).toBe(1);
    expect(p.scene.getObjectByName('斜雨')!.visible).toBe(true);
    expect(p.scene.getObjectByName('室内积水 · w0')!.visible).toBe(true);
    controls(house).modes.w0='closed';
    frame(idle,.05);
    expect(p.climate.rainAt(point)).toBe(0);
    expect(p.scene.getObjectByName('斜雨')!.visible).toBe(false);
    expect(p.scene.getObjectByName('室内积水 · w0')!.visible).toBe(true);
    const copy=structuredClone(h);
    controls(copy.studios![0]).modes.w0='open';
    scene.sync(copy);
    expect(p.climate.rainAt(point)).toBe(1);
  } finally {p.world.free();}
});
it('keeps a door shut on proximity, lets F through, then closes safely behind the capsule',async()=>{
  const {hero,house,p,frame}=await sample(0,true);
  try {
    const r=controls(house);
    r.modes.d0='closed';
    expect(doorSetting(house,hero.position)).toBe('closed');
    const foot=stream(house,apertures(house.design)[0],.48)!.end;
    const point=vec(foot.x,.2,foot.z).add(house.at);
    for(let i=0;i<8;i++)frame(idle,.05);
    expect(p.climate.rainAt(point)).toBe(0);
    for(const leaving of [false,true]){
      const walk=new DoorWalk(house,leaving);
      let rain=false;
      for(let i=0;i<44;i++){
        const guided=walk.steer(hero,idle,.05);
        frame(guided??idle,.05,!!guided);
        rain ||= p.climate.rainAt(point)>0;
      }
      expect(rain).toBe(true);
      expect(inHome(house,hero.position)).toBe(!leaving);
      expect(p.climate.rainAt(point)).toBe(0);
    }
  }finally{p.world.free();}
});

import { wetFooting } from '../src/recovery/world/HomePassage';
it('uses real capsule braking on wet floors, keeps boots useful and still hits the furniture',async()=>{
 const {hero,p,h,house,scene,frame}=await sample(0);
 try{
  house.items=[{kind:'cabinet',level:0,x:1.5,z:0,turn:0}];
  scene.sync(h);
  const r=controls(house);
  r.film={'0:0:0':60,'0:1:0':60,'0:2:0':60};
  function stop(wet:boolean,boots=false){
   hero.trailBoots=boots;
   hero.position.copy(vec(14,.12,28));
   hero.velocity.set(0,0,0);
   for(let i=0;i<6;i++)frame(idle,1/60);
   hero.velocity.set(3.25,0,0);
   for(let i=0;i<30;i++)frame({...idle,floorSlip:wet?wetFooting(house,hero.position):0},1/60);
   expect(hero.locomotion).toBe('grounded');
   return hero.position.x-14;
  }
  const dry=stop(false),wet=stop(true),boots=stop(true,true);
  console.log('capsule stop (m)',{dry,wet,boots});
  expect(wet).toBeGreaterThan(dry+.16);
  expect(boots).toBeGreaterThan(dry);
  expect(boots).toBeLessThan(wet);
  expect(wet).toBeLessThan(.55);
  expect(wetFooting(house,vec(14,1.8,28))).toBe(0);
 }finally{p.world.free();}
});
