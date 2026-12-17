import { Color, Group, PerspectiveCamera, Scene, Vector3 as V } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EnergyCircuit, PHASE_CONFIGS } from '../src/arts/EnergyCircuit';
import { AstraEncounter, astraLanding } from '../src/combat/AstraEncounter';
import { retryAstra } from '../src/combat/AstraRetry';
import { AstraSupplies } from '../src/combat/AstraSupplies';
import { InputManager } from '../src/core/InputManager';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { FerryBridge } from '../src/sandbox/FerryBridge';
import { beacons, HighlandTrials } from '../src/sandbox/HighlandTrials';

const dt = 1/60;
const sun = new Color(1, 1, 1);
const keyN = { retryPressed: true, interactPressed: false, tabHeld: false, resetPressed: false };
const keyF = { ...keyN, retryPressed: false, interactPressed: true };
let physics: PhysicsWorld, player: PlayerController, astra: AstraEncounter, supplies: AstraSupplies;
const load = vi.fn(async () => ({ root: new Group(), reset: vi.fn(), update: vi.fn() }));

function tick(n = 1) {
  for (let i = 0; i < n; i++) {
    astra.beforeStep(dt, player);
    if (astra.unit && astra.engaged) supplies.update(dt, player.position);
    physics.step(dt, player.damage);
    astra.afterStep(dt, player, sun, false);
  }
}

beforeEach(async () => {
  load.mockClear();
  const scene = new Scene();
  physics = new PhysicsWorld(scene, {
    onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
  });
  await physics.init();
  physics.addStaticBox(new V(0, -.5, 0), new V(50, .5, 50), new Group(), 'ground');
  physics.world.updateSceneQueries();
  const sound = new SoundSynth();
  sound.enabled = false;
  player = new PlayerController(scene, new PerspectiveCamera(), physics, new EnergyCircuit(), sound);
  player.position.copy(astraLanding);
  astra = new AstraEncounter(physics, load);
  supplies = new AstraSupplies(physics);
});

afterEach(() => {
  physics.world.free();
  vi.unstubAllGlobals();
});

