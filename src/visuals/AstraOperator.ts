import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { flareDuration, flareRelease, type AstraClip } from '../combat/AstraBrain';
import type { PlayerController } from '../player/PlayerController';
import { AstraRig } from './AstraRig';
import { AstraFlare } from './AstraFlare';
import { fieldCloth, makeSail } from './FieldOperator';
import { FlightWake } from './FlightWake';
import { hoverSigil } from './HoverSigil';
import type { OperatorLights } from './OperatorLighting';
import { supports } from './RabbitRig';
import { SlopeStance } from './SlopeStance';
import { StaffArc } from './StaffArc';

const { sin, cos, PI } = Math;
const { clamp, smoothstep, damp, lerp } = THREE.MathUtils;

// Local axes differ between the two sides of the imported skeleton. Convert
// each procedural target from Astra's +Z bind frame into the joint's parent.
function joint(bone: THREE.Bone) {
  const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
  const bind = bone.getWorldQuaternion(new THREE.Quaternion());
  const angles = new THREE.Euler(), target = new THREE.Quaternion();
  const sample = bone.quaternion.clone();
  return {
    save: () => sample.copy(bone.quaternion),
    restore: () => bone.quaternion.copy(sample),
    pose(weight: number, x: number, y = 0, z = 0) {
      if (weight <= 0) return;
      target.setFromEuler(angles.set(x,y,z,'YXZ')).premultiply(parent).multiply(bind);
      bone.quaternion.slerp(target, weight);
    },
  };
}

function joints(skeleton: THREE.Skeleton) {
  const all: ReturnType<typeof joint>[] = [];
  const add = (name:string) => {
    const bone = skeleton.getBoneByName(name.startsWith('WA_') ? name : 'mixamorig'+name);
    if (!bone) throw new Error('Missing Astra joint '+name);
    const angle = joint(bone);
    all.push(angle);
    return angle.pose;
  };
  const legs = ['Left','Right'].map((side,i) => ({
    sign:i ? -1 : 1,
    thigh:add(side+'UpLeg'), shin:add(side+'Leg'), ankle:add(side+'Foot'),
    arm:add(side+'Arm'), elbow:add(side+'ForeArm'),
    inner:add('WA_Crystal_Inner'+side[0]+'_01'), outer:add('WA_Crystal_Outer'+side[0]+'_01'),
    skirt:add('WA_Skirt_Front'+side[0]+'_01'), coat:add('WA_Coat_Front'+side[0]+'_01'),
  }));
  return {legs,all,spine:add('Spine'),head:add('Head')};
}

/** One visual slot in the existing player's local frame. The encounter's
 * mixer, rig and battle state stay independent, including during a rematch. */
export class AstraOperator {
  private readonly root = new THREE.Group();
  private readonly facing = new THREE.Group();
  private readonly pivot = new THREE.Group();
  private readonly sigil = hoverSigil();
  private readonly rig: AstraRig;
  private readonly flare = new AstraFlare();
  private readonly skin: THREE.SkinnedMesh;
  private readonly bones;
  private readonly hand: THREE.Bone;
  private readonly points;
  private readonly stance: SlopeStance;
  private readonly sails;
  private readonly wake = new FlightWake(this.root);
  private readonly arc = new StaffArc(this.root);
  private readonly previous: THREE.Object3D[] = [];
  private readonly point = new THREE.Vector3();
  private readonly orientation = new THREE.Quaternion();
  private readonly angles = new THREE.Euler();
  private readonly cut = {strike:0, sweep:0, spin:false};
  private stride = 0;
  private fold = 0;
  private glide = 0;
  private drift = 0;
  private fall = 0;

  constructor(private readonly player: PlayerController, asset: Pick<GLTF,'scene'|'animations'>,
    lights?: OperatorLights) {
    const skin = asset.scene.getObjectByName('WA_Astra');
    if (!(skin instanceof THREE.SkinnedMesh)) throw new Error('Missing Astra skin');
    this.skin = skin;
    this.bones = joints(this.skin.skeleton);
    this.hand = this.skin.skeleton.getBoneByName('mixamorigRightHand')!;
    this.points = supports(this.skin.geometry);
    this.stance = new SlopeStance(this.skin.skeleton,player.physics);
    this.rig = new AstraRig(asset,lights);
    this.root.name = 'Astra operator';
    this.root.add(this.facing,this.sigil);
    this.facing.add(this.pivot,this.flare.root);
    // At player scale the forward glint crosses the chest, below the eyes.
    this.flare.root.scale.setScalar(.84);
    this.flare.root.position.y = .08;
    this.pivot.add(this.rig.root);
    this.rig.root.position.y = -.64;
    const cloth = fieldCloth();
    this.sails = [-1,1].map(side => makeSail(side,this.root,cloth));
  }

