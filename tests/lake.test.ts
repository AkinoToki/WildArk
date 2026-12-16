import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { LakeReflection, reflectInLake } from '../src/visuals/LakeReflection';
import { InteractiveWater } from '../src/visuals/InteractiveWater';
import { buildSkylineGeometry } from '../src/visuals/RuinedSkyline';
import { buildLakeBank } from '../src/visuals/LakeBank';
import { getFerryLanding } from '../src/visuals/FerryLanding';
import type { ProceduralMaterialSet } from '../src/visuals/ProceduralMaterials';

const lake = { minX: -40, maxX: -12, minZ: -18, maxZ: 14, surfaceY: .15 };

function openingView() {
  const view = new THREE.PerspectiveCamera(51,16/9,.1,320);
  view.position.set(-6.64,1.25,5.65);
  view.lookAt(-22.2,8.02,-12);
  return view;
}

describe('lake rendering budget and geometry', () => {
  it('uses one short-lived spray batch for hard entries, never for footsteps or dry land', () => {
    const water = new InteractiveWater(lake);
    const spray = water.group.getObjectByName('Lake impact spray') as THREE.Mesh<
      THREE.InstancedBufferGeometry, THREE.ShaderMaterial
    >;
    const ripples = spray.material.uniforms.uRipples.value as THREE.Vector4[];
    const light = new THREE.Color();
    const step = (dt: number) => water.update(dt,light,light,light,new THREE.Vector3(1,1,0));
    expect(spray.visible).toBe(false);
    water.addRipple(-18,11,1.15);
    water.addRipple(-18,18,1.8);
    expect(spray.visible).toBe(false);

    water.addRipple(-18,10,1.4);
    expect(spray.visible).toBe(true);
    step(.03);
    water.addRipple(-18.1,10,1.5); // Same entry, reported again by the skill.
    expect(ripples.filter(r => r.w > 1.15).map(r => r.w)).toEqual([1.5]);
    step(.52);
    water.addRipple(-22,10,1.7);
    step(.4);
    expect(spray.visible).toBe(true);
    step(.5);
    expect(spray.visible).toBe(false);

    water.addRipple(-20,10,1.4);
    water.reset();
    step(.01);
    expect(spray.visible).toBe(false);
    expect(ripples.every(r => r.w === 0)).toBe(true);
  });

  it('rejects invisible, distant and submerged views before rendering', () => {
    const mirror = new LakeReflection(lake);
    const view = openingView();
    expect(mirror.uniforms.uMirror.value).toBeNull();
    expect(mirror.visibility(view)).toBe(1);
    view.lookAt(9,3,7);
    expect(mirror.visibility(view)).toBe(0);
    view.position.set(140,3,30);
    view.lookAt(-22,0,0);
    expect(mirror.visibility(view)).toBe(0);
    view.position.set(-18,.14,4);
    expect(mirror.visibility(view)).toBe(0);
  });

  it('mirrors the camera, excludes unmarked meshes and restores the render target and shadows', () => {
    const mirror = new LakeReflection(lake);
    const view = openingView();
    const scene = new THREE.Scene();
    const pier = new THREE.Object3D(), water = new THREE.Object3D();
    scene.add(pier,water);
    reflectInLake(pier);
    const previous = new THREE.WebGLRenderTarget(1,1);
    const setRenderTarget = vi.fn();
    const renderer = {
      getRenderTarget: () => previous, shadowMap: { autoUpdate: true }, setRenderTarget,
      render: vi.fn((_scene: THREE.Scene, camera: THREE.Camera) => {
        expect(camera.position.y).toBeCloseTo(2*lake.surfaceY-view.position.y);
        expect(camera.layers.test(pier.layers)).toBe(true);
        expect(camera.layers.test(water.layers)).toBe(false);
        expect(view.layers.test(pier.layers)).toBe(true);
        expect(camera.projectionMatrix.elements.every(Number.isFinite)).toBe(true);
        expect(renderer.shadowMap.autoUpdate).toBe(false);
      }),
    };
    mirror.capture(renderer as unknown as THREE.WebGLRenderer,scene,view);
    expect(renderer.render).toHaveBeenCalledTimes(1);
    expect(setRenderTarget).toHaveBeenLastCalledWith(previous);
    expect(renderer.shadowMap.autoUpdate).toBe(true);
    const texture = mirror.uniforms.uMirror.value!;
    expect(texture.image.width).toBe(448);
    const target = setRenderTarget.mock.calls[0][0] as THREE.WebGLRenderTarget;
    expect(target.texture).toBe(texture);
    const dispose = vi.spyOn(target,'dispose');
    mirror.dispose();
    expect(mirror.uniforms.uMirror.value).toBeNull();
    expect(mirror.uniforms.uMirrorWeight.value).toBe(0);
    expect(dispose).toHaveBeenCalledOnce();
    previous.dispose();
  });

  it('keeps each connected skyline triangle inside one atlas tile with actual depth variation', () => {
    const geo = buildSkylineGeometry();
    const { position, uv, distanceLayer } = geo.attributes;
    const indices = geo.index!.array;
    let crossed = 0;
    for (let i=0; i<indices.length; i+=3) {
      const tile = (j: number) => Math.floor(uv.getX(indices[i+j])*3);
      if (tile(0) !== tile(1) || tile(0) !== tile(2)) crossed++;
    }
    expect(crossed).toBe(0);
    expect(position.array.every(Number.isFinite)).toBe(true);
    expect(new Set(distanceLayer.array).size).toBeGreaterThan(20);
    expect(indices.length / 3).toBeLessThan(8000);
    geo.dispose();
  });

  it('keeps the central crossing open and caches the dock without reusing a tipped crate pose', () => {
    const edge = buildLakeBank(lake);
    expect(edge.children.length).toBeLessThanOrEqual(4);
    for (const child of edge.children as THREE.Mesh[]) {
      const p = child.geometry.getAttribute('position');
      let maxInset = 0;
      for (let i=0; i<p.count; i++) {
        const x = p.getX(i), z = p.getZ(i);
        maxInset = Math.max(maxInset,Math.min(x-lake.minX,lake.maxX-x,z-lake.minZ,lake.maxZ-z));
      }
      expect(maxInset).toBeLessThan(2.6);
    }
    const material = new THREE.MeshStandardMaterial();
    const mats = { concretePanel:material, warmWood:material, nightWindowWarm:material } as ProceduralMaterialSet;
    const arena = {};
    const landing = getFerryLanding(arena,mats);
    landing.crates[0].rotateX(1.9);
    const reset = getFerryLanding(arena,mats);
    expect(reset).toBe(landing);
    expect(reset.crates[0].quaternion.w).toBe(1);
    const box = new THREE.Box3().setFromObject(reset.crates[0]);
    expect(box.getSize(new THREE.Vector3()).toArray()).toEqual([1.5,1.5,1.5]);
  });
});
