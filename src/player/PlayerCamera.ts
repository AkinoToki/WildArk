import * as THREE from 'three';
import { clearMineBridge } from './MineCamera';
import { houseFraming } from '../east/HouseFraming';
import type { InputSnapshot } from '../core/InputManager';
import type { PlayerController } from './PlayerController';
import type { Traversal } from './Traversal';

type CameraSubject = Pick<PlayerController,
  'yaw' | 'pitch' | 'position' | 'locomotion' | 'hp' | 'lockedTarget' | 'physics' | 'camera' | 'steadyCam'> & { pixelOrbit?: boolean };

/** Read mouse motion before movement, then resolve the follow camera after casting. */
export class PlayerCamera {
  private cameraDrop = 0;
  private readonly anchor = new THREE.Vector3();
  private tracking = false;
  private room = 0;
  private readonly goal = new THREE.Vector3();
  private readonly focus = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly sensitivity = .0024;

  constructor(private readonly player: CameraSubject, private readonly traversal: Pick<Traversal, 'constrainCamera'>) {}

  reset(): void {
    this.player.yaw = 0;
    this.player.pitch = .08;
    this.cameraDrop = 0;
    this.tracking = false;
    this.room = 0;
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
    // Contract before a turn, then let the outdoor orbit unfold gently.
    // The ordinary collision sweep still has final say over the position.
    // Ease into a shorter orbit before reaching the mine's overhead bridge.
    const underground = THREE.MathUtils.smoothstep(-player.position.y, .22, 2.8);
    // The observation deck has nine metres of headroom above its rear
    // rail. Ease out of the close tunnel framing while facing the wheel.
    const { x, y, z } = player.position;
    const frame = !aiming && y < -8 && y > -13 && z < -9 && z > -16
      ? THREE.MathUtils.smoothstep(x,84,92) * THREE.MathUtils.smoothstep(-Math.sin(player.yaw),.5,.97)
        * THREE.MathUtils.smoothstep(z,-16,-14.9) * THREE.MathUtils.smoothstep(-z,9,10)
      : 0;
    const indoor = Math.max(houseFraming(player.position, player.pitch), underground * .88 * (1-frame));
    if (this.room || indoor) {
      this.room = THREE.MathUtils.damp(this.room, indoor, indoor > this.room ? 13 : 4, dt);
      if (this.room < .001) this.room = 0;
    }
    const openReach = player.locomotion === 'riding' ? 9.5 : 7.8;
    const dist = aiming ? 4.4 : THREE.MathUtils.lerp(openReach, 3.15, this.room);
    const shoulderRight = aiming ? 1.15 : .35 - 1.45*frame;
    const heightOffset = (aiming ? 2.15 : 2.55 - .45 * this.room) - this.cameraDrop;

    const tilt = !aiming && player.pixelOrbit && !player.lockedTarget
      ? .54*(1-this.room)*(1-underground) : 0;
    const orbit = Math.min(1.12, player.pitch+tilt);
    const camOffset = this.goal.set(
      Math.sin(player.yaw) * Math.cos(orbit) * dist + Math.cos(player.yaw) * shoulderRight,
      Math.sin(orbit) * dist + heightOffset,
      Math.cos(player.yaw) * Math.cos(orbit) * dist - Math.sin(player.yaw) * shoulderRight
    );

    const anchor = this.follow(aiming, dt);
    const targetCamPos = camOffset.add(anchor);
    const minCamY = anchor.y < -0.15 ? anchor.y + 0.55 : 0.8;
    targetCamPos.y = Math.max(minCamY, targetCamPos.y);
    player.camera.position.lerp(targetCamPos, 1 - Math.exp(-17.25 * dt));
    const gallery = clearMineBridge(player.position, player.camera.position) ?? 0;
    this.traversal.constrainCamera(player.position, player.camera.position, low);

    // As the camera is pushed in, lower the framing to keep feet in view.
    const reach = player.camera.position.distanceTo(player.position);
    const close = aiming ? 0 : 1 - THREE.MathUtils.smoothstep(reach, 2.4, 5.8);
    const focusHeight = player.hp <= 0 ? 1.03 : 1.75 - this.cameraDrop - .52 * close;
    const lookAt = this.focus.copy(anchor);
    lookAt.y += focusHeight;
    if (player.lockedTarget && !player.lockedTarget.state.destroyed && !aiming) {
      const tPos = player.physics.getBodyPos(player.lockedTarget);
      lookAt.lerp(tPos, 0.45 - .24 * close);
    } else if (aiming) {
      const forward = this.forward.set(
        -Math.sin(player.yaw) * Math.cos(player.pitch),
        -Math.sin(player.pitch),
        -Math.cos(player.yaw) * Math.cos(player.pitch)
      );
      lookAt.addScaledVector(forward, 18);
    } else {
      // When pinned against a wall, see past the shoulder instead of
      // pointing down into the operator's hair. Do not steer the aim ray.
      lookAt.z -= frame*1.08;
      lookAt.y += frame*.95;
      const eye=player.camera.position;
      // In the gallery the arm contracts before reaching an obstacle.
      // Keep the operator centred instead of looking through the rail.
      const span = Math.hypot(eye.x-anchor.x,eye.z-anchor.z);
      const push=(1-THREE.MathUtils.smoothstep(span,.35,1.7))*(1-gallery);
      lookAt.x-=Math.sin(player.yaw)*1.2*push;
      lookAt.z-=Math.cos(player.yaw)*1.2*push;
    }
    player.camera.lookAt(lookAt);
  }
}
