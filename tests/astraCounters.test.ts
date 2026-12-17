import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { AstraGravity } from '../src/combat/AstraGravity';
import type { InputSnapshot } from '../src/core/InputManager';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { ArtsCaster } from '../src/player/ArtsCaster';
import { PlayerController } from '../src/player/PlayerController';
import { CastPreview } from '../src/visuals/CastPreview';

const V = THREE.Vector3;
const center = new V(-20, 0, 24), dt = 1 / 60;
const ground = new V(-20, 0, 34);
let world: PhysicsWorld, player: PlayerController, well: AstraGravity;
let preview: CastPreview;
const vine = () => world.scene.getObjectByName('Astra · Ground tether');
const spiral = () => world.scene.getObjectByName('Astra · Fire spiral');

beforeEach(async () => {
  const scene = new THREE.Scene();
  world = new PhysicsWorld(scene, {
    onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
  });
  await world.init();
  world.addStaticBox(new V(0,-.5,0), new V(50,.5,50), new THREE.Group(), 'ground');
  const sound = new SoundSynth();
  sound.enabled = false;
  player = new PlayerController(scene, new THREE.PerspectiveCamera(), world, new EnergyCircuit(), sound);
  player.group.visible = true;
  player.position.set(-20, 0, 30);
  player.setPhase('bio');
  preview = new CastPreview(scene, world);
  well = new AstraGravity(world);
  well.spawn('horizon', center);
});

afterEach(() => world.world.free());

function aim(point: THREE.Vector3) {
  world.world.updateSceneQueries();
  player.camera.position.copy(point).y += 5;
  player.camera.lookAt(point);
  preview.update(player, player.camera, true, dt);
}

function release() {
  new ArtsCaster(player).update(dt, { aimHeld: true, lmbReleased: true } as InputSnapshot);
}

function pull() {
  player.velocity.set(0, 0, 0);
  well.beforeStep(dt, player);
  return player.velocity.z;
}

describe('T1 bio ground anchors', () => {
  it('previews and anchors at the actual ground hit, resisting only while taut, without cancelling wave damage', () => {
    const bare = pull();
    expect(bare).toBeLessThan(0);
    aim(ground);
    expect(preview.label).toBe('藤索锚定');
    expect(player.energy.getSp('bio')).toBe(100);
    expect(pull()).toBeCloseTo(bare);
    release();
    expect(player.energy.getSp('bio')).toBe(96);
    expect(pull()).toBeCloseTo(bare * .1);
    expect(vine()).toBeDefined();
    player.position.z++;
    const slack = pull();
    player.position.z--;
    player.damage.beginFrame(dt);
    well.afterStep(2.5, player, false);
    expect(player.hp).toBe(4);
    player.locomotion = 'rolling';
    expect(pull()).toBe(0);
    expect(vine()).toBeUndefined();
    player.locomotion = 'grounded';
    expect(pull()).toBeCloseTo(bare);
    player.position.z++;
    expect(pull()).toBeCloseTo(slack);
  });

  it.each(['inward', 'far', 'dynamic', 'dodging', 'aloft', 'no SP'])('rejects %s without a free brace or wasted SP', mode => {
    const bare = pull();
    if (mode === 'dynamic') world.spawnIceCube(ground);
    if (mode === 'dodging') player.locomotion = 'dodging';
    if (mode === 'aloft') player.position.y = 13.3;
    if (mode === 'no SP') for (let i=0; i<25; i++) player.energy.trySpend('bio', 't1');
    const sp = player.energy.getSp('bio');
    aim(mode === 'inward' ? center : mode === 'far' ? new V(-20,0,46) : ground);
    if (sp) expect(preview.blocked).toBe(true);
    release();
    expect(player.energy.getSp('bio')).toBe(sp);
    player.locomotion = 'grounded';
    player.position.y = 0;
    expect(pull()).toBeCloseTo(bare);
    expect(vine()).toBeUndefined();
  });

  it('keeps T1 unit binding, meadow regrowth and T2 object linking available', () => {
    const unit = world.addStaticBox(new V(-18,1,27), new V(.4,1,.4), new THREE.Group(), 'target', ['CombatUnit']);
    aim(new V(-18,0,27));
    release();
    expect(unit.state.isBound).toBe(true);
    const grass = new V(-30,0,24);
    world.meadow.react('thermal', grass, 1);
    world.meadow.step(.2);
    world.meadow.react('cryo', grass, 1);
    player.castTimer = 0;
    aim(grass);
    expect(preview.label).toBe('复绿');
    expect(world.meadow.canRegrow(grass, 3)).toBe(true);
    release();
    expect(world.meadow.canRegrow(grass, 3)).toBe(false);
    const cube = world.spawnIceCube(ground);
    player.chargeRatio = 1;
    aim(ground);
    release();
    expect(world.pendingTetherTarget).toBe(cube);
    pull();
    expect(vine()).toBeUndefined();
  });

  it.each(['clear', 'expire', 'overload'])('detaches the brace, hook and spiral on %s', mode => {
    const bare = pull();
    aim(ground);
    release();
    world.reactMeadow('thermal', ground, 1);
    pull();
    well.afterStep(dt, player, false);
    expect(vine()).toBeDefined();
    expect(spiral()).toBeDefined();
    if (mode === 'clear') well.clear();
    if (mode === 'expire') well.afterStep(7, player, false);
    if (mode === 'overload') {
      const gem = world.addDynamicSphere(new V(-20,1,19), .5, new THREE.Group(), 'gem',
        ['MovableBody', 'VolatileOriginium'], 2, 1);
      pull();
      gem.body.setTranslation(new V(-20,1,29), true);
      expect(well.afterStep(dt, player, false)).toBe(true);
      expect(gem.state.destroyed).toBe(true);
      expect(well.takePoiseDamage()).toBe(0);
    }
    expect(world.planGroundBrace).toBeUndefined();
    expect(vine()).toBeUndefined();
    expect(spiral()).toBeUndefined();
    well.spawn('horizon', center);
    expect(pull()).toBeCloseTo(bare);
  });
});

