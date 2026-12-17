import * as THREE from 'three';
import type { PlayerController } from '../player/PlayerController';
import type { OperatorMotion } from './OperatorMotion';
import type { SlopeStance } from './SlopeStance';

const { sin } = Math;
const { lerp } = THREE.MathUtils;
const up = new THREE.Vector3(0,1,0);

/** The staff follows the palm, independently of the model's bind axes. */
export class StaffGrip {
  private readonly sample = new THREE.Vector3();
  private readonly hand = new THREE.Vector3();
  private readonly orientation = new THREE.Quaternion();
  private readonly pose = new THREE.Quaternion();
  private readonly angles = new THREE.Euler();
  private readonly sling = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),-.74);

  constructor(private readonly player: PlayerController, private readonly motion: OperatorMotion,
              private readonly stance: SlopeStance) {}

  reset() {
    const ride = this.player.locomotion === 'riding';
    this.orientation.setFromEuler(this.angles.set(ride ? -Math.PI/2 : .12,0,ride ? 0 : -.1));
  }

  update(dt: number, turn: number, time: number) {
    const { group, staffGroup: staff, staffCrystalMat, chargeRatio } = this.player;
    const { palm, ride, climb, glide, fold, curl, spin, sweep, strike, release } = this.motion;
    staffCrystalMat.emissiveIntensity = 1.23+.1*sin(time*3)+chargeRatio*2.35+release*3.5+strike*1.7;
    // Follow the hand in player-local space. Stow the staff on the back while
    // climbing and transfer it to the skimmer pivot when taking flight.
    if (this.motion.astra) this.hand.set(0,.023,.006);
    else this.hand.set(0,.045,.015);
    palm.localToWorld(this.hand);
    group.worldToLocal(this.hand);
    const stow = Math.max(climb,glide);
    const scale = lerp(.74-.35*fold,.45,stow)*(1-ride)+ride;
    staff.scale.setScalar(Math.max(.001,scale*(1-curl)));
    staff.position.copy(this.hand).lerp(this.sample.set(.03,.84,.48),stow)
      .lerp(this.sample.set(0,this.motion.astra ? .31 : .443,0),ride);
    // Keep the skimmer and stowed staff independent of melee orientation.
    // The spin is applied around the character, never interpolated across
    // the quaternion's short arc, so it completes a full turn.
    if (this.motion.astra) {
      if (this.player.locomotion === 'riding') staff.rotation.set(-Math.PI/2,0,0);
      else staff.rotation.set(.12-.52*this.motion.hover,0,-.10-.08*this.motion.hover);
    } else if (this.player.swinging && this.player.locomotion !== 'riding') staff.rotation.set(.15,0,-.12);
    this.orientation.slerp(staff.quaternion,1-Math.exp(-23*dt));
    staff.quaternion.copy(this.orientation).slerp(this.sling,stow);
    staff.rotateZ(-.12 * (1-stow) * (1-ride));
    if (strike) {
      const pitch = spin ? -1.48 : lerp(-1.09,-1.67,sweep);
      const yaw = spin ? -.77 : lerp(-1.06,1.23,sweep);
      this.pose.setFromEuler(this.angles.set(pitch,yaw,0,'YXZ'));
      staff.quaternion.slerp(this.pose,strike);
      staff.rotateOnWorldAxis(up,this.motion.turn);
    } else if (release || chargeRatio) {
      this.pose.setFromEuler(this.angles.set(-1.12,.08,-.16,'YXZ'));
      staff.quaternion.slerp(this.pose,Math.max((this.motion.astra ? .63 : .48)*chargeRatio,release)*(1-ride)*(1-stow));
    }
    staff.rotateOnWorldAxis(up,turn);
    const axisY = this.sample.copy(up).applyQuaternion(staff.quaternion).y;
    if (axisY > .1) {
      // Slide along the shaft to clear the uphill slope without losing the grip.
      let clearance = .028;
      if (axisY > .7 && this.stance.rightOnSlope) {
        const tip = staff.localToWorld(this.sample.set(0,-1.1,0));
        clearance += THREE.MathUtils.clamp(this.stance.floorAt(tip,false)-group.position.y,0,.18);
      }
      staff.translateY(Math.max(0,1.1*staff.scale.y+(clearance-staff.position.y)/axisY));
    }
  }
}
