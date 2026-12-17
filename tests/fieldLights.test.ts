import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AstraGravity } from '../src/combat/AstraGravity';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { ImpactFeedback } from '../src/visuals/ImpactFeedback';
import { lightOperator } from '../src/visuals/OperatorLighting';
import { SingularityVfx } from '../src/visuals/SingularityVfx';
import { vfxMasks } from '../src/visuals/VfxMasks';
import { SoundSynth } from '../src/core/SoundSynth';
import { PlayerController } from '../src/player/PlayerController';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';

const V = THREE.Vector3;
let world: PhysicsWorld, f: ImpactFeedback, player: PlayerController;
const hub = new V(-20,0,24), up = new V(0,1,0);

beforeEach(async () => {
  const scene = new THREE.Scene();
  world = new PhysicsWorld(scene, {
    onFloatingNumber:vi.fn(), onReactionLog:vi.fn(), onSound:vi.fn(), onSpRefill:vi.fn(),
  });
  await world.init();
  const sound = new SoundSynth();
  sound.enabled = false;
  player = new PlayerController(scene,new THREE.PerspectiveCamera(),world,new EnergyCircuit(),sound);
  player.position.set(-20,0,30);
  f = new ImpactFeedback(scene);
});

afterEach(() => world.world.free());

describe('local spill on the highland', () => {
  it('keeps three shadowless slots independent through a chain explosion, overload and reset', () => {
    const lamps = () => world.scene.children.filter(x => x instanceof THREE.PointLight);
    const initial = lamps();
    expect(initial).toHaveLength(3);
    expect(initial.every(x => !x.castShadow && x.visible)).toBe(true);
    world.spawnSurfacePatch('burning_zone',new V(2,0,0),up,2,true);
    world.spawnSurfacePatch('ice_slide',new V(-6,0,0),up,2);
    const source = { center:hub, age:1, radius:1.55, collapse:0 };
    const { field, well } = f.lights;
    f.lights.update(.1,new V(),world,source);
    expect(field.color.r).toBeGreaterThan(field.color.b);
    expect(field.position.x).toBe(2);
    const blue = well.intensity;
    expect(blue).toBeGreaterThan(0);
    expect(well.color.b).toBeGreaterThan(well.color.r);
    f.emit({kind:'explosion',phase:'thermal',position:new V(),strength:1,radius:4},new V());
    f.lights.update(.05,new V(-5,0,0),world,{...source,collapse:.36});
    expect(field.intensity).toBeGreaterThan(0);
    expect(field.color.b).toBeGreaterThan(field.color.r);
    expect(well.intensity).toBeGreaterThan(blue);
    expect(well.color.r).toBeGreaterThan(well.color.b);
    expect(f.light.intensity).toBe(22);
    f.reset();
    expect(lamps()).toEqual(initial);
    for (const l of [field,well,f.light]) expect(l.intensity).toBe(0);
  });

  it('uses burning meadow cells even when there is no cast plate, and extinguishes with the fire', () => {
    const p = new V(7,0,14);
    expect(world.meadow.react('thermal',p,3)).toBeGreaterThan(0);
    f.lights.update(.16,p,world);
    expect(f.lights.field.intensity).toBeGreaterThan(0);
    world.meadow.react('cryo',p,6);
    f.lights.update(.16,p,world);
    expect(f.lights.field.intensity).toBe(0);
  });

  it('keeps warnings dark, follows the closest falling well, and leaves no mark after interruption', () => {
    const print = vi.fn(), wells = new AstraGravity(world,print);
    wells.spawn('rain',hub);
    wells.afterStep(1,player,true);
    expect(wells.lightSource(hub)).toBeUndefined();
    wells.afterStep(1,player,true);
    expect(wells.lightSource(new V(-24,0,20))?.center.x).toBeCloseTo(-23.6);
    wells.clear();
    expect(wells.lightSource(hub)).toBeUndefined();
    expect(print).not.toHaveBeenCalled();
    wells.spawn('well',hub);
    wells.afterStep(3.7,player,true);
    wells.afterStep(.05,player,true);
    expect(print).toHaveBeenCalledTimes(1);
    expect(wells.lightSource(hub)).toBeUndefined();
  });

  it('retains light through a real core crossing then releases it and stamps exactly once', () => {
    const print = vi.fn(), wells = new AstraGravity(world,print);
    wells.spawn('horizon',hub);
    world.addDynamicSphere(new V(-20,1.55,24),.3,new THREE.Group(),'geode',['MovableBody','VolatileOriginium'],1,1);
    wells.beforeStep(.016,player);
    expect(wells.afterStep(.016,player,true)).toBe(true);
    expect(wells.lightSource(hub)?.collapse).toBeGreaterThan(0);
    wells.afterStep(.7,player,true);
    expect(wells.lightSource(hub)).toBeUndefined();
    expect(print).toHaveBeenCalledTimes(1);
  });

  it('binds directional rim light to unlit atlases without tinting the base texture', () => {
    const mat = new THREE.MeshBasicMaterial();
    lightOperator(mat,new THREE.DirectionalLight(),f.light,undefined,f.lights);
    const renderer = {} as THREE.WebGLRenderer;
    const shader = { ...THREE.ShaderLib.basic, uniforms:{} } as THREE.WebGLProgramParametersWithUniforms;
    mat.onBeforeCompile(shader,renderer);
    f.lights.update(.05,hub,world,{ center:hub,age:.75,radius:1.55,collapse:0 });
    mat.onBeforeRender(renderer,world.scene,player.camera,new THREE.BufferGeometry(),new THREE.Mesh(),new THREE.Group());
    expect(shader.uniforms.waWellPos.value).toBe(f.lights.well.position);
    expect(shader.uniforms.waWell.value.z).toBeGreaterThan(0);
    expect(mat.color.getHex()).toBe(0xffffff);
  });

  it('draws the expanding fracture shell only at high FX during overload', () => {
    const fx = new SingularityVfx();
    const shell = fx.root.getObjectByName('Astra · overload shell')!;
    const ready = vfxMasks.uMasksReady;
    try {
      fx.update(1,7,1.55,true,.43);
      expect(shell.visible).toBe(false);
      ready.value = 1;
      fx.update(1,7,1.55,true,.43);
      expect(shell.visible).toBe(true);
      fx.update(1,7,1.55,false,.43);
      expect(shell.visible).toBe(false);
      fx.update(1,7,1.55,true,.86);
      expect(shell.visible).toBe(false);
    } finally { ready.value = 0; }
  });
});
