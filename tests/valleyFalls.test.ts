import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { cloudUniforms } from '../src/visuals/CloudLight';
import { getBrushField } from '../src/visuals/BrushField';
import { DRY } from '../src/core/Weather';
import { ValleyFalls } from '../src/visuals/ValleyFalls';

function fixture(sun?:THREE.Color) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(-19,16,9);
  const falls = new ValleyFalls(scene,sun);
  const root = scene.getObjectByName('ValleyFalls')!;
  const water = root.children.find(node =>
    (node as THREE.Mesh).material instanceof THREE.ShaderMaterial
  ) as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  return {camera,falls,root,water};
}

describe('northern viaduct waterfall', () => {
  it('stays outside playable terrain and batches both the spray and streams', () => {
    const {root, water} = fixture();
    expect(root.children).toHaveLength(2);
    const bounds = new THREE.Box3().setFromObject(root);
    expect(bounds.max.z).toBeLessThan(-50);
    expect(bounds.min.y).toBeLessThan(0);
    expect(water.material.depthWrite).toBe(false);
    expect(water.material.forceSinglePass).toBe(true);
    expect(water.geometry.index!.count/3).toBeLessThan(500);
  });

  it('uses the sky projection and live sun across the waterfall, pool and spray', () => {
    const sun = new THREE.Color('#fff5e0');
    const {camera, falls, root, water} = fixture(sun);
    expect(falls.root).toBe(root);
    expect(falls.shelf.parent).toBe(root);
    const {uniforms, fragmentShader} = water.material;
    expect(uniforms.pigment.value).toBe(getBrushField());
    expect(uniforms.waDeck).toBe(cloudUniforms.waDeck);
    expect(uniforms.waCloudTime).toBe(cloudUniforms.waCloudTime);
    expect(fragmentShader).toContain('cloudVisibility(pigment,world)');
    sun.set('#ff9e40');
    falls.update(1,camera,{...DRY,wind:1});
    expect(uniforms.key.value).toBe(sun);
  });

  it('retains multiple heights of spray only in the near draw range', () => {
    const {camera, falls, water} = fixture();
    const {index,attributes,drawRange} = water.geometry;
    function sprayLevels(z:number) {
      camera.position.z = z;
      falls.update(0,camera,DRY);
      const heights = new Set<number>();
      for (let i=0;i<drawRange.count;i++) {
        const vertex = index!.getX(i);
        if (attributes.stream.getZ(vertex)>0) heights.add(attributes.position.getY(vertex));
      }
      return heights;
    }
    const near = sprayLevels(0);
    expect(near.size).toBeGreaterThanOrEqual(3);
    expect(sprayLevels(52).size).toBe(0);
    expect(sprayLevels(0)).toEqual(near);
  });

  it('retains runoff after rain and advances faster during showers without rebuilding buffers', () => {
    const {camera,falls,water} = fixture();
    const positions = water.geometry.attributes.position;
    const u = water.material.uniforms;
    falls.update(1,camera,DRY);
    const dryFlow = u.flow.value;
    falls.update(1,camera,{rain:1,wet:1,wind:.7,mist:.4});
    expect(u.flow.value-dryFlow).toBeGreaterThan(dryFlow);
    expect(u.gust.value).toBe(.7);
    expect(u.veil.value).toBe(.4);
    const peak = u.runoff.value;
    falls.update(1,camera,{...DRY,wet:.8});
    expect(u.runoff.value).toBeGreaterThan(0);
    expect(u.runoff.value).toBeLessThan(peak);
    falls.update(1,camera,DRY);
    expect(u.runoff.value).toBe(0);
    expect(water.geometry.attributes.position).toBe(positions);
  });

  it('drops the spray and small ribbons at distance and restores them on return', () => {
    const {camera,falls,root,water} = fixture();
    const countAt = (x:number,z:number) => {
      camera.position.set(x,12,z);
      falls.update(0,camera,DRY);
      return water.geometry.drawRange.count;
    };
    const near = countAt(-29,0);
    const far = countAt(48,48);
    expect(far).toBeLessThan(near);
    expect(far).toBeGreaterThan(0);
    expect(water.material.uniforms.detail.value).toBe(0);
    countAt(0,310);
    expect(root.visible).toBe(false);
    expect(countAt(-29,0)).toBe(near);
    expect(root.visible).toBe(true);
  });
});
