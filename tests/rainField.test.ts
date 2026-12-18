import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { DRY } from '../src/core/Weather';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { RainField } from '../src/visuals/RainField';
import { rainRoof } from '../src/visuals/WeatherGround';
import { InteractiveWater } from '../src/visuals/InteractiveWater';

const V = THREE.Vector3;
const wet = { rain:1, mist:.35, wind:.48, wet:.7 };
type Batch = THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

describe('highland showers', () => {
  it('uses one persistent instanced batch, scaling density and following the active camera', () => {
    const scene = new THREE.Scene();
    const field = new RainField(scene);
    const batch = scene.getObjectByName('Highland rain') as Batch;
    const camera = new THREE.PerspectiveCamera();
    const u = batch.material.uniforms;
    const seed = batch.geometry.attributes.aSeed;
    field.update(.25,camera,DRY,true);
    expect(batch.visible).toBe(false);
    expect(batch.geometry.instanceCount).toBe(0);
    expect(u.uRoof.value.version).toBe(0);
    field.update(.016,camera,wet,true);
    expect(rainRoof.value).toBe(u.uRoof.value);
    const max = batch.geometry.instanceCount;
    expect(max).toBe(seed.count);
    expect(batch.visible).toBe(true);
    expect(batch.material.depthWrite).toBe(false);
    expect(batch.material.depthTest).toBe(true);
    expect(batch.material.forceSinglePass).toBe(true);
    field.update(.016,camera,{...wet,rain:.5},true);
    expect(batch.geometry.instanceCount).toBe(Math.round(max*.5));
    const cutaway = new THREE.PerspectiveCamera();
    cutaway.position.set(5,22,-31);
    field.update(.016,cutaway,wet,false);
    expect(u.uEye.value).toEqual(cutaway.position);
    expect(batch.geometry.instanceCount).toBeLessThan(max);
    expect(batch.geometry.attributes.aSeed).toBe(seed);
    expect(scene.children.length).toBe(1);
    field.update(.016,camera,{...wet,rain:0},true);
    expect(batch.visible).toBe(false);
  });

  it('keeps separate rain cover across old town, the terraces and the highland after a world reset',async()=>{
    const scene=new THREE.Scene();
    const physics=new PhysicsWorld(scene,{
      onFloatingNumber:vi.fn(), onReactionLog:vi.fn(), onSpRefill:vi.fn(), onSound:vi.fn(),
    });
    await physics.init();
    try {
      const field=new RainField(scene,physics);
      const camera=new THREE.PerspectiveCamera();
      const cover=(x:number,y:number)=>physics.addStaticBox(new V(x,y-.5,3),new V(3,.5,5),new THREE.Group(),'roof');
      cover(-24,3);cover(76,13.5);cover(176,17);cover(150,6);
      field.update(.016,camera,wet,true);
      const map=rainRoof.value!.image;
      const n=map.width;
      const height=(x:number)=>{
        const i=Math.floor((.5+x/100)*n);
        const j=Math.floor(n*.53)+n*Math.floor(i/n);
        return (map.data as Float32Array)[i%n+n*j];
      };
      expect(map.height).toBe(n*3);
      expect([-24,76,176,149,151].map(height)).toEqual([3,13.5,17,6,6]);
      physics.clearDynamicWorld();
      cover(76,7);
      field.update(.016,camera,wet,true);
      expect([76,176,149,151].map(height)).toEqual([7,0,0,0]);
    } finally { physics.world.free(); }
  });

  it('clips rain to the highest static surface including a compound roof and a late ramp', async () => {
    const scene = new THREE.Scene();
    const physics = new PhysicsWorld(scene, {
      onFloatingNumber:vi.fn(), onReactionLog:vi.fn(), onSpRefill:vi.fn(), onSound:vi.fn(),
    });
    await physics.init();
    try {
      const field = new RainField(scene,physics);
      const batch = scene.getObjectByName('Highland rain') as Batch;
      const map = batch.material.uniforms.uRoof.value as THREE.DataTexture;
      const camera = new THREE.PerspectiveCamera();
      const height = (x:number,z:number) => {
        const n = map.image.width;
        const cell = (x:number) => Math.floor((.5 + x/100)*n);
        return (map.image.data as Float32Array)[cell(x) + n*cell(z)];
      };
      const roof = physics.addStaticBox(new V(1,4,0),new V(3,.5,4),new THREE.Group(),'crossing');
      physics.world.createCollider(RAPIER.ColliderDesc.cuboid(2,.6,3).setTranslation(4,2,0),roof.body);
      field.update(.016,camera,wet,true);
      expect(height(-20,2)).toBeCloseTo(.15);
      expect(height(1,0)).toBeCloseTo(4.5);
      expect(height(5,0)).toBeCloseTo(6.6);
      const initial = map.version;
      field.update(.016,camera,wet,true);
      expect(map.version).toBe(initial);
      physics.addStaticBox(new V(-26,1,8),new V(1.5,.1,5),new THREE.Group(),'ferry',[],
        new THREE.Quaternion().setFromAxisAngle(new V(1,0,0),.12));
      field.update(.016,camera,wet,true);
      expect(height(-26,5)).toBeGreaterThan(height(-26,11));
      expect(map.version).toBe(initial+1);
      physics.clearDynamicWorld();
      field.update(.016,camera,wet,true);
      expect(height(-26,5)).toBeCloseTo(.15);
      expect(height(1,0)).toBe(0);
    } finally {
      physics.world.free();
    }
  });

  it('keeps all eight player ripples and the ice mask independent from rainfall', () => {
    const lake = new InteractiveWater({minX:-40,maxX:-12,minZ:-18,maxZ:14,surfaceY:.15});
    const surface = lake.group.children.find(m => m instanceof THREE.Mesh && m.material.uniforms?.uRain) as Batch;
    const u = surface.material.uniforms;
    for (let i=0; i<8; i++) lake.addRipple(-21, i, .8);
    const before = u.uRipples.value.map((v:THREE.Vector4) => v.clone());
    const ice = u.uFrost.value;
    lake.setWeather(wet);
    expect(u.uRain.value).toBe(1);
    expect(u.uRipples.value).toEqual(before);
    expect(u.uFrost.value).toBe(ice);
    lake.setWeather(DRY);
    expect(u.uRain.value).toBe(0);
    expect(u.uRipples.value).toEqual(before);
  });
});
