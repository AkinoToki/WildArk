import * as THREE from 'three';

const SECTORS = 48;
export const LANDSCAPE_DETAIL_SIZE = .12; // metres across the small facets of a cable or leaf

interface Sector {
  bounds: THREE.Box3;
  start: number;
  end: number;
}

// A doubled ring lets even views across the ±π seam use one indexed draw.
// Only the draw range changes. The index and vertex buffers stay on the GPU.
function buildRing(geometry: THREE.BufferGeometry, indices: number[], skip?: ReadonlySet<number>) {
  const points = geometry.getAttribute('position');
  const source = geometry.index;
  const count = source ? source.count : points.count;
  const bins = Array.from({ length: SECTORS }, () => ({ bounds: new THREE.Box3(), faces: [] as number[] }));
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < count; i += 3) {
    if (skip?.has(i / 3)) continue;
    const ia = source ? source.getX(i) : i;
    const ib = source ? source.getX(i + 1) : i + 1;
    const ic = source ? source.getX(i + 2) : i + 2;
    a.fromBufferAttribute(points, ia);
    b.fromBufferAttribute(points, ib);
    c.fromBufferAttribute(points, ic);
    const bearing = Math.atan2(a.x + b.x + c.x, -a.z - b.z - c.z);
    const sector = bins[(Math.floor(bearing * SECTORS / (2 * Math.PI)) + SECTORS) % SECTORS];
    sector.faces.push(ia, ib, ic);
    // A triangle straddling multiple sectors still contributes its full bounds.
    sector.bounds.expandByPoint(a).expandByPoint(b).expandByPoint(c);
  }

  const sectors: Sector[] = [];
  const base = indices.length;
  for (const { bounds, faces } of bins) {
    if (!faces.length) continue;
    const start = indices.length;
    for (const index of faces) indices.push(index);
    sectors.push({ bounds, start, end: indices.length });
  }
  const length = indices.length - base;
  for (let i = 0; i < length; i++) indices.push(indices[base + i]);
  return { sectors, length };
}

/**
 * For static, opaque landscape meshes with their own geometry. Select a range
 * independently in the main, mirrored and shadow cameras. No scene traversal,
 * extra objects, material variants or per-frame buffer uploads are required.
 */
export function landscapeLod(mesh: THREE.Mesh, nearOnly?: ReadonlySet<number>): void {
  const geo = mesh.geometry;
  const indices: number[] = [];
  const full = buildRing(geo, indices);
  const far = nearOnly?.size ? buildRing(geo, indices, nearOnly) : undefined;
  geo.setIndex(indices);
  geo.setDrawRange(0, full.length);
  if (far) geo.computeBoundingBox();

  const coarse = new WeakSet<THREE.Camera>();
  const frustum = new THREE.Frustum();
  const matrix = new THREE.Matrix4();
  const eye = new THREE.Vector3();
  const viewport = new THREE.Vector4();

  function select(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    frustum.setFromProjectionMatrix(matrix);
    let ring = full;
    if (far && (camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
      // Estimate detail size in the current target's pixels. Zooming in restores
      // detail. Use the whole side's bounds so panning cannot toggle the LOD.
      matrix.copy(mesh.matrixWorld).invert();
      eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(matrix);
      const distance = geo.boundingBox!.distanceToPoint(eye);
      const focal = renderer.getCurrentViewport(viewport).w * camera.projectionMatrix.elements[5] / 2;
      if (LANDSCAPE_DETAIL_SIZE * focal < distance * (coarse.has(camera) ? 2.2 : 1.7)) {
        coarse.add(camera);
        ring = far;
      } else coarse.delete(camera);
    }

    // Omit the largest consecutive run of off-screen triangles. Leaving smaller
    // gaps in the range avoids splitting a material into multiple draw calls.
    let first = -1, previousEnd = -1, start = 0, gap = 0;
    for (const sector of ring.sectors) {
      if (!frustum.intersectsBox(sector.bounds)) continue;
      if (first < 0) first = sector.start;
      else if (sector.start - previousEnd > gap) {
        gap = sector.start - previousEnd;
        start = sector.start;
      }
      previousEnd = sector.end;
    }
    if (first < 0) geo.setDrawRange(0, 0);
    else if (first + ring.length - previousEnd >= gap) geo.setDrawRange(first, previousEnd - first);
    else geo.setDrawRange(start, ring.length - gap);
  }

  mesh.onBeforeRender = (renderer, _scene, camera) => select(renderer, camera);
  mesh.onBeforeShadow = (renderer, _scene, _camera, shadow) => select(renderer, shadow);
}
