import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Group, PerspectiveCamera, Scene, Vector3 as V } from 'three';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { InputManager, type InputSnapshot } from '../src/core/InputManager';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { AstraArts, boltRecovery, wellRecovery } from '../src/player/AstraArts';
import { starAim, wellSite, WELL_HEIGHT } from '../src/player/AstraTarget';

let world:PhysicsWorld, player:PlayerController, kit:AstraArts, scene:Scene;
beforeEach(async () => {
  scene = new Scene();
  world = new PhysicsWorld(scene, {
    onFloatingNumber:vi.fn(),onReactionLog:vi.fn(),onSound:vi.fn(),onSpRefill:vi.fn(),
  });
  await world.init();
  world.addStaticBox(new V(0,-.5,0),new V(40,.5,40),new Group(),'ground');
  world.world.updateSceneQueries();
  const sound = new SoundSynth();
  sound.enabled = false;
  player = new PlayerController(scene,new PerspectiveCamera(),world,new EnergyCircuit(),sound);
  player.position.set(0,0,0);
  player.camera.position.set(0,3,4);
  player.camera.lookAt(0,0,-9);
  player.asAstra = true;
  player.locomotion = 'grounded';
  kit = new AstraArts(scene,player,vi.fn());
});
afterEach(() => {
  world.world.free();
  vi.unstubAllGlobals();
});

function tick(input:Partial<InputSnapshot>, dt=.02) {
  kit.prepare(dt,{lmbHeld:false,lmbReleased:false,aimHeld:false,tabHeld:false,resetPressed:false,...input});
  kit.beforeStep(dt);
  kit.afterStep(dt,false);
}
const deploy = { wellPressed:true, wellReleased:true };

describe('Astra operator targeting', () => {
  it('keeps Q for the opponent and allows manual RMB targeting elsewhere', () => {
    player.lockedTarget = world.addKinematicUnit(new V(5,1.2,-8),new V(.5,.8,.5),new Group(),'Astra',900);
    world.world.updateSceneQueries();
    const tip = new V(.25,1.2,-.6);
    expect(starAim(player,false,tip).target.x).toBe(5);
    expect(starAim(player,true,tip).target.x).toBeCloseTo(0);
    expect(wellSite(player,false)?.center.x).toBe(5);
    expect(wellSite(player,true)?.floor.z).toBeCloseTo(-9);
  });

  it('blocks a well behind a wall even with lock grace and keeps the muzzle on the near side', () => {
    player.lockedTarget = world.addKinematicUnit(new V(0,1,-8),new V(.5,.8,.5),new Group(),'dummy',90);
    world.addStaticBox(new V(0,1,-.65),new V(4,1,.08),new Group(),'low wall');
    world.world.updateSceneQueries();
    expect(wellSite(player,false)).toBeUndefined();
    expect(starAim(player,false,new V(.3,1.2,-1)).origin.z).toBe(0);
    tick(deploy);
    expect(kit.wellWait).toBe(0);
  });

  it('previews on the lake surface and spends the cooldown only on release', () => {
    player.position.x = player.camera.position.x = -25;
    tick({wellPressed:true,wellHeld:true});
    const marker = scene.getObjectByName('Astra · Well placement')!;
    expect(marker.position.y).toBeCloseTo(world.waterBounds.surfaceY+.065);
    expect(kit.well.active).toBe(false);
    expect(kit.wellWait).toBe(0);
    tick({wellReleased:true});
    const center = kit.well.lightSource!.center;
    expect(center.y).toBeCloseTo(world.waterBounds.surfaceY + WELL_HEIGHT);
    expect(center.z).toBeCloseTo(marker.position.z);
    expect(marker.parent).toBeNull();
    expect(kit.wellWait).toBe(wellRecovery);
  });
});

describe('Astra skill lifecycle', () => {
  it('keeps the four SP pools and current phase, supports sustained fire, and never queues a locked cast', () => {
    const fire = vi.spyOn(kit.bolts,'fire');
    player.asAstra = false;
    tick({...deploy,starPressed:true});
    player.asAstra = true;
    tick({starHeld:true});
    expect(fire).not.toHaveBeenCalled();
    expect(kit.well.active).toBe(false);
    player.setPhase('bio');
    const sp = {...player.energy.getAllSp()};
    tick({starPressed:true,starHeld:true});
    tick({starHeld:true},boltRecovery-.01);
    expect(fire).toHaveBeenCalledOnce();
    tick({starHeld:true});
    expect(fire).toHaveBeenCalledTimes(2);
    tick(deploy);
    expect(kit.well.active).toBe(true);
    expect(player.activePhase).toBe('bio');
    expect(player.energy.getAllSp()).toEqual(sp);
  });

  it('makes a single tap work, clears live effects on switch or death, and retains cooldown until reset', () => {
    tick({starPressed:true});
    tick(deploy);
    const first = kit.well.lightSource!.center.clone();
    player.camera.lookAt(4,0,-5);
    tick(deploy);
    expect(kit.well.lightSource?.center).toEqual(first);
    expect(scene.getObjectByName('Astra · Star bolt')).toBeDefined();
    player.asAstra = false;
    tick({});
    expect(scene.getObjectByName('Astra · Star bolt')).toBeUndefined();
    expect(kit.well.lightSource).toBeUndefined();
    player.asAstra = true;
    tick(deploy);
    expect(kit.wellWait).toBeGreaterThan(6);
    expect(kit.well.active).toBe(false);
    kit.reset();
    tick(deploy);
    expect(kit.well.active).toBe(true);
    player.hp = 0;
    kit.afterStep(.03,true);
    expect(kit.well.active).toBe(false);
    expect(kit.available).toBe(false);
  });

  it('interrupts a placement on wheel, charge, roll or lost focus without spending the well', () => {
    for (const cancel of [{tabHeld:true},{lmbHeld:true},{resetPressed:true},{}]) {
      tick({wellPressed:true,wellHeld:true});
      expect(kit.placing).toBe(true);
      tick(cancel);
      tick({wellReleased:true});
      expect(kit.well.active).toBe(false);
    }
    tick({wellPressed:true,wellHeld:true});
    player.locomotion = 'rolling';
    tick({wellReleased:true,starPressed:true});
    expect(kit.wellWait + kit.boltWait).toBe(0);
    expect(kit.placing).toBe(false);
  });

  it('distinguishes a fast Z tap from blur, Escape and command shortcuts', () => {
    vi.stubGlobal('window',new EventTarget());
    vi.stubGlobal('document',new EventTarget());
    const input = new InputManager(new EventTarget() as HTMLElement);
    const key = (type:string,code:string,props = {}) => window.dispatchEvent(Object.assign(new Event(type),{code},props));
    key('keydown','KeyZ'); key('keyup','KeyZ');
    expect(input.sample(.02)).toMatchObject({...deploy,wellHeld:false});
    expect(input.sample(.02).wellReleased).toBe(false);
    key('keydown','KeyX',{ctrlKey:true});
    key('keydown','KeyZ',{metaKey:true});
    expect(input.sample(.02)).toMatchObject({wellPressed:false,starPressed:false});
    for (const interrupt of [()=>window.dispatchEvent(new Event('blur')),()=>key('keydown','Escape')]) {
      key('keydown','KeyZ');
      expect(input.sample(.02).wellHeld).toBe(true);
      interrupt(); key('keyup','KeyZ');
      expect(input.sample(.02)).toMatchObject({wellHeld:false,wellReleased:false});
    }
  });
});
