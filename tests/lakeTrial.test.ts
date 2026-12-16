import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PHASE_CONFIGS } from '../src/arts/EnergyCircuit';
import { PhysicsWorld, type SandboxBody } from '../src/physics/PhysicsWorld';
import { LAKE } from '../src/sandbox/LakePlan';
import { LakeTrial } from '../src/sandbox/LakeTrial';
import { LakeMachinery } from '../src/visuals/LakeMachinery';

const { ring, tower, hub } = LAKE;
const vec = (p: {x: number; y: number; z: number}) => new THREE.Vector3(p.x,p.y,p.z);
let physics: PhysicsWorld, machines: LakeMachinery, wheel: SandboxBody, trial: LakeTrial;
let actor: Parameters<LakeTrial['update']>[1];

function mount() {
  // The lake in SandboxArena has a shallow, flat bed at world height zero.
  physics.addStaticBox(new THREE.Vector3(0,-.5,0),new THREE.Vector3(50,.5,50),new THREE.Group(),'湖床');
  physics.addStaticBox(new THREE.Vector3(hub.x,hub.y/2,hub.z),
    new THREE.Vector3(3.5,hub.y/2,3.5),new THREE.Group(),'中心岛');
  wheel = machines.mount(physics);
  trial.reset(wheel);
}

beforeEach(async () => {
  const scene = new THREE.Scene();
  physics = new PhysicsWorld(scene, {
    onReactionLog: vi.fn(), onFloatingNumber: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
  });
  await physics.init();
  machines = new LakeMachinery(scene);
  trial = new LakeTrial();
  actor = { position: vec(hub), hp: 5, locomotion: 'grounded' };
  mount();
});
afterEach(() => physics.world.free());

function advance(frames = 1, interact = false) {
  for (let i=0; i<frames; i++) {
    physics.step(1/60);
    trial.update(1/60,actor,physics.bodies,interact && i === 0);
  }
}

function cast(phase: 'cryo'|'bio'|'thermal', target = wheel) {
  physics.applyStimulusToBody(target,{ ...PHASE_CONFIGS[phase].t1, phase, tier:'t1' },new THREE.Vector3(0,0,-1));
}

describe('寒湖 · 三路复电', () => {
  it('accepts crate → vines → landing, then requires a fresh interaction on the island', () => {
    const crate = physics.addDynamicBox(new THREE.Vector3(ring.x,.75,ring.z-2.4),
      new THREE.Vector3(.75,.75,.75),new THREE.Group(),'浮力木箱',['Buoyant','MovableBody','Flammable'],2.2,1);
    advance(32);
    expect(trial.count).toBe(0);
    crate.body.setLinvel({x:0,y:0,z:5},true);
    advance(70);
    expect(trial.solutions).toEqual(['木箱',null,null]);
    cast('bio');
    advance(30);
    expect(trial.count).toBe(2);
    advance(1,true);
    expect(trial.online).toBe(false);
    actor.position.copy(vec(tower));
    advance(40);
    expect(trial.solutions).toEqual(['木箱','藤蔓','登顶']);
    expect(trial.levels).toEqual([1,1,1]);
    advance(1,true);
    expect(trial.online).toBe(false);
    actor.position.copy(vec(hub));
    actor.locomotion = 'riding';
    advance(1,true);
    expect(trial.atConsole).toBe(false);
    actor.locomotion = 'grounded';
    actor.position.y += 1;
    advance(1,true);
    expect(trial.online).toBe(false);
    actor.position.copy(vec(hub));
    advance();
    expect(trial.atConsole).toBe(true);
    expect(trial.online).toBe(false);
    advance(1,true);
    expect(trial.online).toBe(true);
    advance(90);
    expect(trial.restored).toBeCloseTo(.5);
    advance(100);
    expect(trial.restored).toBe(1);
    physics.clearDynamicWorld();
    mount();
    advance(1,true);
    expect(trial.count).toBe(0);
    expect(trial.levels).toEqual([0,0,0]);
    expect(trial.solutions).toEqual([null,null,null]);
    expect(trial.online).toBe(false);
    expect(trial.restored).toBe(0);
  });

  it('also accepts a tower ice block → frozen wheel → floating ice, latching each success', () => {
    const block = physics.spawnIceCube(vec(tower));
    advance(42);
    expect(trial.solutions).toEqual([null,null,'冰块']);
    cast('thermal',block);
    expect(block.state.destroyed).toBe(true);
    cast('cryo');
    advance(30);
    expect(trial.solutions).toEqual([null,'凝霜','冰块']);
    cast('thermal');
    physics.spawnIceCube(vec(ring));
    advance(42);
    expect(trial.count).toBe(3);
    expect(trial.solutions).toEqual(['浮冰','凝霜','冰块']);
    advance(1,true);
    expect(trial.online).toBe(true);
  });

  it('drops partial charge after interrupted, invalid or changing contacts', () => {
    const ice = physics.spawnIceCube(vec(ring));
    actor.position.copy(vec(tower));
    cast('bio');
    advance(15);
    expect(trial.levels.every(n => n > 0 && n < 1)).toBe(true);
    cast('thermal');
    actor.locomotion = 'airborne';
    physics.applyStimulusToBody(ice,{ ...PHASE_CONFIGS.kinetic.t2, phase:'kinetic', tier:'t2' },
      new THREE.Vector3(0,0,-1));
    expect(ice.state.isStasis).toBe(true);
    advance(35);
    expect(trial.levels).toEqual([0,0,0]);
    physics.destroyBody(ice);
    const shortContact = physics.spawnIceCube(vec(ring));
    actor.locomotion = 'grounded';
    actor.hp = 0;
    advance(15);
    expect(trial.levels[2]).toBe(0);
    expect(trial.count).toBe(0);
    actor.hp = 5;
    actor.position.x += 1.7;
    // Even with no empty frame between two loads, their dwell times cannot add.
    physics.destroyBody(shortContact);
    physics.spawnIceCube(vec(ring));
    advance(15);
    expect(trial.count).toBe(0);
    advance(35);
    expect(trial.solutions).toEqual(['浮冰',null,null]);
  });

  it('ignores loads suspended directly above the buoy and pressure plate', () => {
    const a = physics.spawnIceCube(vec(ring));
    const b = physics.spawnIceCube(vec(tower));
    for (const item of [a,b]) {
      const p = item.body.translation();
      item.body.setTranslation({ x:p.x, y:p.y+1, z:p.z },true);
      item.body.setGravityScale(0,true);
    }
    advance(60);
    expect(trial.levels).toEqual([0,0,0]);
  });
});
