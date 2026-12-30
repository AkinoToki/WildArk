import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Landmarks } from '../src/world/Landmarks';
import { REGIONS, offsetOf } from '../src/world/WorldRegistry';
import { sampleWorldHeight } from '../src/world/WorldTerrain';

function setup() {
  const scene = new THREE.Scene();
  const skyline = new Landmarks(scene);
  const get = (name: string) => scene.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  return { scene, skyline, get };
}

describe('world landmark batches', () => {
  it('fits the cold lake piers and station to the sloping bank without tilting the deck', () => {
    const { skyline, get } = setup();
    const lake = get('landmark-frostlake');
    const p = lake.geometry.attributes.position;
    const ground = (x: number, z: number) =>
      sampleWorldHeight(lake.position.x + x, lake.position.z + z);
    const check = (x: number, z: number, w: number, d: number, top: number) => {
      const ys = [];
      for (let i = 0; i < p.count; i++) {
        if (Math.abs(p.getX(i) - x) === w/2 && Math.abs(p.getZ(i) - z) === d/2)
          ys.push(lake.position.y + p.getY(i));
      }
      expect(ys).toHaveLength(24);
      const bed = Math.min(ground(x,z), ground(x-w/2,z-d/2), ground(x-w/2,z+d/2),
        ground(x+w/2,z-d/2), ground(x+w/2,z+d/2));
      expect(Math.min(...ys)).toBeCloseTo(bed - .1, 5);
      expect(Math.max(...ys)).toBeCloseTo(top, 5);
    };
    expect(ground(-24,0)).toBeGreaterThan(ground(24,0));
    for (const x of [-24,-12,12,24]) check(x,0,2,4,2);
    expect(ground(-29,-6)).toBeGreaterThan(0);
    check(-29,-6,13,9,ground(-29,-6) + 7);
    skyline.dispose();
  });

  it('seats the station tower while keeping the airborne SKY+ silhouette clear of the ridge', () => {
    const { skyline, get } = setup();
    const tower = get('landmark-outpost07');
    const p = tower.geometry.attributes.position;
    const base = [];
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getX(i)) === 19 && Math.abs(p.getZ(i)) === 19) base.push(p.getY(i));
    }
    expect(Math.min(...base)).toBeCloseTo(-.1);
    expect(Math.max(...base)).toBeCloseTo(5);
    const sky = get('landmark-highlands');
    skyline.update({ x: sky.position.x + 700, z: sky.position.z }, offsetOf('highlands'));
    const { index, attributes, drawRange } = sky.geometry;
    let underside = Infinity;
    for (let i = 0; i < drawRange.count; i++) {
      underside = Math.min(underside, attributes.position.getY(index!.getX(i)));
    }
    expect(underside + sky.position.y).toBeCloseTo(49);
    skyline.dispose();
  });

  it('replays full-detail geometry without touching a distant field mesh or its buffers', () => {
    const { skyline, get } = setup();
    for (const { id, anchor:[x,,z] } of REGIONS) {
      skyline.update({x:x+700,z}, offsetOf('whitecove'));
      const mesh=get('landmark-'+id);
      const range=mesh.geometry.drawRange.count;
      const disposed=vi.fn();
      mesh.geometry.addEventListener('dispose',disposed);
      const copy=skyline.shotGeometry(id);
      expect(copy.drawRange.count).toBeGreaterThan(range);
      expect(copy.drawRange.count).toBe(mesh.geometry.index!.count);
      expect(copy.attributes.position.array).not.toBe(mesh.geometry.attributes.position.array);
      copy.dispose();
      expect(disposed).not.toHaveBeenCalled();
      expect(mesh.geometry.drawRange.count).toBe(range);
      expect(mesh.visible).toBe(true);
    }
    skyline.dispose();
  });

  it('keeps every landmark on its global anchor across all seven origin changes', () => {
    const { skyline, get } = setup();
    for (const { id } of REGIONS) {
      const origin = offsetOf(id);
      skyline.update({ x: 0, z: 0 }, origin);
      for (const region of REGIONS) {
        const local = get('landmark-' + region.id).getWorldPosition(new THREE.Vector3());
        expect([local.x + origin.x, local.y, local.z + origin.z]).toEqual(region.anchor);
      }
    }
    skyline.dispose();
  });

  it('hands off to close-up districts and submits only silhouette indices from 650 m', () => {
    const { skyline, get } = setup();
    for (const { id, anchor: [x,,z] } of REGIONS) {
      const mesh = get('landmark-' + id);
      const geometry = mesh.geometry;
      const move = (d: number) => skyline.update({ x, z: z + d }, offsetOf(id));
      move(140);
      expect(mesh.visible).toBe(false);
      move(158);
      expect(mesh.visible).toBe(true);
      expect(mesh.material.uniforms.fade.value).toBeGreaterThan(0);
      expect(mesh.material.uniforms.fade.value).toBeLessThan(1);
      move(649);
      expect(mesh.material.uniforms.fade.value).toBe(1);
      expect(geometry.drawRange.count).toBe(geometry.index!.count);
      move(650);
      expect(mesh.visible).toBe(true);
      expect(geometry.drawRange.count).toBeGreaterThan(0);
      expect(geometry.drawRange.count).toBeLessThan(geometry.index!.count);
      move(0);
      expect(mesh.visible).toBe(false);
      expect(mesh.geometry).toBe(geometry);
    }
    skyline.dispose();
  });

  it('bounds draw calls and keeps both mountain layers beyond the playable rectangle', () => {
    const { scene, skyline, get } = setup();
    let calls = 0, triangles = 0;
    scene.traverse(obj => {
      if (!(obj instanceof THREE.Mesh)) return;
      expect(Array.isArray(obj.material)).toBe(false);
      expect(obj.castShadow).toBe(false);
      expect(obj.geometry.groups).toHaveLength(0);
      obj.geometry.computeBoundingSphere();
      expect(Number.isFinite(obj.geometry.boundingSphere.radius)).toBe(true);
      triangles += obj.geometry.index.count / 3;
      calls++;
    });
    expect(calls).toBe(REGIONS.length + 1);
    expect(calls).toBeLessThan(12);
    expect(triangles).toBeLessThan(15000);
    const { position } = get('world-ridges').geometry.attributes;
    let inner = Infinity;
    for (let i = 0; i < position.count; i++) inner = Math.min(inner, Math.hypot(position.getX(i), position.getZ(i)));
    expect(inner).toBeGreaterThan(Math.hypot(700, 600));
    skyline.dispose();
  });

  it('tracks ambient fog and releases owned resources exactly once', () => {
    const { scene, skyline, get } = setup();
    const other = new THREE.Group();
    scene.add(other);
    scene.fog = new THREE.FogExp2(0x244263, .011);
    skyline.update({ x: 1, z: 2 }, { x: 0, z: 0 });
    const release = vi.fn();
    for (const name of ['world-ridges', ...REGIONS.map(region => 'landmark-' + region.id)]) {
      const mesh = get(name);
      expect(mesh.material.uniforms.haze.value.equals(scene.fog.color)).toBe(true);
      mesh.geometry.addEventListener('dispose', release);
      mesh.material.addEventListener('dispose', release);
    }
    skyline.dispose();
    skyline.dispose();
    expect(release).toHaveBeenCalledTimes((REGIONS.length + 1) * 2);
    expect(scene.children).toEqual([other]);
  });
});
