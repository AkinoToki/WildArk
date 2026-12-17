import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Group, Mesh, Scene, Vector3 as V } from 'three';
import { StarBolt, STAR_BOLT_RANGE } from '../src/combat/StarBolt';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';

let scene:Scene, physics:PhysicsWorld, bolts:StarBolt;
const origin = new V(0,1,0), aim = new V(0,1,-10);
const target = (depth = 10) => physics.addKinematicUnit(new V(0,1,-depth),new V(.35,.8,.2),
  new Group(),'Astra',900);

beforeEach(async () => {
  scene = new Scene();
  physics = new PhysicsWorld(scene,{
    onReactionLog:vi.fn(), onSound:vi.fn(), onFloatingNumber:vi.fn(), onSpRefill:vi.fn(),
  });
  await physics.init();
  bolts = new StarBolt(scene,physics);
});

afterEach(() => physics.world.free());

describe('playable Astra · star bolts', () => {
  it.each([10,60,144])('travels to the first real hit, exactly once at %i Hz', hz => {
    const enemy = target(), behind = target(12);
    physics.world.updateSceneQueries();
    const impact = bolts.onImpact = vi.fn();
    const start = origin.clone(), end = aim.clone();
    expect(bolts.fire(start,end)).toBe(true);
    start.set(50,0,0);
    end.set(80,20,12);
    const shot = scene.children.at(-1) as Mesh;
    const geometry = shot.geometry;
    bolts.update(.25);
    expect(shot.position.z).toBeCloseTo(-8);
    expect(enemy.state.hp).toBe(900);
    for (let i = 0; i < hz; i++) bolts.update(1/hz);
    expect(shot.geometry).not.toBe(geometry);
    expect(enemy.state.hp).toBe(874);
    expect(enemy.state.isStasis).toBe(false);
    expect(behind.state.hp).toBe(900);
    expect(impact).toHaveBeenCalledOnce();
    expect(impact.mock.calls[0][0].z).toBeCloseTo(-9.8);
    expect(shot.parent).toBeNull();
    expect(physics.enemyProjectiles).toHaveLength(0);
  });

  it('cannot tunnel through a thin barrier erected after launch', () => {
    const enemy = target();
    physics.world.updateSceneQueries();
    bolts.fire(origin,aim);
    bolts.update(.08);
    physics.addStaticBox(new V(0,1,-4),new V(.3,1,.01),new Group(),'cover');
    physics.world.updateSceneQueries();
    const hit = bolts.onImpact = vi.fn();
    bolts.update(.4);
    expect(hit.mock.calls[0][0].z).toBeCloseTo(-3.99);
    expect(enemy.state.hp).toBe(900);
  });

  it('uses the shield arc, freeze shatter and full damage to the back', () => {
    const guard = physics.addDynamicBox(aim,new V(.4,.9,.3),new Group(),'guard',
      ['CombatUnit','Armored','MovableBody'],6.5,4);
    guard.shieldYaw = 0;
    physics.world.updateSceneQueries();
    const shoot = (from:V) => {
      bolts.fire(from,aim);
      bolts.update(.35);
    };
    shoot(origin);
    expect(guard.state.hp).toBe(180-8);
    shoot(new V(0,1,-20));
    expect(guard.state.hp).toBe(180-8-26);
    guard.state.isFrozen = true;
    shoot(origin);
    expect(guard.state.hp).toBe(180-8-26-65);
    expect(guard.state.isFrozen).toBe(false);
    expect(guard.body.linvel().y).toBe(0);
  });

  it('adds energy to a stasis stone without creating fresh locks', () => {
    const rock = physics.addDynamicBox(aim,new V(.5,.5,.5),new Group(),'stone',['MovableBody'],4,2);
    physics.world.updateSceneQueries();
    bolts.fire(origin,aim);
    bolts.update(.4);
    expect(rock.state.isStasis).toBe(false);
    expect(rock.body.linvel().z).toBeLessThan(0);
    physics.applyStimulusToBody(rock,{phase:'kinetic',tier:'t2',thermalDelta:0,baseDamage:0,kineticImpulse:0},
      new V(0,0,-1));
    const stored = rock.stasisStoredPower;
    bolts.fire(origin,aim);
    bolts.update(.4);
    expect(rock.state.isStasis).toBe(true);
    expect(rock.stasisStoredPower).toBeGreaterThan(stored);
  });

  it('expires at max range and clears the bounded pool including impact flashes', () => {
    const far = target(STAR_BOLT_RANGE+.5);
    physics.world.updateSceneQueries();
    expect(bolts.fire(origin,origin)).toBe(false);
    const hit = bolts.onImpact = vi.fn();
    for (let i = 0; i < 5; i++) expect(bolts.fire(origin,aim)).toBe(true);
    expect(bolts.fire(origin,aim)).toBe(false);
    const first = scene.children[1] as Mesh, shape = first.geometry;
    bolts.update(2);
    expect(hit).not.toHaveBeenCalled();
    expect(far.state.hp).toBe(900);
    expect(scene.children).toEqual([far.mesh]);
    const near = target(4);
    physics.world.updateSceneQueries();
    bolts.fire(origin,aim);
    bolts.update(.15);
    expect(first.geometry).not.toBe(shape);
    bolts.fire(origin,aim);
    bolts.clear();
    bolts.update(1);
    expect(hit).toHaveBeenCalledOnce();
    expect(near.state.hp).toBe(874);
    expect(scene.children).toEqual([far.mesh,near.mesh]);
    expect(bolts.fire(origin,aim)).toBe(true);
    expect(scene.children.at(-1)).toBe(first);
    expect(first.geometry).toBe(shape);
    expect(first.scale.x).toBe(1);
  });
});