  activate() {
    if (this.root.parent) return;
    const p = this.player;
    // Keep the phase crystal, cast origin and flight equipment on the same
    // controller. Only restore items that were visible in the previous rig.
    for (const part of p.group.children) if (part !== p.staffGroup && part.visible) {
      this.previous.push(part);
      part.visible = false;
    }
    p.group.add(this.root);
    this.stance.reset();
    this.fold = +(p.locomotion === 'crouching' || p.locomotion === 'rolling');
    this.glide = this.drift = this.stride = this.fall = 0;
    this.rig.reset();
    for (const joint of this.bones.all) joint.save();
    this.update(0);
  }

  deactivate() {
    if (!this.root.parent) return;
    this.root.removeFromParent();
    for (const part of this.previous) part.visible = true;
    this.previous.length = 0;
    this.player.staffGroup.visible = true;
  }

  update(dt:number, sun?:THREE.Color) {
    if (!this.root.parent) return;
    const p = this.player, state = p.locomotion, v = p.velocity, heading = p.group.rotation.y;
    const speed = Math.hypot(v.x,v.z);
    const right = v.x*cos(heading)-v.z*sin(heading);
    const forward = -v.x*sin(heading)-v.z*cos(heading);
    const rolling = state === 'rolling', low = state === 'crouching';
    const ground = state === 'grounded' || low;
    const ride = state === 'riding', climb = state === 'climbing', down = state === 'defeated';
    const glide = state === 'gliding', jump = state === 'airborne', dodge = state === 'dodging';
    const free = ground || jump || dodge;
    const roll = rolling ? p.rollProgress : 0;
    const curl = smoothstep(roll,0,.2)*(1-smoothstep(roll,.78,1));
    this.fold = damp(this.fold, +(low || rolling), 25, dt);
    this.glide = damp(this.glide,+glide,14,dt);
    const hover = this.drift = jump ? damp(this.drift,+p.hovering,15,dt) : 0;
    this.sigil.visible = hover > .025;
    if (this.sigil.visible) {
      this.sigil.rotation.y += dt * (1.15 + .85*(1-p.hoverRemaining));
      this.sigil.scale.setScalar(.44 + hover*.56);
      this.sigil.material.opacity = hover;
    }
    this.fall = down ? damp(this.fall,1,5,dt) : 0;
    const fold = Math.max(this.fold,curl,this.fall);
    this.stride += dt * (climb ? 3*Math.hypot(v.y,speed)*Math.sign(v.y || 1) : Math.min(13,speed*3.5));

    // Scrub the authored crystal opening with the charge. Release and
    // recovery follow the player's cast timer, never the boss attack clock.
    const casting = free && (p.chargeRatio > 0 || p.castTimer > 0);
    const time = p.castTimer > 0 ? lerp(flareRelease,flareDuration,1-p.castTimer/.24)
      : flareRelease*p.chargeRatio;
    let clip: AstraClip = 'Idle';
    if (casting || glide) clip = 'Boss_Flare';
    else if ((ground || dodge) && speed > .15) {
      if (Math.abs(right) > Math.abs(forward)) clip = right < 0 ? 'Strafe_L' : 'Strafe_R';
      else clip = low || speed < 2.55 || forward < 0 ? 'Walk' : 'Run';
    }
    // Mixer property bindings may skip writes on identical samples. Remove
    // the previous terrain and traversal corrections before evaluating it.
    for (const joint of this.bones.all) joint.restore();
    const rate = clip === 'Idle' || clip === 'Boss_Flare' ? 1 : clamp(speed*.34,.82,1.72);
    this.rig.update(dt*rate,clip,p.damage.flash,sun,glide ? flareRelease : time,forward < 0);
    for (const joint of this.bones.all) joint.save();
    this.flare.update(casting ? time : 0,false);

    const cut = this.cut;
    const age = p.swinging && p.swingDuration > 0 ? 1-p.swingTimer/p.swingDuration : 1;
    cut.spin = p.swingDuration > .3;
    cut.sweep = smoothstep(age,.035,cut.spin ? .87 : .68);
    cut.strike = free && p.swinging ? (.32+.68*smoothstep(age,0,.18))*(1-smoothstep(age,.64,1)) : 0;
    const turn = cut.spin && cut.strike ? 2*PI*cut.sweep : ride ? p.yaw-heading : 0;
    this.facing.rotation.y = PI+turn;
    this.pivot.rotation.x = 2*PI*smoothstep(roll,.12,.89);
    const pulse = sin(3*this.sigil.rotation.y);
    this.pivot.position.y = ride ? .93 : .64 + hover*(.07+.033*pulse);
    const weight = ground ? fold : 1;
    const posture = ride ? .37 : glide ? .43 : jump ? .32 : dodge ? .49 :
      climb ? .18+.53*sin(PI*p.mantleProgress) : .68*fold;
    const lean = lerp(posture,1.2,curl) + .41*this.fall - .23*hover;
    const twist = lerp(-.48,.74,cut.sweep);
    this.bones.spine(Math.max(weight,cut.strike),lean,twist*cut.strike);
    this.bones.head(weight,-.52*lean+.94*curl+.72*this.fall);
    const high = smoothstep(v.y,-6,5);
    for (const side of this.bones.legs) {
      const s = side.sign, step = s*sin(this.stride);
      const reach = down ? .52 : climb ? .97+.58*step : jump ? .12+.55*high+.21*s : ride ? .85+.25*s :
        glide ? -.29 : dodge ? .28+.5*s : 1.12+.21*step+.32*curl;
      const bend = down ? 2.16 : climb ? 1.14+.32*step : jump ? .32+.74*high : ride ? 1.36-.2*s :
        glide ? .39 : dodge ? .63 : 1.97+.17*curl;
      const leg = lerp(reach,.12+.18*s+.035*pulse,hover);
      const knee = lerp(bend,.34+.21*s,hover);
      side.thigh(weight,-leg,0,s*.1);
      side.shin(weight,knee);
      side.ankle(weight,leg-knee+(ground ? 0 : .29)+.22*hover);
      // Fan the crystal chains clear of the heels as Astra lowers her hips.
      const fan = Math.max(fold,+ride,hover*(.67+.065*pulse));
      side.inner(fan,.12,0,s*.81);
      side.outer(fan,.11,0,s*.94);
      side.skirt(weight,-.7*Math.max(0,leg));
      side.coat(weight,-.52*Math.max(0,leg),0,.13*s);
      const swing = s<0 ? cut.strike : 0;
      const lift = down ? .17 : climb ? 1.89+.76*step : ride ? .44 : glide ? .35 : curl*1.12+.32*fold;
      // Let the authored release reach through the aerial balancing pose.
      const arms = casting ? weight*(1-.87*hover) : weight;
      side.arm(Math.max(arms,swing),-lift-.88*swing,twist*swing,s*(glide ? .96 : .12+.57*hover));
      side.elbow(Math.max(arms,swing),-.54-.41*swing);
    }

    if (!ground) this.stance.reset();
    if (ground || rolling || down) this.plant(ground,dt);
    for (const sail of this.sails) {
      const s = Math.sign(sail.position.x);
      sail.visible = glide || (this.glide > .04 && jump);
      sail.position.set(s*.15,1.02,.24);
      sail.scale.x = Math.max(.001,this.glide);
      sail.rotation.z = s*(-.12-.69*(1-this.glide));
    }
    this.equip(ride,climb || glide,down || rolling,fold,turn);
    this.arc.update(cut,p.staffGroup,p.castSocket,p.activePhase);
    this.wake.update(dt,p,this.sails,ride ? 1 : this.glide);
  }

