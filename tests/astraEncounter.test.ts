import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AstraSupplies } from '../src/combat/AstraSupplies';
import { canCombatUnitAct } from '../src/arts/ChemistryEngine';
import { EnergyCircuit, PHASE_CONFIGS } from '../src/arts/EnergyCircuit';
import { AstraEncounter, astraLanding } from '../src/combat/AstraEncounter';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';

const V = THREE.Vector3;
const sun = new THREE.Color(1, 1, 1);
const dt = 1 / 60;
let world: PhysicsWorld;
let player: PlayerController;
let astra: AstraEncounter;
const pose = () => ({ root: new THREE.Group(), update: vi.fn(), reset: vi.fn() });

beforeEach(async () => {
  const scene = new THREE.Scene();
  world = new PhysicsWorld(scene, {
    onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
  });
  await world.init();
  const sound = new SoundSynth();
  sound.enabled = false;
  player = new PlayerController(scene, new THREE.PerspectiveCamera(), world, new EnergyCircuit(), sound);
  player.group.visible = true;
  player.position.copy(astraLanding);
  astra = new AstraEncounter(world, async () => pose());
});

afterEach(() => world.world.free());

function tick(frames = 1) {
  for (let i = 0; i < frames; i++) {
    player.damage.beginFrame(dt);
    astra.beforeStep(dt, player);
    world.step(dt, player.damage);
    astra.afterStep(dt, player, sun, false);
  }
}

