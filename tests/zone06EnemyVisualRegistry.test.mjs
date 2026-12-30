import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { Group, Mesh, MeshStandardMaterial, Scene, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { FieldEnemies } from '../src/combat/FieldEnemies';
import { Zone06EnemyVisualRegistry } from '../src/combat/Zone06EnemyVisualRegistry';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { SandboxArena } from '../src/sandbox/SandboxArena';
import { createProceduralMaterials } from '../src/visuals/ProceduralMaterials';
import { WorldFrame } from '../src/world/WorldFrame';

const noop = () => {};
const model = () => ({root:new Group(), dispose:vi.fn()});
afterEach(() => vi.unstubAllGlobals());

it('restores each imported colour after status tints without mutating shared materials or textures', async () => {
  const world = new PhysicsWorld(new Scene(),{
    onReactionLog:noop, onSound:noop, onSpRefill:noop, onFloatingNumber:noop,
  });
  await world.init();
  const registry = Zone06EnemyVisualRegistry.forWorld(world);
  try {
    const texture = new Texture(), releaseTexture = vi.spyOn(texture, 'dispose');
    const red = new MeshStandardMaterial({color:0xc74234, map:texture});
    const blue = new MeshStandardMaterial({color:0x226e8e});
    const original = [red,blue];
    const single = new Mesh(undefined,red), multi = new Mesh(undefined,original);
    const fallback = new Group(), cue = new Group();
    const mount = registry.mount('keystone_prism',fallback.add(cue),cue);
    const turret = world.addStaticBox(new Vector3(0,1,0),new Vector3(1,1,1),mount,'失控法术炮台',['CombatUnit']);
    const remove = registry.register('keystone_prism',{root:new Group().add(single,multi)});
    const owned = multi.material;
    expect(single.material).toBe(owned[0]);
    expect(single.material).not.toBe(red);
    expect(single.material.map).toBe(texture);
    const releases = owned.map(m => vi.spyOn(m,'dispose'));
    for (const [frozen,bound,tint] of [[true,false,0x38bdf8],[false,true,0xb6e3cf],[false,false,null]]) {
      Object.assign(turret.state,{isFrozen:frozen,isBound:bound,boundTimer:1});
      world.step(1/60);
      expect(owned.map(m => m.color.getHex())).toEqual([tint ?? 0xc74234,tint ?? 0x226e8e]);
      expect(original.map(m => m.color.getHex())).toEqual([0xc74234,0x226e8e]);
    }
    remove();
    expect(single.material).toBe(red);
    expect(multi.material).toBe(original);
    for (const release of releases) expect(release).toHaveBeenCalledOnce();
    expect(releaseTexture).not.toHaveBeenCalled();
  } finally {
    registry.dispose();
    world.world.free();
  }
});

it('keeps overrides local, retires superseded models once and ignores stale removals', () => {
  const world = {}, registry = Zone06EnemyVisualRegistry.forWorld(world);
  expect(Zone06EnemyVisualRegistry.forWorld({})).not.toBe(registry);
  const a = model(), b = model();
  const remove = registry.register('keystone_centurion', a);
  const cue = new Group(), fallback = new Group().add(cue);
  const host = registry.mount('keystone_centurion', fallback, cue);
  expect(host.getObjectById(a.root.id)).toBe(a.root);
  expect(() => registry.register('keystone_prism', a)).toThrow();
  registry.register('keystone_centurion', b);
  remove();
  expect(a.dispose).toHaveBeenCalledOnce();
  expect(a.root.parent).toBeNull();
  expect(host.getObjectById(b.root.id)).toBe(b.root);
  registry.dispose();
  registry.dispose();
  expect(b.dispose).toHaveBeenCalledOnce();
  expect(fallback.parent).toBe(host);
  expect(cue.parent).toBe(fallback);
});

it('keeps the late guard rig as fallback, the attack cue visible and the relay guard separate', async () => {
  const world = {}, enemies = new FieldEnemies(world);
  const guard = enemies.guard, warning = guard.mesh.getObjectByName('warning');
  const ready = enemies.prepareGuard(async () => {
    const bytes = readFileSync('src/assets/characters/wildark-guard/Web/WildArk-Guard-Web.glb');
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(() => ({
      name:'EXT_texture_webp', loadTexture:async () => new Texture(),
    }));
    return (await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset+bytes.length),'')).scene;
  });
  const art = model();
  const restore = Zone06EnemyVisualRegistry.forWorld(world).register('keystone_bulwark', art);
  await ready;
  guard.model.update(.12,'telegraph',.68,0,false,true);
  expect(guard.mesh.getObjectById(art.root.id)).toBe(art.root);
  expect(guard.mesh.getObjectByName('warning')).toBe(warning);
  expect(warning.visible).toBe(true);
  expect(guard.mesh.getObjectByName('body')).toBeUndefined();
  expect(enemies.relay[1].mesh.getObjectByName('body').isSkinnedMesh).toBe(true);
  restore();
  expect(guard.mesh.getObjectByName('body').isSkinnedMesh).toBe(true);
  expect(guard.mesh.getObjectByName('warning')).toBe(warning);
});

it('retains actor labels, physical pivots and the turret reticle across arena resets and live swaps', async () => {
  const gradient = () => ({addColorStop:noop});
  const ctx = new Proxy({createLinearGradient:gradient,createRadialGradient:gradient,
    getImageData:() => ({data:new Uint8Array(0)})}, {get:(obj,k) => Reflect.get(obj,k) ?? noop});
  vi.stubGlobal('Path2D',class {});
  vi.stubGlobal('document',{createElement:() => ({getContext:() => ctx})});
  const world = new PhysicsWorld(new Scene(),{
    onReactionLog:noop, onSound:noop, onSpRefill:noop, onFloatingNumber:noop,
  });
  await world.init();
  const registry = Zone06EnemyVisualRegistry.forWorld(world);
  try {
    const frame = new WorldFrame(world, noop);
    const arena = new SandboxArena(world.scene, world, createProceduralMaterials());
    const enemies = new FieldEnemies(world);
    const turret = model(), guard = model();
    const restore = registry.register('keystone_prism', turret);
    registry.register('keystone_bulwark', guard);
    for (let i=0; i<2; i++) {
      arena.rebuild();
      enemies.reset();
      frame.enter('singularity',{x:-20,z:24});
      const gun = world.bodies.find(sb => sb.state.label === '失控法术炮台');
      const soldier = world.bodies.find(sb => sb.state.label === '重装游击盾卫');
      expect(soldier.mesh.getObjectById(guard.root.id)).toBe(guard.root);
      expect(soldier.state.traits.has('Armored')).toBe(true);
      expect(gun.mesh.getObjectById(turret.root.id)).toBe(turret.root);
      expect(gun.mesh.getObjectById(arena.industry.reticle.id)).toBe(arena.industry.reticle);
      expect(turret.root.getWorldPosition(new Vector3()).toArray()).toEqual([-26,0,26]);
      expect(turret.root.getWorldDirection(new Vector3()).x).toBeCloseTo(1);
      if (i===1) {
        const handle = gun.collider.handle;
        gun.state.hp = 17;
        restore();
        expect(gun.mesh.getObjectById(arena.industry.turret.id)).toBe(arena.industry.turret);
        expect(gun.state.hp).toBe(17);
        expect(world.bodyByHandle.get(handle)).toBe(gun);
        expect(turret.dispose).toHaveBeenCalledOnce();
      }
    }
  } finally {
    registry.dispose();
    world.world.free();
  }
});
