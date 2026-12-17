import { Color, Group, PerspectiveCamera, Scene, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { AstraEncounter, astraLanding } from '../src/combat/AstraEncounter';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';

const dt = 1/60, sun = new Color(), center = new Vector3(-20,0,24);
let physics: PhysicsWorld, player: PlayerController, encounter: AstraEncounter;
const pose = { root:new Group(), reset:vi.fn(), update:vi.fn() };
const load = vi.fn(async () => pose);

beforeEach(async () => {
  vi.clearAllMocks();
  const scene = new Scene();
  physics = new PhysicsWorld(scene, {
    onFloatingNumber:vi.fn(), onReactionLog:vi.fn(), onSound:vi.fn(), onSpRefill:vi.fn(),
  });
  await physics.init();
  physics.addStaticBox(new Vector3(0,-.5,0),new Vector3(50,.5,50),new Group(),'floor');
  physics.world.updateSceneQueries();
  const sound = new SoundSynth();
  sound.enabled = false;
  player = new PlayerController(scene,new PerspectiveCamera(),physics,new EnergyCircuit(),sound);
  player.position.copy(astraLanding);
  encounter = new AstraEncounter(physics,load);
});
afterEach(() => physics.world.free());

const visitor = () => physics.scene.getObjectByName('Astra · Wanderer');
const visit = (hidden = false) => encounter.updateWanderer(dt,player,sun,hidden);

describe('Astra before the challenge', () => {
  it('walks at ground level, pauses and turns without a target, a collider or a running duel', async () => {
    player.position.set(0,0,22);
    visit();
    player.position.copy(astraLanding);
    visit(true);
    expect(load).not.toHaveBeenCalled();
    await visit();
    let distance = 0, breaks = 0, step = 0, radius = 0, altitude = 0;
    const last = new Vector3();
    for (let i=0; i<1200; i++) {
      encounter.beforeStep(dt,player);
      encounter.afterStep(dt,player,sun,true);
      visit();
      const actor = visitor()!;
      const delta = actor.position.distanceTo(last);
      if (i) {
        distance += delta;
        if (delta < .001) breaks++;
        step = Math.max(step,delta);
      }
      radius = Math.max(radius,actor.position.distanceTo(center));
      altitude = Math.max(altitude,Math.abs(actor.position.y));
      last.copy(actor.position);
    }
    expect(step).toBeLessThan(.018);
    expect(altitude).toBeCloseTo(0);
    expect(radius).toBeLessThan(4);
    expect(distance).toBeGreaterThan(7);
    expect(breaks).toBeGreaterThan(100);
    expect(new Set(pose.update.mock.calls.map(c=>c[1]))).toEqual(new Set(['Idle','Walk']));
    expect(physics.bodies).toHaveLength(1);
    expect(physics.world.colliders.len()).toBe(1);
    expect(physics.enemyProjectiles).toHaveLength(0);
    expect(physics.raycast(last.clone().setY(1).setZ(30),new Vector3(0,0,-1),12)).toBeNull();
    expect(player.lockedTarget).toBeNull();
    expect(encounter.unit).toBeUndefined();
    expect(encounter.engaged || encounter.pending || encounter.casting).toBe(false);
  });

  it('checks the entire route for cover and yields to the approaching player', async () => {
    physics.addStaticBox(center.clone().setY(1),new Vector3(.4,1,5),new Group(),'wall');
    physics.world.updateSceneQueries();
    await visit();
    visit();
    const start = visitor()!.position.clone();
    player.position.copy(start).setZ(24);
    let traveled = 0, wallGap = Infinity, playerGap = Infinity;
    for (let i=0; i<1500; i++) {
      // The player initially cuts off the available path, then steps aside.
      if (i === 300) player.position.copy(astraLanding);
      visit();
      const p = visitor()!.position;
      wallGap = Math.min(wallGap,p.x-center.x-.4);
      playerGap = Math.min(playerGap,p.distanceTo(player.position));
      traveled = Math.max(traveled,p.distanceTo(start));
    }
    expect(wallGap).toBeGreaterThan(.55);
    expect(playerGap).toBeGreaterThanOrEqual(1.45);
    expect(traveled).toBeGreaterThan(1.8);
  });

  it('removes the visitor for a character swap or reset and hands the one pose to the fight in place', async () => {
    await visit();
    visit();
    expect(visitor()).toBeDefined();
    visit(true);
    expect(visitor()).toBeUndefined();
    visit();
    encounter.reset();
    expect(visitor()).toBeUndefined();
    visit();
    const from = visitor()!.position.clone();
    await encounter.summon();
    encounter.beforeStep(dt,player);
    visit();
    expect(visitor()).toBeUndefined();
    const unit = encounter.unit!;
    expect(unit.mesh.getObjectById(pose.root.id)).toBe(pose.root);
    expect(unit.mesh.position.x).toBeCloseTo(from.x);
    expect(unit.mesh.position.z).toBeCloseTo(from.z);
    expect(player.lockedTarget).toBe(unit);
    expect(load).toHaveBeenCalledOnce();
    physics.destroyBody(unit);
    encounter.afterStep(dt,player,sun,true);
    visit();
    expect(visitor()).toBeUndefined();
  });

  it('does not commit a late visitor and shares pending downloads and progress with F', async () => {
    let report!: (e: ProgressEvent) => void, finish!: (rig: typeof pose) => void;
    const slow = vi.fn((progress: typeof report) => {
      report = progress;
      return new Promise<typeof pose>(resolve => { finish=resolve; });
    });
    encounter = new AstraEncounter(physics,slow);
    const background = visit();
    report({loaded:2,total:5} as ProgressEvent);
    expect(encounter.loadProgress).toBeUndefined();
    expect(encounter.pending || encounter.engaged).toBe(false);
    expect(encounter.summon()).toBe(background);
    expect(encounter.loadProgress).toBe(40);
    expect(encounter.pending).toBe(true);
    encounter.reset();
    player.position.set(0,0,-22);
    finish(pose);
    await background;
    visit();
    expect(visitor()).toBeUndefined();
    expect(encounter.unit).toBeUndefined();
    player.position.copy(astraLanding);
    visit();
    expect(visitor()).toBeDefined();
    expect(slow).toHaveBeenCalledOnce();
  });

  it('does not retry a failed preload every frame and lets F start a fresh attempt', async () => {
    const warning = vi.spyOn(console,'warn').mockImplementation(() => {});
    try {
      load.mockRejectedValueOnce(new Error('missing GLB'));
      await visit();
      for (let i=0;i<50;i++) visit();
      expect(load).toHaveBeenCalledOnce();
      expect(encounter.failed || encounter.pending || encounter.engaged).toBe(false);
      expect(visitor()).toBeUndefined();
      await encounter.summon();
      encounter.beforeStep(dt,player);
      expect(encounter.unit).toBeDefined();
      expect(load).toHaveBeenCalledTimes(2);
    } finally { warning.mockRestore(); }
  });
});
