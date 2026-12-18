import { Group, PerspectiveCamera, Scene, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { recoverField } from '../src/sandbox/FieldRecovery';
import { WorldState } from '../src/sandbox/WorldState';
import { actionHint } from '../src/ui/PrtsHud';

let physics:PhysicsWorld,player:PlayerController,world:WorldState;
beforeEach(async ()=>{
  physics=new PhysicsWorld(new Scene(),{
    onReactionLog:vi.fn(), onSound:vi.fn(), onFloatingNumber:vi.fn(), onSpRefill:vi.fn(),
  });
  await physics.init();
  physics.addStaticBox(new Vector3(0,-.5,0),new Vector3(46,.5,46),new Group(),'ground');
  physics.addStaticBox(new Vector3(-26,.8,-2),new Vector3(3.5,.8,3.5),new Group(),'island');
  physics.addStaticBox(new Vector3(-26,2.8,-2),new Vector3(.8,1.2,.8),new Group(),'console');
  physics.addStaticBox(new Vector3(31,5,-34),new Vector3(3.5,5,3.5),new Group(),'tower');
  physics.world.updateSceneQueries();
  world=new WorldState();
  player=new PlayerController(physics.scene,new PerspectiveCamera(),physics,new EnergyCircuit(),new SoundSynth());
  player.position.set(-3,0,-18);
  player.hp=0;
  player.locomotion='defeated';
});
afterEach(()=>physics.world.free());

describe('field recovery',()=>{
  it('does not move a living player, including during the defeat preview',()=>{
    player.hp=1;
    expect(recoverField(player,world,true)).toBeUndefined();
    expect(player.hp).toBe(1);
    expect(player.position.z).toBe(-18);
  });

  it('respects the original deployment when no beacon is active',()=>{
    player.flight.configure('lake',false);
    expect(recoverField(player,world,true)).toBe('寒湖南岸');
    expect(player.position.z).toBeCloseTo(16.7);
    expect(player.flight.unlocked).toBe(false);
    player.hp=0;
    expect(recoverField(player,world,false)).toBe('起降坪');
    expect(player.position.z).toBeCloseTo(22);
  });

  it('returns an east deployment to the old road while no relay is online',()=>{
    physics.addStaticBox(new Vector3(70,-.5,30),new Vector3(20,.5,12),new Group(),'east');
    physics.world.updateSceneQueries();
    expect(recoverField(player,world,false,true)).toBe('树庭南路');
    expect(player.position).toMatchObject({x:60,z:32});
    world.beacons.add('tower');
    player.hp=0;
    expect(recoverField(player,world,false,true)).toBe('观测信标');
  });

  it('uses the newest lit beacon and preserves hard-won rewards and ongoing experiments',()=>{
    world.beacons.add('lake').add('rift').add('tower');
    world.destroyedByGameplay.add('rift.wall');
    world.rotorStopped=true;
    world.claimSkyReward();
    player.energy.collectCore(true);
    player.asAstra=true;
    player.flight.configure('lake',true);
    player.velocity.set(0,-8,0);
    const cargo=physics.addDynamicBox(new Vector3(10,2,0),new Vector3(.5,.5,.5),new Group(),'cargo',['MovableBody'],2,1);
    physics.pendingTetherTarget=cargo;
    const count=physics.world.bodies.len();
    expect(recoverField(player,world,true)).toBe('观测信标');
    expect(player.position.y).toBeCloseTo(10,1);
    expect(player.position.x).toBeCloseTo(31.5);
    expect(player.position).toEqual(player.group.position);
    expect(player.velocity.length()).toBe(0);
    expect(player.asAstra && player.flight.unlocked).toBe(true);
    expect(player.energy.getCost('thermal','t2')).toBe(3);
    expect(player.hp).toBe(player.maxHp);
    expect(physics.pendingTetherTarget).toBeNull();
    expect(physics.world.bodies.len()).toBe(count);
    expect(world.beacons.size).toBe(3);
    expect(world.destroyedByGameplay.has('rift.wall')).toBe(true);
    expect(world.rotorStopped).toBe(true);
    expect(world.skyReward).toBe('amplified');
  });

  it('respects obstructing cargo, missing support and live repulsion fields',()=>{
    world.beacons.add('lake').add('tower');
    const box=physics.addDynamicBox(new Vector3(31,11.1,-34),new Vector3(3.4,1,3.4),new Group(),'cargo',['MovableBody'],2,1);
    physics.world.updateSceneQueries();
    physics.spawnSurfacePatch('repulsion_pad',new Vector3(-26,1.6,-.1),new Vector3(0,1,0),1);
    expect(recoverField(player,world,false)).toBe('寒湖信标');
    expect(player.position.z).toBeLessThan(-2);
    expect(physics.bodies).toContain(box);
    expect(box.state.destroyed).toBe(false);
    expect(physics.patches).toHaveLength(1);
  });

  it('leaves the boss prompt in charge of a lost duel and advertises N everywhere else',()=>{
    const dead={hp:0,locomotion:'defeated',pendingTetherLabel:null,lockedTargetLabel:null} as const;
    expect(actionHint(dead,true)).toBe('');
    expect(actionHint(dead)).toMatch(/^N/);
  });
});
