import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Group, PerspectiveCamera, Scene, Vector3 as V } from 'three';
import { DRY, WeatherCycle } from '../src/core/Weather';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { SoundSynth } from '../src/core/SoundSynth';
import type { InputSnapshot } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { MeadowReactions, meadowHeight } from '../src/physics/MeadowReactions';
import { PlayerController } from '../src/player/PlayerController';

describe('weather fronts', () => {
  it('keeps the same live object and blends from the actual sky when interrupted', () => {
    const w = new WeatherCycle(), state = w.state;
    w.cycle();
    w.update(2.3);
    expect(state.rain).toBeCloseTo(.5);
    w.select('mist');
    w.update(0);
    expect(state.rain).toBeCloseTo(.5);
    w.update(4.6);
    expect(state.mist).toBe(1);
    expect(state.rain).toBe(0);
    w.update(150);
    expect(w.current).toBe('mist');
    w.select('auto');
    w.update(28);
    expect(w.current).toBe('clear');
    expect(w.state).toBe(state);
  });

  it('retains rainwater during fog and dries out even on long frames', () => {
    const w = new WeatherCycle();
    w.update(36);
    expect(w.current).toBe('wind');
    w.update(24);
    expect(w.current).toBe('rain');
    w.update(36);
    expect(w.current).toBe('mist');
    expect(w.state.wet).toBe(1);
    w.update(18);
    expect(w.state.wet).toBeCloseTo(.5);
    expect(w.remaining).toBe(10);
    w.update(18);
    expect(w.state).toEqual(DRY);
    const slow = new WeatherCycle();
    slow.update(124*1000+114);
    expect(slow.state.wet).toBeCloseTo(.5);
    const fast = new WeatherCycle();
    for (let i=0;i<114*60;i++) fast.update(1/60);
    expect(fast.current).toBe(slow.current);
    for (const k of Object.keys(DRY) as (keyof typeof DRY)[]) {
      expect(fast.state[k]).toBeCloseTo(slow.state[k],7);
    }
  });
});

const lake = {minX:-40,maxX:-12,minZ:-18,maxZ:14,surfaceY:.15};
const grass = new V(29.5,meadowHeight(29.5,28.5),28.5);

describe('grass and weather', () => {
  it('extinguishes the front in a shower and regrows scorched wet grass in 0.6s', () => {
    const meadow = new MeadowReactions(lake,{...DRY,rain:1,wet:1});
    expect(meadow.react('thermal',grass,.6)).toBe(1);
    const i = [...meadow.burning][0];
    meadow.step(1.9);
    expect([...meadow.burning]).toEqual([i]);
    meadow.step(.1);
    expect(meadow.burning.size).toBe(0);
    expect(meadow.react('bio',grass,.6)).toBe(1);
    meadow.step(.5);
    expect(meadow.pixels[i*4+1]).toBeGreaterThan(0);
    meadow.step(.1);
    expect(meadow.pixels[i*4+1]).toBe(0);
  });

  it('lets a dry gale carry fire farther, only downwind', () => {
    const run = (wind:number) => {
      const meadow = new MeadowReactions(lake,{...DRY,wind});
      meadow.react('thermal',grass,.6);
      meadow.step(5.9);
      return [...meadow.burning].map(i => meadow.x(i)-grass.x+grass.z-meadow.z(i));
    };
    expect(Math.max(...run(0))).toBe(5);
    const far = run(1);
    expect(Math.min(...far)).toBe(0);
    expect(Math.max(...far)).toBe(8);
  });
});

