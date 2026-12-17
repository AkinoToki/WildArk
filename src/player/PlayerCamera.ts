import * as THREE from 'three';
import type { InputSnapshot } from '../core/InputManager';
import type { PlayerController } from './PlayerController';
import type { Traversal } from './Traversal';

type CameraSubject = Pick<PlayerController,
  'yaw' | 'pitch' | 'position' | 'locomotion' | 'hp' | 'lockedTarget' | 'physics' | 'camera' | 'steadyCam'>;

/** Read mouse motion before movement, then resolve the follow camera after casting. */
export class PlayerCamera {
  private cameraDrop = 0;
  private readonly anchor = new THREE.Vector3();
  private tracking = false;
  private readonly sensitivity = .0024;

  constructor(private readonly player: CameraSubject, private readonly traversal: Pick<Traversal, 'constrainCamera'>) {}

  reset(): void {
    this.player.yaw = 0;
    this.player.pitch = .08;
    this.cameraDrop = 0;
    this.tracking = false;
  }

  look(input: Pick<InputSnapshot, 'mouseDX' | 'mouseDY'>): void {
    const player = this.player;
    player.yaw -= input.mouseDX * this.sensitivity;
    player.pitch = THREE.MathUtils.clamp(player.pitch + input.mouseDY * this.sensitivity, -.55, 1.05);
  }

  // Damp the shared framing origin, not the aim angles or the final camera.
  // A tight lag limit lets a fast mantle catch up without a long settling tail.
  private follow(aiming: boolean, dt: number): THREE.Vector3 {
    const { position, locomotion, steadyCam } = this.player;
    const climb = locomotion === 'climbing';
    const on = steadyCam && !aiming && (climb || locomotion === 'grounded' || locomotion === 'crouching');
    const p = this.anchor;
    if (!on || !this.tracking || p.distanceToSquared(position) > 2.25) {
      p.copy(position);
    } else {
      p.lerp(position, 1 - Math.exp(-12 * dt));
      p.y = THREE.MathUtils.clamp(p.y,position.y-.22,position.y+.22);
      // Suppress grip corrections on a wall, keep horizontal inputs direct elsewhere.
      if (!climb) { p.x = position.x; p.z = position.z; }
    }
    this.tracking = on;
    return p;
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

    const anchor = this.follow(aiming, dt);
    const targetCamPos = anchor.clone().add(camOffset);
    targetCamPos.y = Math.max(0.8, targetCamPos.y);
    player.camera.position.lerp(targetCamPos, 1 - Math.exp(-17.25 * dt));
    this.traversal.constrainCamera(player.position, player.camera.position, low);

    // As the camera is pushed in, lower the framing to keep feet in view.
    const reach = player.camera.position.distanceTo(player.position);
    const close = aiming ? 0 : 1 - THREE.MathUtils.smoothstep(reach, 2.4, 5.8);
    const focusHeight = player.hp <= 0 ? 1.03 : 1.75 - this.cameraDrop - .52 * close;
    const lookAt = anchor.clone();
    lookAt.y += focusHeight;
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
