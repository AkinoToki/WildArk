import { moveSet, roomSet } from '../src/recovery/sim/furnitureSets';
import { samplePlan, independent } from '../src/recovery/view/StudioPlans';
import { it, expect, vi } from 'vitest';
import { Vector3, Scene, PerspectiveCamera } from 'three';
import { SoundSynth } from '../src/core/SoundSynth';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { InputSnapshot } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { newHomestead } from '../src/recovery/sim/homestead';
import { entryEdge, dividerIssue, outlineIssue } from '../src/recovery/sim/floorPlan';
import { routeError } from '../src/recovery/sim/roomRoutes';
import { arrange, preset, validDesign, validLayout, type StudioHouse, type StudioDesign, type Furnishing } from '../src/recovery/sim/studio';
import { DoorWalk, inHome, localFeet, nearEntrance, StairWalk, stairAction } from '../src/recovery/world/HomePassage';
import { HomesteadScene } from '../src/recovery/world/HomesteadScene';

const idle = { moveX: 0, moveZ: 0, mouseDX: 0, mouseDY: 0, selectSlot: null } as InputSnapshot;
const dt = 1 / 30;

function plan(slope = 0): StudioDesign {
  const d = preset();
  return {
    ...d, roof: 'flat',
    outline: [
      ...entryEdge(d), { x: -3, z: 2.5 }, { x: -3, z: -1.5 },
      { x: -2, z: -2.5 }, { x: 3, z: -2.5 }, { x: 3, z: 2.5 },
    ],
    dividers: [{ a: { x: -3, z: -slope }, b: { x: 3, z: slope }, level: 0, door: true }],
  };
}

// Run the real building shell, player capsule, support probe and furniture colliders.
// Local controls stay relative to the front door for every quarter-turn.
async function mount(design: StudioDesign, turn: number, items: Furnishing[] = [], startX = 0) {
  expect(outlineIssue(design)).toBe('');
  expect(dividerIssue(design)).toBe('');
  expect(validDesign(design)).toBe(true);
  expect(validLayout(design, items)).toBe(true);
  expect(routeError(design, items, 0)).toBe('');

  const physics = new PhysicsWorld(new Scene(), {
    onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onImpact: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
  });
  await physics.init();
  physics.addStaticBox(new Vector3(14, -.5, 28), new Vector3(20, .5, 20), null, '地面');
  const scene = new HomesteadScene(physics);
  const h = newHomestead();
  const house: StudioHouse = { id: 1, at: { x: 14, y: 0, z: 28, turn }, design, items };
  h.studios = [house];
  scene.sync(h);
  const sound = new SoundSynth();
  sound.enabled = false;
  const hero = new PlayerController(physics.scene, new PerspectiveCamera(), physics, new EnergyCircuit(), sound);
  hero.yaw = turn * Math.PI / 2;
  const world = (x: number, z: number) => new Vector3(x, 0, z)
    .applyAxisAngle(new Vector3(0, 1, 0), hero.yaw).add(house.at);
  const feet = () => localFeet(house, hero.position);
  const frame = (input: InputSnapshot, walking = false) => {
    hero.update(dt, input, false);
    physics.step(dt, hero.damage);
    scene.homeFrame(hero, dt, walking ? 1 : undefined);
  };
  const walk = (moveX: number, moveZ: number, stop: () => boolean = () => false) => {
    for (let i = 0; i < 50 && !stop(); i++) frame({ ...idle, moveX, moveZ, walkSpeed: 2.4 });
    for (let i = 0; i < 8; i++) frame(idle);
    expect(hero.locomotion).toBe('grounded');
  };
  const crossDoor = (leaving: boolean) => {
    const guide = new DoorWalk(house, leaving);
    for (let i = 0; i < 60; i++) {
      const input = guide.steer(hero, idle, dt);
      if (!input) break;
      frame(input, true);
    }
    for (let i = 0; i < 8; i++) frame(idle);
    expect(inHome(house, hero.position)).toBe(!leaving);
    expect(feet().y).toBeCloseTo(leaving ? 0 : .11, 2);
  };
  hero.position.copy(world(startX, 3.7));
  for (let i = 0; i < 12; i++) frame(idle);
  return {
    feet, walk, crossDoor, hero, world, house, frame,scene,h,
    change(next: Furnishing[]) {
      expect(validLayout(design, next)).toBe(true);
      house.items = next;
      scene.sync(h);
    },
    free: () => physics.world.free(),
  };
}