describe('weather and traversal', () => {
  let world: PhysicsWorld, player: PlayerController;
  const state = {...DRY};
  const dt = 1/60;
  const update = (buttons: Partial<InputSnapshot> = {}) => {
    player.update(dt,{moveX:0,moveZ:0,mouseDX:0,mouseDY:0,selectSlot:null,...buttons} as InputSnapshot,false);
    world.step(dt);
  };
  beforeEach(async () => {
    Object.assign(state,DRY);
    const scene = new Scene();
    world = new PhysicsWorld(scene,{onReactionLog:vi.fn(),onSpRefill:vi.fn(),onSound:vi.fn(),
      onFloatingNumber:vi.fn(),onWeatherEffect:vi.fn()},state);
    await world.init();
    world.addStaticBox(new V(0,-.5,0),new V(50,.5,50),new Group(),'ground');
    world.world.updateSceneQueries();
    const sound = new SoundSynth();
    sound.enabled = false;
    player = new PlayerController(scene,new PerspectiveCamera(),world,new EnergyCircuit(),sound);
    player.position.set(0,0,12);
  });
  afterEach(() => world.world.free());

  it('widens a grounded frost cast on wet soil without changing lake placement', () => {
    state.wet = 1;
    player.setPhase('cryo');
    player.camera.position.set(0,2,14);
    player.camera.lookAt(0,0,5);
    update({aimHeld:true,lmbReleased:true});
    expect(world.patches[0].radius).toBeCloseTo(4.5);
    expect(world.callbacks.onWeatherEffect).toHaveBeenCalledWith('cryo',expect.any(V),4.5);
    player.position.set(-21,0,16.7);
    for (let i=0;i<50;i++) update();
    player.camera.position.set(-21,2,16);
    player.camera.lookAt(-21,.15,8);
    update({aimHeld:true,lmbReleased:true});
    expect(world.bodies.some(b=>b.isIceFloe)).toBe(true);
    expect(world.patches).toHaveLength(1);
  });

  it('starts steam at the visible surface when the ray would reach land beyond the far shore', () => {
    player.position.set(-21,0,16.7);
    player.setPhase('thermal');
    player.camera.position.set(-21,2,16);
    player.camera.lookAt(-21,.15,-16.4);
    update({aimHeld:true,lmbReleased:true});
    expect(world.climate.hasSteam(new V(-21,2,-16.4))).toBe(true);
    expect(world.bodies.some(b=>b.isIceFloe)).toBe(false);
    expect(world.meadow.burning.size).toBe(0);
  });

  it('lifts gliders over water, deduplicates steam and clears it on expiry and reset', () => {
    const water = new V(-21,.15,8);
    world.reactMeadow('thermal',water,1.65);
    world.reactMeadow('thermal',water,1.65);
    expect(world.callbacks.onWeatherEffect).toHaveBeenCalledTimes(1);
    player.position.set(-21,2,8);
    player.locomotion='gliding';
    update();
    expect(player.velocity.y).toBeGreaterThan(0);
    expect(world.climate.hasSteam(player.position)).toBe(true);
    for (let i=0;i<65;i++) world.step(.05);
    expect(world.climate.hasSteam(player.position)).toBe(false);
    world.reactMeadow('thermal',water,1.65);
    world.clearDynamicWorld();
    expect(world.climate.hasSteam(player.position)).toBe(false);
  });

  it('casts onto the flooded spillway in clear weather without treating the apron as a lake', () => {
    world.addStaticBox(new V(169,-.5,36),new V(22,.5,12),new Group(),'spillway');
    world.world.updateSceneQueries();
    player.position.set(162,0,39.4);
    player.setPhase('cryo');
    player.camera.position.set(162,2,41);
    player.camera.lookAt(162,0,33.5);
    update({aimHeld:true,lmbReleased:true});
    expect(world.patches[0]?.kind).toBe('ice_slide');
    expect(world.patches[0]?.radius).toBeCloseTo(4.5);
    expect(world.bodies.some(b=>b.isIceFloe)).toBe(false);
    expect(world.isInWater(new V(162,0,33.5))).toBe(false);
    expect(world.climate.frostAt(new V(169,0,36.5))).toBe(1);
    expect(state.wet).toBe(0);
  });

  it('admits a thermal lift above runoff but not the dry island, upper floors or cut corners',()=>{
    world.addStaticBox(new V(169,-.5,36),new V(22,.5,12),new Group(),'spillway');
    world.world.updateSceneQueries();
    for (const [x,y,z] of [[169,0,36.52],[165,.14,36.52],[149,0,29.4],[169,0,27.7],[169,0,48]]) {
      const p=new V(x,y,z);
      expect(world.climate.canSteam(p)).toBe(false);
      world.reactMeadow('thermal',p,1.65);
      expect(world.climate.hasSteam(p)).toBe(false);
    }
    player.position.set(164,0,40.1);
    player.setPhase('thermal');
    player.camera.position.set(164,2,42.5);
    player.camera.lookAt(164,0,34);
    update({aimHeld:true,lmbReleased:true});
    expect(world.climate.hasSteam(new V(164,2,34))).toBe(true);
    player.position.set(164,2,34);
    player.locomotion='gliding';
    update();
    expect(player.velocity.y).toBeGreaterThan(0);
    world.clearDynamicWorld();
    expect(world.climate.hasSteam(player.position)).toBe(false);
  });

  it('increases the launch speed along the pad normal during a gale', () => {
    state.wind = 1;
    world.spawnSurfacePatch('repulsion_pad',player.position.clone(),new V(0,1,0),2.4);
    update();
    expect(player.velocity.y).toBeCloseTo(17.5*1.25-24*dt);
    expect(player.velocity.x).toBe(0);
  });
});