describe('local Astra rematch', () => {
  it('separates N from Backspace and rejects repeated keydown after inputs are cleared', () => {
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('document', new EventTarget());
    const input = new InputManager(new EventTarget() as HTMLElement);
    const down = (code: string, repeat = false) =>
      window.dispatchEvent(Object.assign(new Event('keydown'), {code, repeat}));
    down('KeyN');
    expect(input.sample(dt)).toMatchObject({retryPressed:true, resetPressed:false});
    input.clearHeldInputs();
    down('KeyN', true);
    expect(input.sample(dt).retryPressed).toBe(false);
    down('Backspace');
    expect(input.sample(dt)).toMatchObject({retryPressed:false, resetPressed:true});
  });

  it('does not grant a refill before a fight, during loading, in combat, in preview, or outside Z-05', async () => {
    player.hp = 2;
    player.energy.trySpend('kinetic','t2');
    const sp = player.energy.getSp('kinetic');
    const retry = (direct = false) => retryAstra(astra, supplies, player, direct, keyN);
    expect(retry()).toBe(false);
    const ready = astra.summon();
    expect(retry(true)).toBe(false);
    await ready;
    tick();
    expect(retry()).toBe(false);
    player.toggleDefeatPreview();
    expect(retry()).toBe(false);
    expect(player.hp).toBe(2);
    expect(player.energy.getSp('kinetic')).toBe(sp);
    player.hp = 0;
    player.position.set(0, 0, -30);
    expect(retry()).toBe(false);
    expect(retry(true)).toBe(true);
    expect(player.position).toEqual(astraLanding);
  });

  it('reuses the rig and resets consumed and moved supplies without growing world lists', async () => {
    await astra.summon();
    tick();
    const count = physics.bodies.length;
    expect(count).toBe(9);
    for (let i = 0; i < 4; i++) {
      const old = astra.unit!;
      const crystal = physics.bodies.find(b => b.state.traits.has('VolatileOriginium'))!;
      physics.destroyBody(crystal);
      supplies.update(dt, player.position);
      const stone = physics.bodies.find(b => b.isDynamic && !b.state.traits.has('VolatileOriginium'))!;
      const home = stone.mesh.position.clone();
      stone.body.setTranslation(new V(2, 1, 0), true);
      physics.destroyBody(old);
      player.position.x -= 4;
      expect(retryAstra(astra, supplies, player, false, keyF)).toBe(false);
      player.position.copy(astraLanding);
      expect(retryAstra(astra, supplies, player, false, {...keyN, resetPressed:true})).toBe(false);
      expect(retryAstra(astra, supplies, player, false, {...keyF, tabHeld:true})).toBe(false);
      expect(retryAstra(astra, supplies, player, false, i % 2 ? keyN : keyF)).toBe(true);
      expect(physics.bodies).toHaveLength(1);
      expect(physics.scene.getObjectByName('Astra encounter')).toBeUndefined();
      tick();
      expect(player.lockedTarget).toBe(astra.unit);
      expect(astra.unit).not.toBe(old);
      expect(physics.bodies).toHaveLength(count);
      expect(physics.world.colliders.len()).toBe(count);
      expect(physics.bodies.filter(b => b.state.traits.has('VolatileOriginium'))).toHaveLength(3);
      expect(physics.bodies.find(b => b.mesh === stone.mesh)!.mesh.position.distanceTo(home)).toBeLessThan(.01);
    }
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('removes active wells, owned shots and stale tethers while retaining unrelated links and projectiles', async () => {
    const makeBox = (x: number) => physics.addStaticBox(new V(x, 1, 0), new V(.5, .5, .5), new Group(), 'box');
    const left = makeBox(5), right = makeBox(9);
    await astra.summon();
    tick();
    const boss = astra.unit!;
    boss.state.hp = 585;
    tick(150);
    expect(astra.wellKind).toBe('major');
    const stone = physics.bodies.find(b => b.isDynamic)!;
    physics.tryLinkBioTether(left);
    physics.tryLinkBioTether(right);
    physics.tryLinkBioTether(boss);
    physics.tryLinkBioTether(stone);
    physics.tryLinkBioTether(stone);
    physics.spawnEnemyProjectile(new V(), new V(1, 0, 0));
    physics.spawnEnemyProjectile(new V(), new V(1, 0, 0), {owner:boss, style:'astra'});
    const [fieldShot, bossShot] = physics.enemyProjectiles;
    const [fieldLink, bossLink] = physics.tethers;
    player.hp = 0;
    player.locomotion = 'defeated';
    player.flight.configure('lake', false);
    expect(retryAstra(astra, supplies, player, false, keyN)).toBe(true);
    expect(physics.callbacks.onSpRefill).not.toHaveBeenCalled();
    expect(physics.scene.getObjectByName('Astra · Singularity')).toBeUndefined();
    expect(astra.wellKind).toBeNull();
    expect(astra.phase).toBe(1);
    expect(astra.poise).toBe(100);
    expect(physics.enemyProjectiles).toEqual([fieldShot]);
    expect(bossShot.mesh.parent).toBeNull();
    expect(physics.tethers).toEqual([fieldLink]);
    expect(bossLink.mesh.parent).toBeNull();
    expect(physics.pendingTetherTarget).toBeNull();
    expect(player.flight.unlocked).toBe(false);
    expect(player.lockedTarget).toBeNull();
    expect(player.velocity.length()).toBe(0);
    expect(player.hp).toBe(player.maxHp);
    tick();
    expect(astra.unit!.state.hp).toBe(900);
  });

  it('keeps the fractured wall, cleared guards, beacons, bridge, flight and SKY+ in place', async () => {
    const trials = new HighlandTrials();
    const bridge = new FerryBridge(physics.scene);
    bridge.update(physics, 1);
    const wall = physics.addStaticBox(new V(0,1.9,-27),new V(3.5,1.9,.6),new Group(),'wall',['BrittleRock']);
    const rotor = physics.addStaticBox(new V(22,5,-30),new V(3,3,.5),new Group(),'rotor',['Mechanical']);
    rotor.isWindmill = true;
    rotor.windmillAngle = 0;
    const guards = [-3,3].map(x => ({
      body: physics.addKinematicUnit(new V(x,1,-34),new V(.5,1,.5),new Group(),'guard',80), ejected:false,
    }));
    trials.reset(wall, rotor, guards);
    physics.triggerExplosion(new V(0,.9,-24.5),6.2,34,'thermal');
    physics.destroyBody(guards[0].body);
    physics.destroyBody(guards[1].body, true);
    player.position.copy(beacons.rift);
    trials.update(dt, player, true, true);
    expect(trials.guardsLeft).toBe(1); // Silent removal alone is never a kill.
    guards[1].ejected = true;
    trials.update(dt, player, true, true);
    physics.applyStimulusToBody(rotor, {...PHASE_CONFIGS.bio.t1, phase:'bio', tier:'t1'}, new V(0,0,-1));
    player.position.copy(beacons.tower);
    for (let i = 0; i < 30; i++) {
      physics.step(dt);
      trials.update(dt, player, true, i === 29);
    }
    expect(trials.count).toBe(3);
    const progress = trials.world;
    expect(progress.claimSkyReward()).toBe('amplified');
    player.energy.collectCore(true);
    player.energy.trySpend('bio','t2');
    player.flight.configure('lake',true);
    player.position.copy(astraLanding);
    await astra.summon();
    tick();
    player.hp = 0;
    expect(retryAstra(astra,supplies,player,false,keyN)).toBe(true);
    tick();
    trials.update(dt,player,true,false);
    expect(trials.count).toBe(3);
    expect(trials.riftReady).toBe(true);
    expect(progress.destroyedByGameplay).toEqual(new Set(['rift.wall','rift.guard.0','rift.guard.1']));
    expect(wall.state.destroyed).toBe(true);
    expect(guards.every(g => g.body.state.destroyed)).toBe(true);
    expect(physics.raycast(new V(-26,8,7),new V(0,-1,0),10)!.point.y).toBeGreaterThan(.5);
    expect(player.flight.unlocked).toBe(true);
    expect(player.energy.getCost('bio','t2')).toBe(3);
    expect(player.energy.getSp('bio')).toBe(100);
    expect(progress.claimSkyReward()).toBeNull();
  });
});

it.each([keyF, keyN])('removes leftover well momentum before a rematch (%o) and preserves unrelated movers', async key => {
  const dummy = physics.addDynamicBox(new V(-14,.675,21),new V(.475,.675,.475),
    new Group(),'target',['CombatUnit','MovableBody'],1.8,1);
  await astra.summon();
  tick();
  astra.unit!.state.hp = 585;
  tick(144);
  expect(astra.wellKind).toBe('major');
  tick(10);
  expect(dummy.body.linvel().x).toBeLessThan(0);
  // Freeze the reproducible contact from a fast (50ms) browser frame.
  dummy.body.setTranslation({x:-19.61,y:.67,z:23.81},true);
  dummy.body.setLinvel({x:-12.6,y:0,z:6.3},true);
  physics.destroyBody(astra.unit!);
  astra.afterStep(dt,player,sun,false);
  expect(astra.wellKind).toBeNull();
  const separate = physics.addDynamicSphere(new V(-17,2,27),.4,new Group(),'other',['MovableBody'],2,1);
  separate.body.setLinvel({x:4,y:0,z:0},true);
  expect(retryAstra(astra, supplies, player, false, key)).toBe(true);
  expect(separate.body.linvel().x).toBeCloseTo(4);
  expect(dummy.body.linvel().x).toBeCloseTo(0);
  expect(dummy.state.destroyed).toBe(false);
  tick(12);
  expect(astra.unit!.state.hp).toBe(900);
  expect(astra.poise).toBe(100);
});