it.each([0, 1, 2, 3])('walks through both doors, stopping at the divider and a moved shelf, turn %i', async turn => {
  const shelf: Furnishing = { kind: 'shelf', level: 0, x: 2, z: -1.5, turn: 1 };
  const { feet, walk, crossDoor, change, free } = await mount(plan(), turn, [shelf]);
  try {
    crossDoor(false);
    walk(1, 0, () => feet().x > 1.4);
    walk(0, -1);
    expect(feet().z).toBeCloseTo(.45, 1);
    walk(-1, 0, () => feet().x < .04);
    walk(0, -1, () => feet().z <= -1.37);
    expect(feet().z).toBeCloseTo(-1.5, 1);
    expect(feet().y).toBeCloseTo(.11, 2);
    walk(1, 0);
    expect(feet().x).toBeCloseTo(1.37, 1);
    change([{ ...shelf, x: -1.5 }]);
    walk(1, 0, () => feet().x > 2.1);
    expect(feet().x).toBeGreaterThan(2);
    walk(-1, 0);
    expect(feet().x).toBeCloseTo(-.87, 1);
    walk(1, 0, () => feet().x > -.04);
    walk(0, 1, () => feet().z > 1.35);
    expect(feet().z).toBeGreaterThan(1.3);
    crossDoor(true);
  } finally {
    free();
  }
});

it('passes a diagonal interior doorway but cannot walk through a chamfered exterior corner', async () => {
  const { feet, walk, crossDoor, free } = await mount(plan(1), 3);
  try {
    crossDoor(false);
    walk(0, -1, () => feet().z < -1);
    expect(feet().z).toBeLessThan(-1);
    walk(-1, 0, () => feet().x < -1);
    walk(-1, -1);
    const clearance = (feet().x + feet().z + 4.5) / Math.SQRT2;
    expect(clearance).toBeCloseTo(.48, 1);
  } finally {
    free();
  }
});

it('keeps the recess open to the sky and blocks its return wall on a rotated plot', async () => {
  const design = plan();
  delete design.dividers;
  design.outline!.splice(-1, 0, { x: 3, z: -1.5 }, { x: 1, z: -1.5 }, { x: 1, z: .5 }, { x: 3, z: .5 });
  const { feet, walk, crossDoor, hero, world, free } = await mount(design, 1);
  try {
    crossDoor(false);
    walk(0, -1, () => feet().z < -.5);
    walk(1, 0);
    expect(feet().x).toBeCloseTo(.52, 1);
    // A separate drop from outside checks that neither roof nor floor spans the notch.
    hero.position.copy(world(2, -.5));
    hero.position.y = 4;
    hero.velocity.set(0, 0, 0);
    walk(0, 0);
    expect(feet().y).toBeCloseTo(0, 2);
  } finally {
    free();
  }
});


it('walks the furnished three-room sample from the entrance over the rug and through both interior doors and back', async () => {
  const design = samplePlan(preset(), 'suite');
  const { feet, walk, crossDoor, free } = await mount(design, 1, arrange(design));
  try {
    crossDoor(false);
    walk(0, -1, () => feet().z < -1.1);
    expect(feet().z).toBeLessThan(-1);
    walk(1, 0);
    expect(feet().x).toBeCloseTo(1.74, 1);
    walk(-1, 0, () => feet().x < .28);
    expect(feet().x).toBeLessThan(.28);
    walk(0, 1, () => feet().z > 1.3);
    expect(feet().z).toBeGreaterThan(1.3);
    crossDoor(true);
  } finally {
    free();
  }
});

