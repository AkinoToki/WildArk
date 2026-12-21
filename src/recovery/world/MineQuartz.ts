import * as THREE from 'three';
import { WORLD_CONFIG } from '../sim/types';
import { quartzMaterial } from './MineMaterials';

const ivory = 0xfff3dc, ice = 0xe1f1ed, honey = 0xffe4be;
const up = new THREE.Vector3(0, 1, 0);

function spire(x: number, y: number, z: number, radius: number, length: number,
               leanX: number, leanZ: number, pigment: number) {
  return {
    origin: new THREE.Vector3(x, y, z),
    axis: new THREE.Vector3(leanX, 1, leanZ).normalize(),
    radius, length, pigment,
  };
}

// Keep the authored layout and facet variation repeatable across arena resets.
// These decoration streams never consume the simulation's ore seed.
function sequence(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function crystalLayout() {
  const pillars = [
    // West wall
    spire(46.32, -7.32, -28.72, 0.88, 6.16, 0.49, 0.23, ivory),
    spire(46.81, -7.3, -30.79, 0.58, 4.17, 0.61, -0.34, ice),
    spire(46.05, -7.32, -34.21, 0.95, 6.57, 0.58, 0.31, honey),
    spire(46.66, -7.29, -35.43, 0.62, 4.92, 0.37, -0.42, ivory),
    spire(45.97, -7.31, -39.38, 0.88, 6.43, 0.53, 0.32, ice),
    spire(47.01, -7.3, -42.72, 0.65, 4.93, 0.31, 0.41, ivory),
    // East wall
    spire(59.65, -7.3, -28.15, 0.86, 5.85, -0.52, 0.15, honey),
    spire(59.28, -7.29, -31.05, 0.55, 4.48, -0.45, -0.3, ivory),
    spire(60.05, -7.3, -34.45, 0.98, 6.73, -0.56, 0.28, ice),
    spire(59.48, -7.29, -36.34, 0.7, 4.82, -0.5, -0.38, honey),
    spire(59.94, -7.29, -39.54, 0.8, 6.41, -0.45, 0.43, ivory),
    spire(58.87, -7.29, -42.88, 0.69, 5.2, -0.32, -0.35, ice),
    // Northern pool
    spire(49.11, -7.3, -44.7, 0.73, 5.61, 0.53, 0.38, ice),
    spire(51.54, -7.3, -44.94, 0.82, 6.33, -0.41, 0.45, ivory),
    spire(53.44, -7.3, -44.77, 0.68, 5.21, 0.23, 0.52, honey),
    spire(55.63, -7.3, -44.91, 0.84, 6.46, -0.31, 0.43, ivory),
    spire(57.64, -7.3, -44.54, 0.73, 5.44, -0.45, 0.43, ice),
    // Oblique beams above the ore anchors
    spire(45.59, -3.45, -32.28, 0.65, 5.57, 2.55, 0.47, ivory),
    spire(60.41, -3.72, -37.52, 0.71, 6.24, -2.72, -0.48, ivory),
    spire(45.75, -3.38, -41.13, 0.54, 4.83, 2.5, 0.52, ice),
  ];

  const random = sequence(849129);
  const crystals = [...pillars];
  for (const { origin: { x, y, z } } of pillars) {
    if (y > WORLD_CONFIG.yard.caveExit.y) continue;
    for (let i = 0; i < 7; i++) {
      const px = x + (random() - .5) * 1.28, pz = z + (random() - .5) * 1.95;
      // Fan taller needles out of the shoulders and narrow flakes out of
      // the toe. Leave a clear aisle beside all six pickable ore anchors.
      const radius = .12 + random() ** 1.34 * .37;
      const height = i < 3 ? 2.59 + random() * 2.39 : .61 + random() ** 1.4 * 2.1;
      const lean = Math.sign(53 - x) * (.05 + random() * (i === 1 ? .24 : .98));
      crystals.push(spire(px + lean * .56, y + .035, pz, radius, height, lean,
        z < -44 ? .08 + random() * .64 : .91 * (random() - .48), [ivory, ice, honey][i % 3]));
    }
  }
  // Stop the last band of small shards short of the walking aisle.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 24; i++) {
      const z = -27.3 - 16.8 * random(), radius = .049 + random() * .22;
      const x = 53 + side * (4.97 + random() * 1.66);
      crystals.push(spire(x, WORLD_CONFIG.yard.caveExit.y - .025, z, radius,
        radius * (1.8 + random() * 3.4), -side * (random() + .07), random() - .5, ice));
    }
  }
  // Fold the eastern seam around the lintel without resampling the forest.
  for (const {origin} of crystals) {
    if(origin.x>57 && Math.abs(origin.z+35)<2.48) origin.z=origin.z<-35 ? -38.62 : -31.08;
  }
  return crystals;
}

/** One opaque draw for the entire quartz forest. Duplicate each facet's
 * corners to keep both the normals and refraction coordinates discontinuous. */
export function buildQuartz() {
  const indices: number[] = [], vertices: number[] = [], uv: number[] = [], colors: number[] = [];
  const stems: number[] = [], axes: number[] = [];
  const random = sequence(2086);
  const point = new THREE.Vector3();
  for (const { origin, axis, radius, length, pigment } of crystalLayout()) {
    const rotation = new THREE.Quaternion().setFromUnitVectors(up, axis);
    const base: THREE.Vector3[] = [], shoulders: THREE.Vector3[] = [];
    const yaw = random() * Math.PI * 2;
    const neck = length - Math.min(radius * (1.08 + random() * .85), length * .36);
    const color = new THREE.Color(pigment).multiplyScalar(.78 + random() * .22);
    const tip = new THREE.Vector3((random() - .5) * radius * .64, length, (random() - .5) * radius * .64);
    for (let i = 0; i < 6; i++) {
      const angle = yaw + i * Math.PI / 3, r = radius * (.88 + random() * .18);
      const x = Math.cos(angle) * r, z = Math.sin(angle) * r;
      base.push(new THREE.Vector3(x, 0, z));
      shoulders.push(new THREE.Vector3(x * .88, neck + (random() - .5) * radius * .3, z * .88));
    }

    const vertex = (v: THREE.Vector3, u: number) => {
      point.copy(v).applyQuaternion(rotation).add(origin);
      vertices.push(point.x, point.y, point.z);
      uv.push(u, v.y / length);
      colors.push(color.r, color.g, color.b);
      stems.push(origin.x + axis.x * v.y, origin.y + axis.y * v.y, origin.z + axis.z * v.y, radius);
      axes.push(axis.x, axis.y, axis.z);
    };
    for (let i = 0; i < 6; i++) {
      const next = (i + 1) % 6, start = vertices.length / 3;
      vertex(base[i], 0);
      vertex(shoulders[i], 0);
      vertex(base[next], 1);
      vertex(shoulders[next], 1);
      vertex(shoulders[i], 0);
      vertex(tip, .5);
      vertex(shoulders[next], 1);
      indices.push(start, start + 1, start + 2, start + 2, start + 1, start + 3,
        start + 4, start + 5, start + 6);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('spine', new THREE.Float32BufferAttribute(stems, 4));
  geometry.setAttribute('growth', new THREE.Float32BufferAttribute(axes, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const quartz = new THREE.Mesh(geometry, quartzMaterial());
  quartz.name = '乳石英晶簇';
  return quartz;
}
