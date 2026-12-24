import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Scene, Group, PerspectiveCamera, Vector3 as V, MeshBasicMaterial } from 'three';
import { FieldEnemies } from '../src/combat/FieldEnemies';
import { inRelayLane, relayPosts } from '../src/combat/RelayPatrol';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { SoundSynth } from '../src/core/SoundSynth';
import { PlayerController } from '../src/player/PlayerController';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { meadowHeight } from '../src/physics/MeadowReactions';
import { buildMeadow } from '../src/visuals/HighlandTerrain';
import type { ProceduralMaterialSet } from '../src/visuals/ProceduralMaterials';

let world: PhysicsWorld, enemies: FieldEnemies, player: PlayerController;
const dt = 1/60;
beforeEach(async()=>{
  const scene = new Scene();
  world = new PhysicsWorld(scene,{
    onReactionLog:vi.fn(), onSpRefill:vi.fn(), onFloatingNumber:vi.fn(), onSound:vi.fn(),
  });
  await world.init();
  buildMeadow(world, {meadowGround:new MeshBasicMaterial()} as unknown as ProceduralMaterialSet);
  const sound = new SoundSynth();
  sound.enabled = false;
  player = new PlayerController(scene,new PerspectiveCamera(),world,new EnergyCircuit(),sound);
  enemies = new FieldEnemies(world);
  enemies.reset();
  world.world.updateSceneQueries();
  player.position.set(-19,0,-21);
});
afterEach(()=>world.world.free());
function tick(n=1,active=true) {
  for(let i=0;i<n;i++){
    player.damage.beginFrame(dt);
    enemies.beforeStep(dt,player,false,false,active);
    world.step(dt,player.damage);
    enemies.afterStep(dt,player);
  }
}
function patrol(){
  return world.bodies.filter(b=>b.state.traits.has('CombatUnit') && b.state.traits.has('Flammable'));
}

it('starts only near the requested bank, keeps a retreat intact and retires without claiming kills',()=>{
  const count = world.bodies.length;
  tick(2,false);
  expect(world.bodies).toHaveLength(count);
  player.position.set(54,0,-10);
  tick();
  expect(world.bodies).toHaveLength(count);
  player.position.set(-19,0,-21);
  tick(33);
  const [bug,guard]=patrol();
  expect(world.bodies).toHaveLength(count+2);
  expect(guard.state.traits.has('Armored')).toBe(true);
  expect(bug.mesh.getObjectByName('warning')!.visible).toBe(true);
  expect(world.getBodyPos(guard).x).toBeGreaterThan(relayPosts.guard.x);
  player.position.set(30,0,-12);
  tick(2);
  expect(patrol()[0]).toBe(bug);
  expect(enemies.relayCleared).toBe(false);
  player.lockedTarget=bug;
  tick(2,false);
  expect(world.bodies).toHaveLength(count);
  expect(player.lockedTarget).toBeNull();
  expect(enemies.relayCleared).toBe(false);
  expect(world.callbacks.onSpRefill).not.toHaveBeenCalled();
});

it('counts actual removals once and never turns a silent teardown into a victory',()=>{
  tick(4);
  const [bug,guard]=patrol();
  for (const b of [bug,guard]) {
    world.applyStimulusToBody(b,{
      phase:'kinetic',tier:'t0',thermalDelta:0,kineticImpulse:0,baseDamage:1000,
    },new V(1,0,0));
    expect(enemies.relayCleared).toBe(b===guard);
  }
  tick(20);
  expect(enemies.relayCleared).toBe(true);
  tick(1,false);
  expect(enemies.relayCleared).toBe(false);
  tick();
  for(const b of patrol())world.destroyBody(b,true);
  expect(enemies.relayCleared).toBe(false);
});

it('keeps the frozen approach, high crossing and cliff path quiet, even during patrol',()=>{
  const floe=world.spawnIceFloe(new V(-27,world.waterBounds.surfaceY,-15));
  world.world.updateSceneQueries();
  const windup=vi.spyOn(player.sound,'playWindup');
  for(const p of [new V(-19.25,8,-28),new V(-25,4,-21),new V(-27,.45,-15),
      new V(-32,meadowHeight(-32,-33),-33),new V(-37,0,-21)]){
    player.position.copy(p);
    expect(inRelayLane(p)).toBe(false);
    tick(20);
  }
  expect(floe.state.destroyed).toBe(false);
  expect(windup).not.toHaveBeenCalled();
  expect(player.hp).toBe(player.maxHp);
  expect(patrol()).toHaveLength(2);
  expect(enemies.relayCleared).toBe(false);
});

it('turns real grass heat into an updraft and shield opening, then allows frost to quench it',()=>{
  player.position.set(-37,0,-21);
  tick(4);
  const guard=patrol()[1],at=world.getBodyPos(guard).setY(0);
  expect(guard.shieldYaw).not.toBeNull();
  expect(world.reactMeadow('thermal',at,2)).toBeGreaterThan(2);
  expect(world.meadow.hasUpdraft(at)).toBe(true);
  tick(12);
  expect(guard.state.isBurning).toBe(true);
  expect(guard.shieldYaw).toBeNull();
  world.reactMeadow('cryo',at,3);
  tick(2);
  expect(guard.state.isBurning).toBe(false);
  expect(guard.shieldYaw).not.toBeNull();
});

it('does not materialize inside existing buildings or players and leaves a blocked post uncredited',()=>{
  world.addStaticBox(new V(-30,3,-21),new V(3,3,3),new Group(),'住宅');
  world.world.updateSceneQueries();
  player.position.set(-23,0,-21);
  tick();
  expect(patrol()).toHaveLength(1);
  const bug = patrol()[0];
  expect(world.getBodyPos(bug).distanceTo(player.position)).toBeGreaterThan(2.3);
  world.destroyBody(bug);
  expect(enemies.relayCleared).toBe(false);
});

it('shares normal attack lockouts when approaching both enemies from the middle',()=>{
  const windup=vi.spyOn(player.sound,'playWindup');
  player.position.set(-26.5,0,-21);
  tick(30);
  expect(windup).toHaveBeenCalledWith('slug');
  expect(windup).toHaveBeenCalledWith('guard');
  const [bug,guard]=patrol();
  world.applyStimulusToBody(guard,{
    phase:'cryo',tier:'t1',thermalDelta:-100,kineticImpulse:0,baseDamage:0,
  },new V(-1,0,0));
  world.applyStimulusToBody(bug,{
    phase:'bio',tier:'t1',thermalDelta:0,kineticImpulse:0,baseDamage:0,
  },new V(1,0,0));
  tick(45);
  expect(guard.state.isFrozen).toBe(true);
  expect(bug.state.isBound).toBe(true);
  expect(player.hp).toBe(player.maxHp);
  for(const b of [guard,bug])expect(b.mesh.getObjectByName('warning')!.visible).toBe(false);
});