  private plant(ground:boolean,dt:number) {
    const y = this.player.group.position.y;
    this.facing.updateWorldMatrix(true,false);
    this.facing.updateMatrixWorld(true);
    if (ground) this.stance.apply(this.facing,y,dt);
    let low = Infinity;
    const bind = this.skin.geometry.attributes.position;
    for (const i of ground ? this.points.feet : this.points.shell) {
      const p = this.skin.getVertexPosition(i,this.point).applyMatrix4(this.skin.matrixWorld);
      low = Math.min(low,p.y-(ground ? this.stance.floorAt(p,bind.getX(i)>0) : y));
    }
    this.pivot.position.y += (ground ? .002 : .007)-low;
  }

  private equip(ride:boolean,stow:boolean,hidden:boolean,fold:number,turn:number) {
    const {group,staffGroup:staff,staffCrystalMat,chargeRatio,castTimer} = this.player;
    staff.visible = !hidden;
    if (hidden) return;
    staffCrystalMat.emissiveIntensity = 1.2+2.4*chargeRatio+13*castTimer+1.7*this.cut.strike;
    if (ride) {
      staff.position.set(0,.31,0);
      staff.scale.setScalar(1);
      staff.rotation.set(-PI/2,turn,0,'YXZ');
      return;
    }
    if (stow) {
      staff.position.set(.04,.74,.19);
      staff.scale.setScalar(.43);
      staff.rotation.set(0,0,-1.1);
      return;
    }
    staff.position.copy(group.worldToLocal(this.hand.localToWorld(this.point.set(0,.023,.006))));
    const {strike,sweep,spin} = this.cut;
    const pitch = .43+Math.max(chargeRatio,castTimer > 0 ? 1 : 0)*.81;
    staff.rotation.set(-pitch,0,-.26);
    if (strike) {
      this.orientation.setFromEuler(this.angles.set(-1.38,spin ? -.69 : lerp(-1.06,1.23,sweep),0,'YXZ'));
      staff.quaternion.slerp(this.orientation,strike);
      staff.rotateOnWorldAxis(THREE.Object3D.DEFAULT_UP,turn);
    }
    const dy = this.point.set(0,1,0).applyQuaternion(staff.quaternion).y;
    const scale = .72-.36*fold;
    // Slide the shaft through the animated grip to keep the ferrule above ground.
    staff.scale.setScalar(scale);
    if (dy>.1) staff.translateY(Math.max(0,1.1*scale+(.04-staff.position.y)/dy));
  }
}