it.each([0, 1, 2, 3])('guides F through a moved entrance and walks a shifted interior door in both directions, turn %i', async turn => {
  const design = plan();
  const x = turn % 2 ? -1.25 : 1.25;
  design.entryX = x;
  design.dividers![0].offset = x;
  const { feet, walk, crossDoor, free, hero, world, house } = await mount(design, turn);
  try {
    expect(nearEntrance(house, hero.position)).toBe(true);
    expect(nearEntrance(house, world(-x, 3.4))).toBe(false);
    crossDoor(false);
    expect(feet().x).toBeCloseTo(x, 1);
    walk(0, -1, () => feet().z < -1.1);
    expect(feet().z).toBeLessThan(-1);
    // A capsule aimed at the old opening should meet the divider.
    walk(-Math.sign(x), 0, () => Math.abs(feet().x) < .06);
    walk(0, 1);
    expect(feet().z).toBeCloseTo(-.45, 1);
    walk(Math.sign(x), 0, () => Math.abs(feet().x - x) < .06);
    walk(0, 1, () => feet().z > 1.3);
    expect(feet().z).toBeGreaterThan(1.3);
    expect(nearEntrance(house, hero.position)).toBe(true);
    crossDoor(true);
    expect(feet().x).toBeCloseTo(x, 1);
  } finally {
    free();
  }
});

it.each([
  { width: 4, depth: 4, entryX: .75, stairInset: 0 },
  { width: 8, depth: 6, entryX: -2.75, stairInset: .5 },
])('shares a stair landing with the door at $entryX m without trapping the player or stealing F', async dimensions => {
  const { entryX } = dimensions;
  const design = independent({ ...preset(), ...dimensions, stairMirror: entryX < 0 });
  const { feet, walk, crossDoor, free, hero, house, frame } = await mount(design, 1, [], entryX);
  try {
    crossDoor(false);
    expect(nearEntrance(house, hero.position)).toBe(true);
    expect(stairAction(house, hero.position)).toBeUndefined();
    expect(feet().z).toBeLessThan(design.depth / 2 - .7);
    crossDoor(true);
    crossDoor(false);
    // Step towards the flight or sideways past a guard that faces the opening.
    if (design.width === 4) walk(1, 0, () => feet().x >= 1.23);
    else walk(0, -1, () => feet().z <= design.depth / 2 - 1.07);
    for (const down of [false, true]) {
      expect(stairAction(house, hero.position)).toBe(down ? 'down' : 'up');
      const guide = new StairWalk(house, down);
      for (let i = 0; i < 310; i++) {
        const input = guide.steer(hero, idle, dt);
        if (!input) break;
        frame(input);
      }
      for (let i = 0; i < 8; i++) frame(idle);
      expect(feet().y).toBeCloseTo(down ? .11 : 3, 2);
    }
    if (Math.abs(feet().x - entryX) > .3) walk(-1, 0, () => feet().x <= entryX + .08);
    expect(nearEntrance(house, hero.position)).toBe(true);
    expect(stairAction(house, hero.position)).toBeUndefined();
    crossDoor(true);
  } finally {
    free();
  }
});

import {entryFrame,rectangle} from '../src/recovery/sim/floorPlan';
import {moveDoor} from '../src/recovery/sim/openings';
it.each([[4,0,0],[-4,0,1],[0,-3,2],[-2.5,-2,3]])('walks in and out of a relocated wall on a rotated plot (%s,%s)',async (x,z,turn)=>{
 const d:StudioDesign={...preset(),width:8,depth:6};
 const corners=rectangle(d);
 d.outline=[...entryEdge(d),...corners.slice(1),corners[0]];
 if(turn===3){
  d.roof='flat';
  d.outline.splice(3,1,{x:-4,z:-1},{x:-1,z:-3});
 }
 const design=moveDoor(d,0,{x,z})!;
 const gate=entryFrame(design);
 expect(gate.edge).not.toBe(0);
 const {hero,world,frame,crossDoor,feet,house,free}=await mount(design,turn);
 try{
  const p=gate.point(.2,1.55);
  hero.position.copy(world(p.x,p.z));
  for(let i=0;i<8;i++)frame(idle);
  expect(nearEntrance(house,hero.position)).toBe(true);
  crossDoor(false);
  expect(gate.local(feet()).z).toBeLessThan(-.72);
  expect(nearEntrance(house,hero.position)).toBe(true);
  crossDoor(true);
  expect(gate.local(feet()).z).toBeGreaterThan(1.3);
 }finally{free()}
});

