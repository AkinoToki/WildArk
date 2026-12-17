import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { ArtsVfx } from '../src/visuals/ArtsVfx';
import { Plume } from '../src/visuals/ArtsPlumes';
import { vfxMasks } from '../src/visuals/VfxMasks';

const V = THREE.Vector3;
function fixture() {
  const scene = new THREE.Scene();
  const physics = new PhysicsWorld(scene, {
    onReactionLog:vi.fn(), onFloatingNumber:vi.fn(), onSpRefill:vi.fn(), onSound:vi.fn(),
  });
  const art = new ArtsVfx(physics);
  const mesh = scene.getObjectByName('Arts plumes') as THREE.Mesh<THREE.InstancedBufferGeometry,THREE.ShaderMaterial>;
  const geo = mesh.geometry;
  const modes = () => Array.from({length:geo.instanceCount},(_,i) => geo.attributes.ink.getW(i));
  return { scene, physics, art, mesh, geo, modes };
}

describe('arts brush instances', () => {
  it('aligns sparks to simulated velocities and keeps one pool across quality changes', () => {
    const { scene, physics, art, mesh, geo, modes } = fixture();
    art.update(0);
    expect(mesh.visible).toBe(false);
    const before = scene.children.length;
    const { flow } = geo.attributes;
    physics.spawnBurst(new V(2,1,4),0xff5b3a,2);
    physics.spawnBurst(new V(1,1,2),0x34d399,1);
    const [slow,fast] = physics.particles;
    slow.velocity.set(0,0,0);
    fast.velocity.set(-6,8,0);
    slow.width = fast.width = .26;
    art.setQuality(false);
    art.update(.01);
    expect(modes()).toEqual([Plume.Spark,Plume.Spark,Plume.Spore]);
    expect(flow.getW(0)).toBeCloseTo(2.5);
    expect(flow.getW(1)).toBeCloseTo(4.5);
    expect(new V().fromBufferAttribute(flow,1)).toEqual(fast.velocity);
    expect(mesh.material.uniforms.uMasksReady).toBe(vfxMasks.uMasksReady);
    art.setQuality(true);
    art.update(.01);
    expect(modes().filter(mode => mode === Plume.Flame)).toHaveLength(2);
    expect(scene.children).toHaveLength(before);
    expect(geo.attributes.flow).toBe(flow);
  });

  it('aligns cracks with the contact plane, tapers hot drafts, and drops all brushes on reset', async () => {
    const { physics, art, mesh, geo, modes } = fixture();
    await physics.init();
    try {
      const normal = new V(1,2,-1).normalize();
      physics.spawnSurfacePatch('ice_slide',new V(2,1,3),normal,3.4);
      physics.spawnSurfacePatch('burning_zone',new V(-1,0,3),new V(0,1,0),3,true);
      art.update(0);
      art.update(.28);
      const full = geo.instanceCount;
      const { place, flow } = geo.attributes;
      expect(modes()[0]).toBe(Plume.Frost);
      expect(place.getW(0)).toBeCloseTo(3.4);
      expect(new V().fromBufferAttribute(flow,0).distanceTo(normal)).toBeLessThan(.00001);
      const offset = new V().fromBufferAttribute(place,0).sub(physics.patches[0].mesh.position);
      expect(offset.dot(normal)).toBeGreaterThan(.05);
      art.setQuality(false);
      art.update(0);
      expect(geo.instanceCount).toBeLessThan(full);
      expect(modes()).toContain(Plume.Flame);
      expect(modes()).toContain(Plume.Spark);
      physics.clearDynamicWorld();
      art.update(0);
      expect(geo.instanceCount).toBe(0);
      expect(mesh.visible).toBe(false);
    } finally { physics.world.free(); }
  });

  it('retains the original stasis cage until the shared masks are ready and leaves the arrow intact', async () => {
    const { physics, art } = fixture();
    await physics.init();
    const ready = vfxMasks.uMasksReady;
    const old = ready.value;
    try {
      ready.value = 0;
      const lock = { phase:'kinetic',tier:'t2',thermalDelta:0,kineticImpulse:0,baseDamage:0 } as const;
      const stones = [-3,3].map(x => {
        const body = physics.addDynamicSphere(new V(x,1,0),1,new THREE.Group(),'stone',['MovableBody'],5,3);
        physics.applyStimulusToBody(body,lock,new V(1,0,0));
        return body;
      });
      const cage = stones[0].stasisCage!, arrow = stones[0].stasisArrow!;
      art.update(.02);
      expect(cage.material).toBeInstanceOf(THREE.MeshBasicMaterial);
      const dispose = vi.spyOn(cage.material as THREE.Material,'dispose');
      ready.value = 1;
      art.update(.02);
      art.update(.02);
      expect(dispose).toHaveBeenCalledTimes(1);
      expect(cage.material).toBeInstanceOf(THREE.ShaderMaterial);
      expect(cage.material).toBe(stones[1].stasisCage!.material);
      expect(stones[0].stasisArrow).toBe(arrow);
      expect(arrow.visible).toBe(true);
    } finally {
      ready.value = old;
      physics.world.free();
    }
  });

  it('caps and reuses a saturated plume buffer', () => {
    const { physics, art, geo } = fixture();
    const place = geo.attributes.place as THREE.InstancedBufferAttribute;
    physics.particleLimit = place.count+1;
    physics.spawnBurst(new V(),0xff5b3a,physics.particleLimit);
    art.update(.02);
    expect(geo.instanceCount).toBe(place.count);
    physics.particles.length = 0;
    physics.spawnBurst(new V(),0x34d399,2);
    art.update(.02);
    expect(geo.instanceCount).toBe(2);
    expect(geo.attributes.place).toBe(place);
    expect(place.updateRanges).toEqual([{start:0,count:8}]);
  });
});