describe('Astra in the Rapier sandbox', () => {
  it('keeps a failed battle import inert and ignores late model progress during a retry', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const requests: { progress: (event: ProgressEvent) => void; finish: (rig: ReturnType<typeof pose>) => void }[] = [];
    astra = new AstraEncounter(world, progress => new Promise(resolve => {
      requests.push({ progress, finish: resolve });
    }));
    const chunk = vi.fn(() => { throw new Error('unavailable attack module'); });
    vi.doMock('../src/combat/AstraBattle', chunk);
    try {
      tick();
      expect(chunk).not.toHaveBeenCalled();
      expect(astra.wellKind).toBeNull();
      expect(astra.wellLight(player.position)).toBeUndefined();
      expect(astra.overloading || astra.sweeping).toBe(false);
      await astra.summon();
      tick();
      expect(chunk).toHaveBeenCalledOnce();
      expect(astra.failed).toBe(true);
      expect(world.bodies).toHaveLength(0);

      vi.doUnmock('../src/combat/AstraBattle');
      const retry = astra.summon();
      requests[1].progress({ loaded: 1, total: 4 } as ProgressEvent);
      requests[0].progress({ loaded: 4, total: 4 } as ProgressEvent);
      requests[0].finish(pose());
      expect(astra.loadProgress).toBe(25);
      const model = pose();
      requests[1].finish(model);
      await retry;
      tick();
      expect(astra.unit!.mesh.getObjectById(model.root.id)).toBe(model.root);
      expect(world.bodies).toHaveLength(1);
    } finally {
      vi.doUnmock('../src/combat/AstraBattle');
      warn.mockRestore();
    }
  });

  it('allows retry after a failed GLB request without leaving a hidden combatant', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const load = vi.fn(async () => pose()).mockRejectedValueOnce(new Error('missing GLB'));
    try {
      astra = new AstraEncounter(world, load);
      await astra.summon();
      tick();
      expect(astra.failed).toBe(true);
      expect(astra.engaged).toBe(false);
      expect(world.bodies).toHaveLength(0);
      await astra.summon();
      tick();
      expect(astra.failed).toBe(false);
      expect(world.bodies).toHaveLength(1);
      expect(load).toHaveBeenCalledTimes(2);
    } finally {
      warn.mockRestore();
    }
  });

  it('defers loading, discards a stale summon and reuses the same rig after a reset', async () => {
    const load = vi.fn(async () => pose());
    astra = new AstraEncounter(world, load);
    tick();
    expect(load).not.toHaveBeenCalled();
    const loading = astra.summon();
    void astra.summon();
    astra.reset();
    await loading;
    tick();
    expect(world.bodies).toHaveLength(0);
    for (let i = 0; i < 2; i++) {
      await astra.summon();
      tick(149);
      expect(world.bodies).toHaveLength(1);
      expect(world.enemyProjectiles).toHaveLength(1);
      expect(player.lockedTarget).toBe(astra.unit);
      expect(world.scene.getObjectByName('Astra encounter')).toBe(astra.unit!.mesh);
      world.clearDynamicWorld();
      astra.reset();
      player.resetPosition();
      player.position.copy(astraLanding);
      expect(world.enemyProjectiles).toHaveLength(0);
      expect(world.scene.getObjectByName('Astra encounter')).toBeUndefined();
    }
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('uses the actual hit shape, damages the operator once and follows the moving rig', async () => {
    await astra.summon();
    tick();
    const unit = astra.unit!;
    expect(world.raycast(new V(-20, 1, 30), new V(0, 0, -1), 8)?.body).toBe(unit);
    expect(unit.collider.halfExtents().y).toBeCloseTo(.88, 4);
    const flare = unit.mesh.getObjectByName('Astra · Flare')!;
    expect(flare.scale.x).toBeCloseTo(1.1);
    tick(142);
    expect(world.enemyProjectiles).toHaveLength(0);
    tick(); // .75 s watch + 1.65 s flare, exactly 144 ticks including the spawn tick.
    const muzzle = flare.localToWorld(new V(0, 1.12, .78));
    expect(world.enemyProjectiles[0].position.distanceTo(muzzle)).toBeLessThan(.01);
    tick(35);
    expect(player.hp).toBe(4);
    expect(player.damage.immunity).toBeGreaterThan(0);
    tick(132);
    expect(world.getBodyPos(unit).x).not.toBe(-20);
    expect(world.getBodyPos(unit).distanceTo(unit.mesh.position)).toBeLessThan(.001);
  });

  it('cancels even a release-frame freeze, thaws, resists a second lock and rearms', async () => {
    await astra.summon();
    tick(143);
    const unit = astra.unit!;
    const freeze = () => world.applyStimulusToBody(unit, {
      phase: 'cryo', tier: 't2', thermalDelta: -100, kineticImpulse: 0, baseDamage: 10,
    }, new V(0,0,-1));
    astra.beforeStep(dt, player);
    world.step(dt, player.damage);
    freeze();
    astra.afterStep(dt, player, sun, true);
    expect(unit.state.isFrozen).toBe(true);
    expect(unit.mesh.getObjectByName('Astra · Flare')!.visible).toBe(false);
    tick(134);
    expect(world.enemyProjectiles).toHaveLength(0);
    expect(unit.state.isFrozen).toBe(false);
    freeze();
    expect(unit.state.isFrozen).toBe(false);
    expect(unit.state.hp).toBe(880);
    tick(480);
    freeze();
    expect(unit.state.isFrozen).toBe(true);
  });

  it('returns a real pulse through a pad and preserves the kinematic body after stasis', async () => {
    await astra.summon();
    tick(145);
    const shot = world.enemyProjectiles[0];
    const normal = shot.velocity.clone().normalize().negate();
    world.spawnSurfacePatch('repulsion_pad', shot.position.clone(), normal, 1);
    tick(3);
    expect(world.enemyProjectiles).toHaveLength(0);
    expect(astra.unit!.state.hp).toBe(835);
    expect(astra.unit!.state.isStasis).toBe(true);
    world.applyStimulusToBody(astra.unit!, {
      phase: 'thermal', tier: 't0', thermalDelta: 0, kineticImpulse: 0, baseDamage: 10,
    },new V(0,0,-1));
    expect(astra.unit!.state.hp).toBe(825);
    expect(astra.unit!.stasisStoredPower).toBe(0);
    expect(player.hp).toBe(5);
    tick(140);
    expect(astra.unit!.state.isStasis).toBe(false);
    expect(astra.unit!.body.isKinematic()).toBe(true);
  });

  it('drops the lock and cancels live shots on defeat without removing unrelated shots', async () => {
    await astra.summon();
    tick(146);
    world.spawnEnemyProjectile(new V(0,1,0), new V(1,0,0));
    world.applyStimulusToBody(astra.unit!, {
      phase: 'thermal', tier: 't1', thermalDelta: 0, kineticImpulse: 0, baseDamage: 900,
    },new V(0,0,-1));
    tick(160);
    expect(astra.unit!.state.destroyed).toBe(true);
    expect(astra.engaged).toBe(false);
    expect(player.lockedTarget).toBeNull();
    expect(world.enemyProjectiles).toHaveLength(1);
    expect(world.enemyProjectiles[0].owner).toBeUndefined();
    expect(player.hp).toBe(5);
  });

  it('changes phases at both exact thresholds, cancels an old well and schedules three separate landings', async () => {
    await astra.summon();
    tick();
    const unit = astra.unit!;
    unit.state.hp = 586;
    tick();
    expect(astra.phase).toBe(1);
    unit.state.hp = 585;
    tick(150);
    expect(astra.phase).toBe(2);
    expect(astra.wellKind).toBe('major');
    expect(astra.wellLight(player.position)?.pullRange).toBe(14);
    expect(player.velocity.z).toBeLessThan(0);
    expect(unit.mesh.position.y).toBeGreaterThan(3.8);
    unit.state.hp = 271;
    tick();
    expect(astra.phase).toBe(2);
    unit.state.hp = 270;
    tick();
    expect(astra.phase).toBe(3);
    expect(astra.wellKind).toBeNull();
    // A burst of more than 500 damage also breaks poise. Cast after recovery.
    expect(astra.broken).toBeGreaterThan(0);
    tick(270 + 148);
    expect(astra.wellKind).toBe('minor');
    const visible = () => world.scene.children.filter(c => c.name === 'Astra · Singularity' && c.visible).length;
    expect(visible()).toBe(0);
    tick(66);
    expect(visible()).toBe(1);
    expect(astra.wellLight(player.position)?.pullRange).toBe(9);
    tick(36);
    expect(visible()).toBe(2);
    tick(36);
    expect(visible()).toBe(3);
    expect(unit.mesh.position.y).toBeGreaterThan(6);
    player.position.z = 14;
    tick();
    expect(visible()).toBe(0);
    expect(astra.wellKind).toBeNull();
    expect(world.scene.getObjectByName('Astra · Singularity')).toBeUndefined();
  });

  it('resolves a real kinetic strike into a single overload and a 4.5 s vulnerable stance', async () => {
    world.addStaticBox(new V(0,-.5,0), new V(50,.5,50), new THREE.Group(), 'ground');
    world.world.updateSceneQueries();
    const supplies = new AstraSupplies(world);
    supplies.update(dt, player.position);
    await astra.summon();
    tick();
    const boss = astra.unit!;
    boss.state.hp = 585;
    tick(155);
    expect(astra.poise).toBeCloseTo(37);
    const geode = world.bodies.find(b => b.state.traits.has('VolatileOriginium'))!;
    expect(geode.state.destroyed).toBe(false);
    const aim = new V(-20, geode.mesh.position.y, 24).sub(geode.mesh.position).normalize();
    world.applyStimulusToBody(geode, {phase:'kinetic', tier:'t0', ...PHASE_CONFIGS.kinetic.t0}, aim);
    for (let i = 0; i < 120 && !astra.overloading; i++) tick();
    expect(astra.overloading).toBe(true);
    expect(geode.state.destroyed).toBe(true);
    expect(boss.state.hp).toBe(445);
    expect(astra.broken).toBeCloseTo(4.5);
    expect(astra.poise).toBe(0);
    expect(canCombatUnitAct(boss.state)).toBe(false);
    expect(astra.wellKind).toBeNull();
    tick(45);
    expect(astra.overloading).toBe(false);
    expect(boss.mesh.position.y).toBeCloseTo(.88, 2);
    expect(boss.state.hp).toBe(445);
    world.applyStimulusToBody(boss, {
      phase:'thermal', tier:'t1', thermalDelta:0, kineticImpulse:0, baseDamage:10,
    }, aim);
    expect(boss.state.hp).toBe(429);
    tick(224);
    expect(astra.broken).toBeGreaterThan(0);
    expect(world.enemyProjectiles).toHaveLength(0);
    tick(1);
    expect(astra.poise).toBe(100);
    expect(canCombatUnitAct(boss.state)).toBe(true);
  });

  it('interrupts all wells once on a hard control and applies the 30-point cost only once', async () => {
    await astra.summon();
    tick();
    const boss = astra.unit!;
    boss.state.hp = 585;
    tick(150);
    expect(astra.wellKind).toBe('major');
    world.applyStimulusToBody(boss, {
      phase: 'bio', tier: 't2', thermalDelta: 0, kineticImpulse: 0, baseDamage: 0,
    }, new V(0,0,-1));
    tick(60);
    expect(astra.poise).toBeCloseTo(7);
    expect(astra.wellKind).toBeNull();
    expect(world.scene.getObjectByName('Astra · Singularity')).toBeUndefined();
    expect(boss.mesh.position.y).toBeCloseTo(.88, 2);
    tick(74);
    expect(boss.state.resistsControl).toBe(true);
    expect(boss.state.isBound).toBe(false);
    expect(player.hp).toBe(5);
  });

  it.each([['grounded', 0, 2], ['airborne', 1.1, 5], ['dodging', 0, 5]] as const)(
    'uses player damage for the three ground waves while %s', async (mode, y, expected) => {
      await astra.summon();
      tick();
      astra.unit!.state.hp = 585;
      player.position.y = y;
      player.locomotion = mode;
      tick(145 + 421);
      expect(astra.wellKind).toBeNull();
      expect(player.hp).toBe(expected);
    });

  it.each([0, 1.5])('distinguishes physical strikes from debris passing at offset %f', async offset => {
    await astra.summon();
    tick();
    const stone = world.addDynamicSphere(new V(-23,1.6,24 + offset), .4,
      new THREE.Group(), 'projectile', ['MovableBody'], 3, 2);
    stone.body.setLinvel({x:16,y:0,z:0}, true);
    tick(20);
    if (offset) expect(astra.unit!.state.hp).toBe(900);
    else expect(astra.unit!.state.hp).toBeLessThan(900);
  });

  it('protects lake cargo, releases only fully charged rocks as fuel and clears stale wells on reset', async () => {
    world.addStaticBox(new V(0,-.5,0), new V(50,.5,50), new THREE.Group(), 'ground');
    const lake = world.addDynamicSphere(new V(-20, .5, 14), .5, new THREE.Group(), 'cargo', ['MovableBody'], 4, 2);
    const rock = world.addDynamicSphere(new V(-20, 1.25, 30), .55, new THREE.Group(), 'stone', ['MovableBody'], 4, 2);
    await astra.summon();
    tick();
    astra.unit!.state.hp = 585;
    tick(150);
    const aim = new V(0,0,-1);
    const kinetic = {phase:'kinetic', tier:'t2', thermalDelta:0, kineticImpulse:0, baseDamage:0} as const;
    const lockedAt = rock.body.translation().z;
    expect(lockedAt).toBeLessThan(30);
    world.applyStimulusToBody(rock, kinetic, aim);
    for (let i = 0; i < 4; i++) world.applyStimulusToBody(rock, {...kinetic, tier:'t0'}, aim);
    tick(290);
    expect(lake.body.translation().z).toBeCloseTo(14, 2);
    expect(rock.state.isStasis).toBe(true);
    expect(world.isChargedLaunch(rock)).toBe(false);
    expect(rock.body.translation().z).toBeCloseTo(lockedAt, 5);
    tick(25);
    expect(rock.state.destroyed).toBe(true);
    expect(astra.unit!.state.hp).toBe(445);
    expect(astra.overloading).toBe(true);
    world.clearDynamicWorld();
    astra.reset();
    expect(world.scene.getObjectByName('Astra · Singularity')).toBeUndefined();
    expect(astra.phase).toBe(1);
    expect(astra.poise).toBe(100);
    expect(astra.broken).toBe(0);
  });
});

