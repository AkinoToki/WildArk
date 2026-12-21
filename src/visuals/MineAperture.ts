import { inDeepMine } from '../physics/MineVolume';
import { Box3, Frustum, Matrix4, Vector3, type Object3D, type PerspectiveCamera } from 'three';

// The only daylight opening in MineCave is the cut between the entrance
// rails. Expand it past both parapets to err on the side of drawing outside.
const opening = new Box3(new Vector3(49, -.12, -16.32), new Vector3(57, 1.03, -3.46));

/** Only hide static scenery when the eye is inside the gallery and the
 * entrance is outside the entire frustum. A carried object, a player-built
 * prop or an enemy can cross zones, so none of those are registered here. */
export class MineAperture {
  private readonly projection = new Matrix4();
  private readonly frustum = new Frustum();
  private readonly hidden: Object3D[] = [];
  private fixedSurface: Object3D[] = [];

  constructor(private readonly outside: Object3D[]) {}

  add(group: Object3D) { this.outside.push(group); }

  // Fixed actors are re-created on arena resets. Replace their references
  // together, never retain the previous world or touch simulation state.
  setFixedSurface(groups:Object3D[]) { this.fixedSurface=groups; }

  enclosed(view: PerspectiveCamera) {
    const { x, y, z } = view.position;
    if (x>64 && y< -2 && inDeepMine(view.position)) return true;
    if (y > -1.25 || y < -7.4 || z > -12 || z < -44) return false;
    if (Math.abs(x - 53) > (z < -26.55 ? 6.8 : 2.75)) return false;
    view.updateMatrixWorld();
    this.projection.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse);
    return !this.frustum.setFromProjectionMatrix(this.projection).intersectsBox(opening);
  }

  // Keep the existing state of groups already hidden by their own LOD.
  hide(deep=false) {
    this.hideGroups(this.outside);
    if(deep)this.hideGroups(this.fixedSurface);
  }

  private hideGroups(groups:Object3D[]) {
    for (const group of groups) {
      if (!group.visible) continue;
      group.visible = false;
      this.hidden.push(group);
    }
  }

  restore() {
    for (const group of this.hidden) group.visible = true;
    this.hidden.length = 0;
  }
}
