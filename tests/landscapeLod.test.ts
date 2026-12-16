import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { landscapeLod } from '../src/visuals/LandscapeLod';

const scene = new THREE.Scene();
const group = new THREE.Group();
const renderer = {
  getCurrentViewport: (v: THREE.Vector4) => v.set(0, 0, 1600, 1000),
} as THREE.WebGLRenderer;

function batch(vertices: number[], nearOnly?: Set<number>) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
  landscapeLod(mesh, nearOnly);
  function draw(camera: THREE.Camera, shadow?: THREE.Camera) {
    camera.updateMatrixWorld();
    if (shadow) {
      shadow.updateMatrixWorld();
      mesh.onBeforeShadow(renderer, scene, camera, shadow, geo, mesh.material, group);
    } else mesh.onBeforeRender(renderer, scene, camera, geo, mesh.material, group);
    const { start, count } = geo.drawRange;
    return [...geo.index!.array.slice(start, start + count)];
  }
  return { mesh, geo, draw };
}

describe('landscape LOD', () => {
  it('keeps visible triangles across sector seams and rotated batches in one contiguous range', () => {
    const vertices: number[] = [];
    for (let i = 0; i < 96; i++) {
      const a = i * Math.PI / 48;
      const x = Math.sin(a) * 40, z = -Math.cos(a) * 40;
      vertices.push(x - .2, 0, z, x, 1, z, x + .2, 0, z);
    }
    // A long viaduct crosses the visible arc although its centre is outside it.
    vertices.push(-2, 0, -20, 70, 1, -20, 70, 0, -20);
    const { mesh, geo, draw } = batch(vertices);
    const camera = new THREE.PerspectiveCamera(45, 1, .1, 200);
    const north = draw(camera);
    expect(north.length).toBeLessThan(vertices.length / 6);
    expect(north).toContain(288);
    expect(geo.drawRange.start + geo.drawRange.count).toBeGreaterThan(vertices.length / 3);

    mesh.rotation.y = 1.15;
    mesh.updateMatrixWorld();
    const frustum = new THREE.Frustum();
    const point = new THREE.Vector3();
    for (let i = 0; i < 24; i++) {
      camera.rotation.y = i * Math.PI / 12;
      const indices = draw(camera);
      expect(new Set(indices).size).toBe(indices.length);
      frustum.setFromProjectionMatrix(camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).multiply(mesh.matrixWorld));
      for (let j = 0; j < vertices.length; j += 3) {
        if (frustum.containsPoint(point.fromArray(vertices, j))) expect(indices).toContain(j / 3);
      }
    }
    expect(geo.index!.version).toBe(0);
    expect(geo.groups).toHaveLength(0);
  });

  it('selects the shadow and mirror frusta independently from the main camera', () => {
    const { draw } = batch([-1, 0, -30, 0, 1, -30, 1, 0, -30, -1, 0, 30, 0, 1, 30, 1, 0, 30]);
    const view = new THREE.PerspectiveCamera(60, 1, .1, 100);
    const mirror = view.clone();
    const shadow = new THREE.OrthographicCamera(-5, 5, 5, -5, .1, 100);
    mirror.rotation.y = shadow.rotation.y = Math.PI;
    expect(draw(view)).toEqual([0, 1, 2]);
    expect(draw(view, shadow)).toEqual([3, 4, 5]);
    expect(draw(mirror)).toEqual([3, 4, 5]);
    expect(draw(view)).toEqual([0, 1, 2]);
    view.rotation.y = Math.PI / 2;
    expect(draw(view)).toEqual([]);
  });

  it('drops only marked detail at distance and restores it on approach or zoom, with hysteresis', () => {
    const { draw } = batch([-1, 0, 0, 0, 1, 0, 1, 0, 0, -.04, 0, 0, 0, .04, 0, .04, 0, 0], new Set([1]));
    const view = new THREE.PerspectiveCamera(60, 1, .1, 200);
    view.position.z = 55;
    expect(draw(view)).toHaveLength(6);
    view.position.z = 70;
    expect(draw(view)).toEqual([0, 1, 2]);
    view.position.z = 55;
    expect(draw(view)).toHaveLength(3);
    expect(draw(view.clone())).toHaveLength(6);
    view.position.z = 40;
    expect(draw(view)).toHaveLength(6);
    view.position.z = 70;
    expect(draw(view)).toHaveLength(3);
    view.zoom = 2;
    view.updateProjectionMatrix();
    expect(draw(view)).toHaveLength(6);
  });
});