describe('Astra move intent', () => {
  it('holds a real firing line during the last turn lock even when the target strafes', async () => {
    await astra.summon();
    tick(135);
    expect(astra.telegraphedMove).toBe('pulse');
    player.position.x += 3;
    tick(9);
    expect(world.enemyProjectiles).toHaveLength(1);
    expect(world.enemyProjectiles[0].velocity.x).toBeCloseTo(0);
    expect(astra.telegraphedMove).toBeNull();
    tick(50);
    expect(player.hp).toBe(5);
  });

  it('backs away when crowded, then closes from range and announces the well before release', async () => {
    await astra.summon();
    tick(145);
    player.position.z = 26;
    tick(109);
    const near = astra.unit!.mesh.position.z;
    expect(near).toBeLessThan(24);
    player.position.z = 36;
    tick(40);
    expect(astra.unit!.mesh.position.z).toBeGreaterThan(near);
    for (let i=0; i<240 && !astra.casting; i++) tick();
    expect(astra.telegraphedMove).toBe('well');
    expect(astra.wellKind).toBeNull();
  });
});

describe('Astra · third phase', () => {
  it('signals the new phase once and stops a real twin sweep on a release-frame bind', async () => {
    const chime = vi.spyOn(player.sound,'playAstraPhase');
    await astra.summon();
    tick();
    const unit = astra.unit!;
    unit.state.hp = 270;
    tick(270+150);
    expect(chime).toHaveBeenCalledExactlyOnceWith(3);
    expect(astra.wellKind).toBe('minor');
    player.position.x += 10;
    for (let i=0; i<620 && !astra.sweeping; i++) tick();
    expect(astra.sweeping).toBe(true);
    expect(world.scene.getObjectByName('Astra · Helix')).toBeDefined();
    expect(unit.mesh.getObjectByName('Astra · Infinity')?.visible).toBe(true);
    tick(48);
    astra.beforeStep(dt,player);
    world.step(dt,player.damage);
    unit.state.isBound = true;
    unit.state.boundTimer = 2;
    astra.afterStep(dt,player,sun,true);
    expect(astra.sweeping).toBe(false);
    expect(unit.mesh.getObjectByName('Astra · Infinity')?.visible).toBe(false);
    expect(world.scene.getObjectByName('Astra · Helix')).toBeUndefined();
    expect(chime).toHaveBeenCalledTimes(1);
  });

  it('plays victory stars in world space exactly once and recycles them after the sky clears', async () => {
    await astra.summon();
    tick();
    world.destroyBody(astra.unit!);
    tick();
    const stars = () => world.scene.children.filter(obj => obj.name === 'Astra · Stars');
    expect(stars()).toHaveLength(1);
    tick(159);
    expect(stars()).toHaveLength(0);
  });
});

