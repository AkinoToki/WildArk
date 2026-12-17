import * as THREE from 'three';
import { PlayerWell } from '../combat/PlayerWell';
import { StarBolt } from '../combat/StarBolt';
import type { InputSnapshot } from '../core/InputManager';
import { WellGuide } from '../visuals/WellGuide';
import { starAim, wellSite } from './AstraTarget';
import type { PlayerController } from './PlayerController';

export const boltRecovery = .36;
export const wellRecovery = 7;
type Controls = Pick<InputSnapshot,'starPressed'|'starHeld'|'wellPressed'|'wellHeld'|'wellReleased'|
  'lmbHeld'|'lmbReleased'|'aimHeld'|'tabHeld'|'resetPressed'>;

/** One kit for the entire run. Switching operators retires the projectiles
 * and their field immediately, but does not refund either cooldown. */
export class AstraArts {
  readonly well: PlayerWell;
  readonly bolts: StarBolt;
  private readonly marker = new WellGuide();
  private readonly socket = new THREE.Vector3();
  private firing = false;
  private shot?: {manual:boolean};
  private active = false;
  boltWait = 0;
  wellWait = 0;
  placing = false;
  placementValid = false;
  overload = 0;

  constructor(private readonly scene: THREE.Scene, private readonly p: PlayerController,
              mark: (point:THREE.Vector3, radius:number)=>void) {
    this.bolts = new StarBolt(scene,p.physics);
    this.well = new PlayerWell(scene,p.physics);
    this.marker.root.name = 'Astra · Well placement';
    this.well.onOverload = point => {
      this.overload = .9;
      p.sound.playSingularity(true);
      mark(point,2.8);
    };
  }

  get available() {
    const p = this.p;
    return p.asAstra && p.hp > 0 && p.locomotion !== 'defeated';
  }

  private cancelInput() {
    this.marker.root.removeFromParent();
    this.firing = this.placing = this.placementValid = false;
    this.shot = undefined;
  }

  private retire() {
    this.active = false;
    this.overload = 0;
    this.cancelInput();
    this.bolts.clear();
    this.well.clear();
  }

  reset() {
    this.retire();
    this.boltWait = this.wellWait = 0;
  }

  // Read input after locomotion and ordinary casting, before sampling the rig.
  prepare(dt:number, input:Controls) {
    const p = this.p;
    this.boltWait = Math.max(0,this.boltWait-dt);
    this.wellWait = Math.max(0,this.wellWait-dt);
    this.overload = Math.max(0,this.overload-dt);
    if (!this.available) {
      if (this.active) this.retire();
      return;
    }
    this.active = true;
    if (input.tabHeld || input.resetPressed || input.lmbHeld || input.lmbReleased ||
        p.swinging || p.chargeRatio > 0 || !(p.locomotion === 'grounded' || p.locomotion === 'airborne')) {
      this.cancelInput();
      return;
    }

    if (input.wellPressed && !this.wellWait) {
      this.firing = false;
      this.placing = true;
    }
    if (this.placing) {
      if (!input.wellHeld && !input.wellReleased) {
        this.cancelInput();
        return;
      }
      const site = wellSite(p,input.aimHeld);
      this.placementValid = !!site;
      if (!input.wellReleased) {
        if (site) this.marker.show(this.scene,p.camera,site.floor,site.normal);
        else this.marker.root.removeFromParent();
        return;
      }
      this.cancelInput();
      if (!site) {
        p.onCastEffect?.('引力井需要可见的地面　请调整落点');
        return;
      }
      this.well.cast(site.center);
      this.wellWait = wellRecovery;
      p.sound.playSingularity(false);
    } else {
      // A held button only repeats after a fresh press on this operator.
      this.firing = !!(input.starPressed || (this.firing && input.starHeld));
      if (!this.firing || this.boltWait) return;
      this.shot = {manual:input.aimHeld};
    }
    if (!p.lockedTarget || input.aimHeld) p.group.rotation.y = p.yaw;
    p.heavyCast = false;
    p.castTimer = .24;
  }

  beforeStep(dt:number) {
    if (!this.active) return;
    if (this.shot) {
      const {origin,target} = starAim(this.p,this.shot.manual,this.p.castSocket.getWorldPosition(this.socket));
      this.shot = undefined;
      if (this.bolts.fire(origin,target)) {
        this.boltWait = boltRecovery;
        this.p.sound.playStarBolt();
      }
    }
    this.bolts.update(dt);
    this.well.beforeStep(dt);
  }

  afterStep(dt:number,highEffects:boolean) {
    if (!this.active) return;
    if (!this.available) this.retire();
    else this.well.afterStep(dt,highEffects);
  }
}
