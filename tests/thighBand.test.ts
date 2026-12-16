import * as THREE from 'three';
import { expect, it } from 'vitest';
import { loadRabbit } from './helpers/loadRabbit';

// Join duplicate positions at UV seams, then exclude surfaces that continue
// outside the band area (the leg itself and the surrounding clothes).
function isolatedBand(geometry: THREE.BufferGeometry, min: number[], max: number[]) {
  const bounds = new THREE.Box3(new THREE.Vector3().fromArray(min), new THREE.Vector3().fromArray(max));
  const { position } = geometry.attributes;
  const point = new THREE.Vector3();
  const positions = new Map<string, number>();
  const parent = [-1]; // vertex 0 represents everything outside the box
  const ids = Array.from({ length: position.count }, (_, i) => {
    point.fromBufferAttribute(position, i);
    if (!bounds.containsPoint(point)) return 0;
    const key = point.toArray().join(',');
    if (!positions.has(key)) positions.set(key, parent.push(-1) - 1);
    return positions.get(key)!;
  });
  function root(id: number): number {
    if (parent[id] < 0) return id;
    return parent[id] = root(parent[id]);
  }
  const indices = geometry.index!.array;
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = [0, 1, 2].map(offset => root(ids[indices[i + offset]]));
    const first = Math.min(...triangle);
    for (const id of triangle) if (id !== first) parent[id] = first;
  }
  const band = ids.flatMap((id, i) => root(id) ? [i] : []);
  expect(new Set(band.map(i => root(ids[i]))).size).toBe(1);
  return new Set(band);
}

it('keeps the diamond trim on the left thigh and the original ring on the right ankle', async () => {
  const { scene } = await loadRabbit();
  const skin = scene.getObjectByName('WA_Rabbit') as THREE.SkinnedMesh;
  const { skinWeight, skinIndex, uv } = skin.geometry.attributes;
  const thigh = isolatedBand(skin.geometry, [.004, .215, .003], [.115, .267, .12]);
  const ankle = isolatedBand(skin.geometry, [-.116, .065, -.003], [-.018, .09, .09]);
  expect(thigh.size).toBe(444);
  expect(ankle.size).toBe(78);

  // Both former skirt diamond strips are reserved for the left ring in UV0.
  const motif = Array.from({ length: uv.count }, (_, i) => i).filter(i => {
    const u = uv.getX(i), v = uv.getY(i);
    return (u > .979 && u < .9914 && v > .7874 && v < .998)
        || (u > .9852 && u < .9977 && v > .1849 && v < .3955);
  });
  expect(motif.length).toBeGreaterThan(0);
  expect(motif.every(i => thigh.has(i))).toBe(true);

  const bones = skin.skeleton.bones;
  const weight = (i: number, name: string) => {
    let sum = 0;
    for (let j = 0; j < 4; j++) {
      if (bones[skinIndex.getComponent(i, j)].name === name) sum += skinWeight.getComponent(i, j);
    }
    return sum;
  };
  for (const i of thigh) {
    const leg = weight(i, 'mixamorigLeftUpLeg');
    expect(leg).toBeGreaterThan(.7);
    expect(leg + weight(i, 'mixamorigHips') + weight(i, 'mixamorigLeftLeg')).toBeCloseTo(1, 5);
  }
  for (const i of ankle) expect(weight(i, 'mixamorigRightLeg')).toBeCloseTo(1, 5);

  // Move only the left thigh by 10 mm and evaluate the actual skin, including seams.
  scene.updateMatrixWorld(true);
  const sample = (i: number) => skin.getVertexPosition(i, new THREE.Vector3());
  const rest = new Map([...thigh, ...ankle].map(i => [i, sample(i)]));
  skin.skeleton.getBoneByName('mixamorigLeftUpLeg')!.position.x += .01;
  scene.updateMatrixWorld(true);
  const travel = (i: number) => sample(i).distanceTo(rest.get(i)!);
  expect(Math.min(...Array.from(thigh, travel))).toBeGreaterThan(.007);
  expect(Math.max(...Array.from(ankle, travel))).toBeLessThan(1e-6);
});