describe('Astra · physical counters', () => {
  it('stops a channel, ground brace and fire stream the tick a burning meadow breaks poise', async () => {
    await astra.summon();
    tick();
    const unit = astra.unit!;
    unit.state.hp = 440; // 92 poise damage, no hard control
    tick(144);
    expect(astra.wellKind).toBe('major');
    expect(world.planGroundBrace).toBeDefined();
    expect(astra.poise).toBeCloseTo(8);
    world.reactMeadow('thermal',new V(-20,0,32),2);
    tick(60);
    expect(astra.poise).toBeCloseTo(2);
    expect(world.scene.getObjectByName('Astra · Fire spiral')).toBeDefined();
    tick(20);
    expect(astra.broken).toBeCloseTo(4.5);
    expect(unit.state.hp).toBe(440);
    expect(astra.wellKind).toBeNull();
    expect(world.scene.getObjectByName('Astra · Fire spiral')).toBeUndefined();
    expect(world.planGroundBrace).toBeUndefined();
  });
});

it('shows measured transfer only during an active request and reuses the cached rig', async () => {
  let report!: (event: ProgressEvent) => void;
  let finish!: (rig: ReturnType<typeof pose>) => void;
  astra = new AstraEncounter(world, progress => {
    report = progress;
    return new Promise(resolve => { finish = resolve; });
  });
  const loading = astra.summon();
  report({loaded: 4,total: 0} as ProgressEvent);
  expect(astra.loadProgress).toBeUndefined();
  report({loaded: 5,total: 8} as ProgressEvent);
  expect(astra.loadProgress).toBe(62);
  astra.reset();
  report({loaded: 8,total: 8} as ProgressEvent);
  expect(astra.loadProgress).toBeUndefined();
  finish(pose());
  await loading;
  tick();
  expect(astra.unit).toBeUndefined();
  await astra.summon();
  tick();
  expect(astra.unit).toBeDefined();
  expect(astra.loadProgress).toBeUndefined();
});
