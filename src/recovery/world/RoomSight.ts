import * as T from 'three';

// Cast from the player towards the lens. Orthographic preview rays are
// parallel, even at the far edge of a terrace. Skip the ground and roof:
// those batches are controlled by the existing storey cutaway.
export class RoomSight {
  private readonly ray = new T.Raycaster();
  private readonly hits: T.Intersection[] = [];
  private readonly faded = new Map<T.Material, Pick<T.Material, 'opacity' | 'transparent' | 'depthWrite'>>();
  private readonly direction = new T.Vector3();

  restore() {
    if(!this.faded.size)return;
    for (const [m, original] of this.faded) {
      const changed = m.transparent !== original.transparent;
      Object.assign(m, original);
      if (changed) m.needsUpdate = true;
    }
    this.faded.clear();
  }

  reveal(camera: T.Camera, feet: T.Vector3, roots: (T.Object3D | undefined)[], seated = false) {
    const ray = this.ray;
    ray.near = 0.07;
    const ortho = camera instanceof T.OrthographicCamera;
    if (ortho) camera.getWorldDirection(this.direction).negate();
    for (const height of seated ? [0.54, 0.94] : [0.92, 1.43]) {
      ray.ray.origin.copy(feet);
      ray.ray.origin.y += height;
      if (!ortho) this.direction.subVectors(camera.position, ray.ray.origin);
      ray.far = ortho ? camera.far : this.direction.length();
      ray.ray.direction.copy(this.direction).normalize();
      for (const root of roots) {
        if (!root?.visible) continue;
        root.traverseVisible((obj) => {
          if (!(obj instanceof T.Mesh) || obj.name === 'floor' || obj.name === 'gallery glass') return;
          this.hits.length = 0;
          obj.raycast(ray, this.hits);
          if (!this.hits.length) return;
          for (const m of [obj.material].flat() as T.Material[]) {
            if (this.faded.has(m) || m.opacity <= 0.18) continue;
            this.faded.set(m, { opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite });
            if (!m.transparent) m.needsUpdate = true;
            m.transparent = true;
            m.depthWrite = false;
            m.opacity = 0.16;
          }
        });
      }
    }
    this.hits.length = 0;
  }
}
