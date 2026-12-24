import { Traversal } from '../src/player/Traversal';
import { Vector3, Box3, Group, InstancedMesh, Light, Matrix4, Mesh, Scene } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { newHomestead, place, recipes, stations, tend, useStation } from '../src/recovery/sim/homestead';
import { HomesteadScene } from '../src/recovery/world/HomesteadScene';
import { buildHomesteadModel } from '../src/recovery/world/HomesteadModels';
import { wildPost } from '../src/recovery/world/WildPost';
import { postSky } from '../src/recovery/world/PostFestival';

describe('Permanent outpost restoration art', () => {
  it('hangs two strands over the walking lane, dims in daylight and brightens in rain without extra lights', () => {
    const dark = wildPost(1,false);
    expect(dark.getObjectByName('暖窗 · 灯芯')).toBeUndefined();
    const street = wildPost(1,true).clone();
    const bulbs = street.getObjectByName('暖窗 · 雾光') as InstancedMesh;
    const pool = street.getObjectByName('暖窗 · 投影') as Mesh;
    const wash = () => (pool.material as import('three').ShaderMaterial).uniforms.power.value;
    expect(bulbs.count).toBe(15);
    const m = new Matrix4();
    for (let i=3; i<bulbs.count; i++){
      bulbs.getMatrixAt(i,m);
      expect(m.elements[13]).toBeGreaterThan(3.5);
    }
    expect(street.children.length).toBeLessThanOrEqual(4);
    street.traverse(o => expect(o).not.toBeInstanceOf(Light));
    postSky(street,1,0);
    const day = wash();
    postSky(street,.5,0);
    const dusk = wash();
    postSky(street,0,0);
    const night = wash();
    postSky(street,0,1);
    expect(wash()).toBeGreaterThan(night);
    expect(night).toBeGreaterThan(dusk);
    expect(dusk).toBeGreaterThan(day);
    expect(pool.material).toMatchObject({ depthTest:true, depthWrite:false });
  });

  it.each([0,2])('adds the mechanical indicator on restored station %i while keeping two batches', i=>{
    const old = wildPost(i,false), active = wildPost(i,true);
    expect(active.children).toHaveLength(2);
    const count = (o: Group) => (o.children[1] as Mesh).geometry.attributes.position.count;
    expect(count(active)).toBeGreaterThan(count(old));
  });

  it('keeps the wheat shade inside the original footprint and preserves the switch', () => {
    for(const stage of [0,1]){
      const light = buildHomesteadModel('lantern',stage,true);
      const box = new Box3().setFromObject(light,true);
      const [w,d] = recipes.lantern.footprint;
      expect(Math.max(box.max.x,-box.min.x)).toBeLessThanOrEqual(w/2);
      expect(Math.max(box.max.z,-box.min.z)).toBeLessThanOrEqual(d/2);
      expect(box.max.y).toBeLessThanOrEqual(2.4);
      expect(light.children).toHaveLength(stage+1);
    }
  });

  it('keeps a grounded approach available for F but preserves jump-and-climb at the same counter',async()=>{
    const noop=()=>{};
    const physics=new PhysicsWorld(new Scene(),{onReactionLog:noop,onFloatingNumber:noop,onSpRefill:noop,onSound:noop});
    await physics.init();
    try {
      const scene=new HomesteadScene(physics);
      const home=newHomestead();
      const traversal=new Traversal(physics);
      const right=new Vector3(1,0,0);
      for (const restored of [false,true]){
        home.stops[1].restored=restored;
        scene.sync(home);
        physics.world.step();
        const feet=new Vector3(108.35,0,24);
        expect(traversal.grab(feet,right,new Group(),true)).toBe(false);
        expect(feet.x).toBe(108.35);
        expect(traversal.grab(feet.setY(.45),right,new Group(),false)).toBe(true);
        traversal.reset();
      }
    } finally {physics.world.free();}
  });

  it('applies the street reward to existing lanterns and releases the strand when changing saves', async () => {
    const noop = () => {};
    const physics = new PhysicsWorld(new Scene(), {
      onReactionLog:noop, onFloatingNumber:noop, onSpRefill:noop, onSound:noop,
    });
    await physics.init();
    try {
      const field = new HomesteadScene(physics);
      const h = newHomestead();
      const p = {x:14,y:0,z:28,turn:0};
      const feet = {...p,z:30};
      expect(place(h,'lantern',p,feet)).toBe('');
      field.sync(h);
      const count = physics.world.colliders.len();
      const shade = () => (physics.scene.getObjectByName('lantern painted body') as Mesh).geometry;
      const plain = shade();
      const old = structuredClone(h);
      h.cargo.grain = 4;
      useStation(h,1,stations[1]);
      if(!h.stops[1].restored) useStation(h,1,stations[1]);
      expect(h.stops[1].restored).toBe(true);
      const before = structuredClone(h);
      field.sync(h);
      expect(h).toEqual(before);
      expect(shade()).not.toBe(plain);
      const strand = physics.scene.getObjectByName('暖窗 · 雾光') as InstancedMesh;
      const release = vi.fn();
      strand.addEventListener('dispose',release);
      field.sync(h);
      expect(physics.scene.getObjectByName('暖窗 · 雾光')).toBe(strand);
      expect(physics.world.colliders.len()).toBe(count);
      tend(h,h.pieces[0],feet);
      field.sync(h);
      expect(physics.scene.getObjectByName('lantern lamp')).toBeUndefined();
      field.sync(old);
      expect(release).toHaveBeenCalledOnce();
      expect(shade()).toBe(plain);
      expect(physics.scene.getObjectByName('暖窗 · 雾光')).toBeUndefined();
      expect(physics.world.colliders.len()).toBe(count);
    } finally {
      physics.world.free();
    }
  });
});
