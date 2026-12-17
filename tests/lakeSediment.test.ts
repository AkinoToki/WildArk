import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DRY } from '../src/core/Weather';
import { InteractiveWater } from '../src/visuals/InteractiveWater';

const bounds = {minX:-40,maxX:-12,minZ:-18,maxZ:14,surfaceY:.15};
function makeLake() {
  const water = new InteractiveWater(bounds);
  const bed = water.group.children.find(obj => obj instanceof THREE.Mesh
    && obj.geometry instanceof THREE.PlaneGeometry
    && obj.material instanceof THREE.MeshStandardMaterial) as THREE.Mesh<THREE.PlaneGeometry>;
  const surface = water.group.children.find(obj => obj instanceof THREE.Mesh
    && obj.geometry.getAttribute('aShore')) as THREE.Mesh<THREE.PlaneGeometry>;
  const edge = surface.geometry.getAttribute('aShore');
  return {water, bed, edge, color:surface.geometry.getAttribute('aBed')};
}

describe('Frost Lake gravel shelf', () => {
  it('keeps sand and jade bars between the flooded peat lip and deep blue channel', () => {
    const {color,edge} = makeLake();
    let warm = 0, cool = 0, blue = 0, mud = 0;
    expect(color.count).toBe(edge.count);
    for (let i=0; i<color.count; i++) {
      const d = edge.getX(i);
      const r = color.getX(i), g = color.getY(i), b = color.getZ(i);
      if (d <= .1) mud = Math.max(mud,r,g,b);
      if (d > 3.4 && b > g && g > r) blue++;
      if (d > .8 && d < 1.4) {
        if (r > g) warm++;
        if (g > 2*r) cool++;
      }
    }
    expect(mud).toBeGreaterThan(0);
    expect(mud).toBeLessThan(.08);
    expect(blue).toBeGreaterThan(color.count*.45);
    expect(warm).toBeGreaterThan(25);
    expect(cool).toBeGreaterThan(25);
  });

  it('keeps the sediment flat and fixed through wave, rain and reset', () => {
    const {water,bed,color} = makeLake();
    const before = color.array.slice();
    const p = bed.geometry.getAttribute('position');
    expect(p.count).toBe(4);
    expect(color.array).toBeInstanceOf(Uint8Array);
    expect(color.normalized).toBe(true);
    bed.updateMatrixWorld();
    const box = new THREE.Box3().setFromObject(bed);
    expect(box.max.y).toBeCloseTo(.008);
    expect(box.min.y).toBeCloseTo(.008);
    water.setWeather({...DRY,wind:1,rain:1});
    water.addRipple(-38,0,1.6);
    const light = new THREE.Color();
    water.update(.2,light,light,light,new THREE.Vector3(0,1,0));
    water.reset();
    expect(color.array).toEqual(before);
    expect(water.reflection.uniforms.uMirror.value).toBeNull();
  });
});
