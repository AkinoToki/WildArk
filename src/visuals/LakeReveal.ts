import { MathUtils, PerspectiveCamera } from 'three';
import type { InputSnapshot } from '../core/InputManager';
import { LAKE } from '../sandbox/LakePlan';

/** A short cut to the opposite shore. Never move the controller's own camera
 * or consume an input. The same frame that cancels the shot still plays. */
export class LakeReveal {
  private readonly view = new PerspectiveCamera(53, 1, .1, 320);
  private time = -1;

  get active(){return this.time>=0;}
  start() { this.time = 0; }

  update(dt: number, input: InputSnapshot, motion: number, aspect: number) {
    if (this.time < 0) return;
    if (!motion || input.moveX || input.moveZ || input.mouseDX || input.mouseDY ||
        input.jumpPressed || input.aimHeld || input.lmbHeld || input.lmbReleased ||
        input.tabHeld || input.lockOnPressed || input.ridePressed || input.rollPressed ||
        input.letGoPressed || input.resetPressed || input.toggleHintsPressed ||
        input.previewDefeatPressed || (this.time > 0 && input.interactPressed)) {
      this.time = -1;
      return;
    }
    this.time += dt;
    if (this.time > 3.8) {
      this.time = -1;
      return;
    }
    // Let the lens flare play in the player's view before pulling back.
    if (this.time < .38) return;
    const t = 1 - (1 - MathUtils.smoothstep(this.time,.38,3.48)) * motion;
    const cam = this.view, { x, z } = LAKE.hub;
    const fov = aspect < 1.1 ? 70 : 53;
    if (cam.aspect !== aspect || cam.fov !== fov) {
      cam.aspect = aspect;
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    cam.position.set(x - t*3.7, 6 + 1.65*t, z + 17 + t*6.9);
    cam.lookAt(x - .7*t, 2 + .2*t, z + 4.6 + t*1.7);
    cam.updateMatrixWorld();
    return cam;
  }
}