it('reseals the old door and retires stale walls, including when the retrofit is undone',async()=>{
 const original={...preset(),width:8,depth:6};
 const {hero,world,frame,crossDoor,feet,walk,house,scene,h,free}=await mount(original,1);
 try{
  crossDoor(false);
  const poly=rectangle(original);
  const moved=moveDoor({...original,outline:[...entryEdge(original),...poly.slice(1),poly[0]]},0,{x:-4,z:0})!;
  expect(scene.renovationError(h,house,moved,hero.position)).toBe('');
  house.design=moved;
  scene.sync(h);
  walk(0,1);
  expect(feet().z).toBeLessThan(2.65);
  walk(0,-1,()=>feet().z<=0.1);
  walk(-1,0,()=>feet().x<=-3.1);
  expect(nearEntrance(house,hero.position)).toBe(true);
  crossDoor(true);
  crossDoor(false);
  house.design=original;
  scene.sync(h);
  walk(-1,0);
  expect(feet().x).toBeGreaterThan(-3.62);
  hero.position.copy(world(0,3.85));
  for(let i=0;i<15;i++)frame(idle);
  crossDoor(false);
 }finally{free()}
});

it.each([0,1])('crosses four independent automatic doors in both directions on plot %i',async turn=>{
  const d=plan();
  delete d.dividers;
  d.exits=[{edge:2,at:2.5},{edge:4,at:2},{edge:5,at:2.5}];
  const {feet,hero,world,frame,crossDoor,free,house}=await mount(d,turn);
  try{
    for(const [x,z] of [[0,3.7],[-4.2,0],[0,-3.7],[4.2,0]]){
      hero.position.copy(world(x,z));
      for(let i=0;i<10;i++)frame(idle);
      expect(nearEntrance(house,hero.position)).toBe(true);
      crossDoor(false);
      crossDoor(true);
      expect(Math.hypot(feet().x-x,feet().z-z)).toBeLessThan(.46);
    }
  } finally { free(); }
});

it('collides with each member of a furniture set, clears its old position and preserves the gap',async()=>{
  const d=preset();
  const pair:Furnishing[]=[-1.5,1.5].map(x=>({kind:'cabinet',bundle:1,level:0,x,z:0,turn:0}));
  const {feet,hero,world,frame,walk,change,free}=await mount(d,0,pair);
  try{
    for(const x of [-1.5,1.5]){
      hero.position.copy(world(x,1.65));
      for(let i=0;i<10;i++)frame(idle);
      walk(0,-1);
      expect(feet().z).toBeCloseTo(.755,1);
    }
    change(pair.map(f=>({...f,z:-1.5})));
    walk(0,-1);
    expect(feet().z).toBeCloseTo(-.745,1);
    hero.position.copy(world(0,1));
    for(let i=0;i<10;i++)frame(idle);
    walk(0,-1);
    expect(feet().z).toBeLessThan(-1.6);
  }finally{free();}
});

it('moves and rotates a lit kitchen set without leaving ghost colliders or displacing its tabletop',async()=>{
  const d=preset();
  const group=roomSet('kitchen',0,[]);
  group[1].surface=[{kind:'lantern',u:4,v:0,turn:0}];
  const pair=moveSet(group,{...group[0],x:-.75,z:-.5});
  const {feet,hero,world,frame,walk,change,free}=await mount(d,0,pair);
  try{
    hero.position.copy(world(.75,1));
    for(let i=0;i<10;i++)frame(idle);
    walk(0,-1);
    expect(feet().z).toBeCloseTo(.255,1);
    const next=moveSet(pair,{...pair[0],x:-1.75,z:.5,turn:1});
    expect(next[1]).toMatchObject({kind:'cabinet',x:-1.75,z:-1,turn:1,surface:group[1].surface});
    expect(validLayout(d,next)).toBe(true);
    expect(routeError(d,next,0)).toBe('');
    change(next);
    walk(0,-1);
    expect(feet().z).toBeLessThan(-1.7);
    hero.position.copy(world(-.25,-1));
    for(let i=0;i<10;i++)frame(idle);
    walk(-1,0);
    expect(feet().x).toBeCloseTo(-.995,1);
  }finally{free();}
});