describe('Environmental fire and the major well', () => {
  it('draws sustained heat from a real dry-grass patch until extinguished', () => {
    const grass = world.addStaticBox(new V(-16,.45,29), new V(1.1,.55,1.1), new THREE.Group(),
      'grass', ['Flammable','Regrowable']);
    const hit = (thermalDelta: number) => world.applyStimulusToBody(grass, {
      phase: thermalDelta > 0 ? 'thermal' : 'cryo', tier: 't1', thermalDelta, kineticImpulse: 0, baseDamage: 0,
    }, new V(0,-1,0));
    hit(65);
    expect(grass.state.isBurning).toBe(true);
    for (let i=0; i<60; i++) well.afterStep(dt, player, false);
    expect(spiral()).toBeDefined();
    expect(well.takePoiseDamage()).toBeCloseTo(6);
    expect(well.takePoiseDamage()).toBe(0);
    hit(-60);
    well.afterStep(dt, player, false);
    expect(spiral()).toBeUndefined();
    expect(well.takePoiseDamage()).toBe(0);
  });

  it('ignores distant and expired fires, caps many meadow cells at one stream, and never drains from minor wells', () => {
    world.reactMeadow('thermal', new V(-39,0,24), 1);
    world.spawnSurfacePatch('burning_zone', ground, new V(0,1,0), 2, true);
    world.patches[0].remainingSec = 0;
    well.afterStep(.5, player, false);
    expect(well.takePoiseDamage()).toBe(0);
    expect(world.reactMeadow('thermal', ground, 2)).toBeGreaterThan(2);
    well.afterStep(.5, player, false);
    expect(well.takePoiseDamage()).toBeCloseTo(3);
    world.reactMeadow('cryo', ground, 3);
    well.afterStep(.5, player, false);
    expect(well.takePoiseDamage()).toBe(0);
    well.spawn('rain', center);
    world.reactMeadow('thermal', new V(-30,0,24), 2);
    well.afterStep(1.5, player, true);
    expect(world.planGroundBrace).toBeUndefined();
    expect(well.takePoiseDamage()).toBe(0);
    expect(spiral()).toBeUndefined();
  });
});

describe('Ice shelter from a radial ground wave', () => {
  it('stops a live wave with a T2 cube sliding under Rapier gravity', () => {
    player.setPhase('cryo');
    player.chargeRatio = 1;
    well.afterStep(2.26, player, false);
    aim(new V(-20,0,28));
    release();
    const cube = world.bodies.find(body => body.isIceConstruct)!;
    for (let i=0; i<18; i++) {
      player.damage.beginFrame(dt);
      well.beforeStep(dt, player);
      world.step(dt, player.damage);
      well.afterStep(dt, player, true);
    }
    expect(cube.body.translation().z).toBeLessThan(28);
    expect(world.callbacks.onReactionLog).toHaveBeenCalledWith('冰立方挡住了引力波', 'cryo');
    expect(player.hp).toBe(5);
  });

  it.each(['solid', 'off axis', 'behind', 'airborne', 'melted', 'floe', 'ordinary'])('checks the live collider · %s', scenario => {
    const pos = new V(-20, 0, 27);
    if (scenario === 'off axis') pos.x += .95;
    if (scenario === 'behind') pos.z = 32;
    if (scenario === 'airborne') pos.y = 1;
    if (scenario === 'ordinary') world.addStaticBox(pos, new V(1,1,1), new THREE.Group(),'stone');
    else if (scenario === 'floe') world.spawnIceFloe(pos.setY(.32));
    else {
      const cube = world.spawnIceCube(pos);
      if (scenario === 'melted') world.destroyBody(cube);
    }
    world.world.updateSceneQueries();
    for (let i=0; i<160; i++) {
      player.damage.beginFrame(dt);
      well.afterStep(dt, player, false);
    }
    expect(player.hp).toBe(scenario === 'solid' ? 5 : 4);
    const logs = vi.mocked(world.callbacks.onReactionLog).mock.calls.filter(([msg]) => msg.includes('挡住了引力波'));
    expect(logs).toHaveLength(scenario === 'solid' ? 1 : 0);
  });
});
