import * as THREE from 'three';
import type { InputSnapshot } from '../core/InputManager';
import type { PlayerController } from './PlayerController';
import type { Traversal } from './Traversal';

type CameraSubject = Pick<PlayerController,
  'yaw' | 'pitch' | 'position' | 'locomotion' | 'hp' | 'lockedTarget' | 'physics' | 'camera'>;

/** Read mouse motion before movement, then resolve the follow camera after casting. */
export class PlayerCamera {
  private cameraDrop = 0;
  private readonly sensitivity = .0024;

  constructor(private readonly player: CameraSubject, private readonly traversal: Pick<Traversal, 'constrainCamera'>) {}

  reset(): void {
    this.player.yaw = 0;
    this.player.pitch = .08;
    this.cameraDrop = 0;
  }

  look(input: Pick<InputSnapshot, 'mouseDX' | 'mouseDY'>): void {
    const player = this.player;
    player.yaw -= input.mouseDX * this.sensitivity;
    player.pitch = THREE.MathUtils.clamp(player.pitch + input.mouseDY * this.sensitivity, -.55, 1.05);
  }

  update(aiming: boolean, dt: number): void {
    const player = this.player;
    const low = player.locomotion === 'crouching' || player.locomotion === 'rolling';
    this.cameraDrop = THREE.MathUtils.damp(this.cameraDrop, low ? .56 : 0, 12, dt);
    const dist = aiming ? 4.4 : player.locomotion === 'riding' ? 9.5 : 7.8;
    const shoulderRight = aiming ? 1.15 : 0.35;
    const heightOffset = (aiming ? 2.15 : 2.55) - this.cameraDrop;

    const camOffset = new THREE.Vector3(
      Math.sin(player.yaw) * Math.cos(player.pitch) * dist + Math.cos(player.yaw) * shoulderRight,
      Math.sin(player.pitch) * dist + heightOffset,
      Math.cos(player.yaw) * Math.cos(player.pitch) * dist - Math.sin(player.yaw) * shoulderRight
    );

    const targetCamPos = player.position.clone().add(camOffset);
    targetCamPos.y = Math.max(0.8, targetCamPos.y);
    player.camera.position.lerp(targetCamPos, 1 - Math.exp(-17.25 * dt));
    this.traversal.constrainCamera(player.position, player.camera.position, low);

    // As the camera is pushed in, lower the framing to keep feet in view.
    const reach = player.camera.position.distanceTo(player.position);
    const close = aiming ? 0 : 1 - THREE.MathUtils.smoothstep(reach, 2.4, 5.8);
    const focusHeight = player.hp <= 0 ? 1.03 : 1.75 - this.cameraDrop - .52 * close;
    const lookAt = player.position.clone().add(new THREE.Vector3(0, focusHeight, 0));
    if (player.lockedTarget && !player.lockedTarget.state.destroyed && !aiming) {
      const tPos = player.physics.getBodyPos(player.lockedTarget);
      lookAt.lerp(tPos, 0.45 - .24 * close);
    } else if (aiming) {
      const forward = new THREE.Vector3(
        -Math.sin(player.yaw) * Math.cos(player.pitch),
        -Math.sin(player.pitch),
        -Math.cos(player.yaw) * Math.cos(player.pitch)
      );
      lookAt.addScaledVector(forward, 18);
    }
    player.camera.lookAt(lookAt);
  }
}
