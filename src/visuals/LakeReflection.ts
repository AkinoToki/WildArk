import * as THREE from 'three';
import type { WaterBounds } from './InteractiveWater';

const LAKE_LAYER = 3;
export function reflectInLake(root: THREE.Object3D): void {
  root.traverse(node => node.layers.enable(LAKE_LAYER));
}

/** GI+ only. Draw the skyline, bridge, shore and nearby structures once at
 * low resolution. Do not re-render the meadow, VFX, HUD, or shadow maps. */
export class LakeReflection {
  readonly uniforms = {
    uMirror: { value: null as THREE.Texture | null },
    uMirrorVP: { value: new THREE.Matrix4() },
    uMirrorWeight: { value: 0 },
  };
  private target?: THREE.WebGLRenderTarget;
  private readonly camera = new THREE.PerspectiveCamera();
  private readonly bounds: THREE.Box3;
  private readonly vp = new THREE.Matrix4();
  private readonly frustum = new THREE.Frustum();
  private readonly plane = new THREE.Plane();
  private readonly clipping = new THREE.Vector4();
  private readonly corner = new THREE.Vector4();
  private readonly look = new THREE.Vector3();

  constructor(private readonly lake: WaterBounds) {
    const { minX, maxX, minZ, maxZ, surfaceY } = lake;
    this.bounds = new THREE.Box3(new THREE.Vector3(minX, surfaceY - .06, minZ),
      new THREE.Vector3(maxX, surfaceY + .14, maxZ));
    this.camera.layers.set(LAKE_LAYER);
  }

  // Estimate projected area using the horizontal plane's foreshortening.
  // Completely skip the pass at grazing angles, far away or out of view.
  visibility(view: THREE.PerspectiveCamera): number {
    const h = view.position.y - this.lake.surfaceY;
    if (h < .035) return 0;
    view.updateMatrixWorld();
    this.vp.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse);
    if (!this.frustum.setFromProjectionMatrix(this.vp).intersectsBox(this.bounds)) return 0;
    const dist = Math.max(1, this.bounds.distanceToPoint(view.position));
    const area = (this.lake.maxX - this.lake.minX) * (this.lake.maxZ - this.lake.minZ);
    const p = view.projectionMatrix.elements;
    const coverage = .25 * p[0] * p[5] * area * h / (dist ** 3);
    return THREE.MathUtils.smoothstep(coverage, .012, .06);
  }

  capture(renderer: THREE.WebGLRenderer, scene: THREE.Scene, view: THREE.PerspectiveCamera): void {
    const weight = this.visibility(view);
    this.uniforms.uMirrorWeight.value = weight;
    if (!weight) return;
    const mirror = this.camera, y = this.lake.surfaceY;
    mirror.position.copy(view.position);
    mirror.position.y = 2 * y - mirror.position.y;
    mirror.up.set(0, 1, 0).applyQuaternion(view.quaternion);
    mirror.up.y *= -1;
    view.getWorldDirection(this.look);
    this.look.y *= -1;
    mirror.lookAt(this.look.add(mirror.position));
    mirror.updateMatrixWorld();
    mirror.projectionMatrix.copy(view.projectionMatrix);
    this.uniforms.uMirrorVP.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);

    // Make the lake plane the mirror's near plane (oblique frustum).
    // Below-water parts of the pier cannot occlude its reflection.
    this.plane.normal.set(0, 1, 0);
    this.plane.constant = -y;
    const { normal, constant } = this.plane.applyMatrix4(mirror.matrixWorldInverse);
    const clip = this.clipping.set(normal.x, normal.y, normal.z, constant);
    this.corner.set(Math.sign(clip.x), Math.sign(clip.y), 1, 1).applyMatrix4(view.projectionMatrixInverse);
    const span = clip.dot(this.corner);
    if (span < .0001) {
      this.uniforms.uMirrorWeight.value = 0;
      return;
    }
    clip.multiplyScalar(2 / span);
    const e = mirror.projectionMatrix.elements;
    e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();

    this.target ??= new THREE.WebGLRenderTarget(448, 256, { type: THREE.HalfFloatType });
    const prev = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate;
    try {
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(this.target);
      renderer.render(scene, mirror);
      this.uniforms.uMirror.value = this.target.texture;
    } finally {
      renderer.setRenderTarget(prev);
      renderer.shadowMap.autoUpdate = shadows;
    }
  }

  dispose(): void {
    this.target?.dispose();
    this.target = undefined;
    this.uniforms.uMirror.value = null;
    this.uniforms.uMirrorWeight.value = 0;
  }
}
