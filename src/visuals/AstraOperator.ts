import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { flareDuration, flareRelease, type AstraClip } from '../combat/AstraBrain';
import type { PlayerController } from '../player/PlayerController';
import type { AdminRig } from './AdminRig';
import { AstraRig } from './AstraRig';
import { AstraFlare } from './AstraFlare';
import { fieldCloth, makeSail } from './FieldOperator';
import { FlightWake } from './FlightWake';
import { hoverSigil } from './HoverSigil';
import type { OperatorLights } from './OperatorLighting';
import { supports } from './RabbitRig';
import { SlopeStance } from './SlopeStance';
import { OperatorMotion } from './OperatorMotion';
import { StaffGrip } from './StaffGrip';
import { StaffArc } from './StaffArc';

const { sin, cos, PI } = Math;
const { clamp, smoothstep, lerp } = THREE.MathUtils;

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

function crystalJoints(skeleton:THREE.Skeleton) {
  return ['L','R'].flatMap((suffix,i) => ['Inner','Outer'].map((strand,j) => ({
    ...joint(skeleton.getBoneByName('WA_Crystal_'+strand+suffix+'_01')!),
    spread:(i ? -1 : 1)*(j ? .94 : .81),
  })));
}

// Only the hair, ribbons and pendants keep their authored motion. Reuse
// immutable tracks; the wandering and battle actors retain the full clips.
const ornament = /^WA_(Crystal|Tuft|Bob|Ribbon|Pendant|Hood|Bow)_/;
function ornaments(clip:THREE.AnimationClip) {
  return new THREE.AnimationClip(clip.name, clip.duration,clip.tracks.filter(t=>ornament.test(t.name)));
}

/** One visual slot in the existing player's local frame. The encounter's
 * mixer, rig and battle state stay independent, including during a rematch. */
export class AstraOperator {
  private readonly root = new THREE.Group();
  private readonly facing = new THREE.Group();
  private readonly pivot = new THREE.Group();
  private readonly sigil = hoverSigil();
  private readonly rig: AstraRig | AdminRig;
  private readonly flare = new AstraFlare();
  private readonly skin: THREE.SkinnedMesh;
  private readonly crystals;
  private readonly motion: OperatorMotion;
  private readonly grip: StaffGrip;
  private readonly points;
  private readonly stance: SlopeStance;
  private readonly sails;
  private readonly wake = new FlightWake(this.root);
  private readonly arc = new StaffArc(this.root);
  private readonly previous: THREE.Object3D[] = [];
  private readonly point = new THREE.Vector3();
  private time = 0;

  constructor(private readonly player: PlayerController, asset: Pick<GLTF,'scene'|'animations'>,
    lights?: OperatorLights, admin?:AdminRig) {
    const skin = admin?.skin ?? asset.scene.getObjectByName('WA_Astra');
    if (!(skin instanceof THREE.SkinnedMesh)) throw new Error('Missing Astra skin');
    this.skin = skin;
    asset.scene.updateMatrixWorld(true);
    this.motion = new OperatorMotion(skin.skeleton,true);
    this.crystals = admin ? [] : crystalJoints(skin.skeleton);
    this.points = supports(this.skin.geometry);
    this.stance = new SlopeStance(this.skin.skeleton,player.physics);
    this.grip = new StaffGrip(player,this.motion,this.stance);
    this.rig = admin ?? new AstraRig({scene:asset.scene,animations:asset.animations.map(ornaments)},lights);
    this.root.name = admin ? 'Administrator operator' : 'Astra operator';
    this.root.add(this.facing,this.sigil);
    this.facing.add(this.pivot);
    if (!admin) this.facing.add(this.flare.root);
    // At player scale the forward glint crosses the chest, below the eyes.
    this.flare.root.scale.setScalar(.84);
    this.flare.root.position.y = .012;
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
    this.motion.resume(p);
    this.grip.reset();
    this.rig.reset();
    for (const crystal of this.crystals) crystal.save();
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
    const ride = state === 'riding', down = state === 'defeated';
    const glide = state === 'gliding', jump = state === 'airborne', dodge = state === 'dodging';
    const free = ground || jump || dodge;
    const roll = rolling ? p.rollProgress : 0;
    const m = this.motion;
    this.time += dt;
    m.update(p,dt);
    const hover = m.hover;
    this.sigil.visible = jump && hover > .025;
    if (this.sigil.visible) {
      this.sigil.rotation.y += dt * (1.15 + .85*(1-p.hoverRemaining));
      this.sigil.scale.setScalar(.44 + hover*.56);
      this.sigil.material.opacity = hover;
    }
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
    // the previous fan correction before sampling the next crystal pose.
    for (const crystal of this.crystals) crystal.restore();
    const rate = clip === 'Idle' || clip === 'Boss_Flare' ? 1 : clamp(speed*.34,.82,1.72);
    this.rig.update(dt*rate,clip,p.damage.flash,sun,glide ? flareRelease : time,forward < 0);
    for (const crystal of this.crystals) crystal.save();
    this.flare.update(casting ? time : 0,false);

    const diff = p.yaw-heading;
    const turn = Math.atan2(sin(diff),cos(diff))*m.ride;
    this.facing.rotation.y = PI+turn+m.turn;
    this.pivot.rotation.set(2*PI*smoothstep(roll,.12,.89),0,.15*m.curl*sin(2*PI*roll));
    const pulse = sin(3*this.sigil.rotation.y);
    this.pivot.position.y = .64+.32*m.ride+hover*(.07+.033*pulse);

    // Let the crystals open on charge while keeping the hem off the heels.
    const fan = Math.max(m.fold,m.ride,hover*(.66+.05*pulse)*(1-.86*p.chargeRatio));
    for (const crystal of this.crystals) {
      if (m.seated) crystal.pose(1,.505+.035*sin(this.time*2),0,.53*crystal.spread);
      else crystal.pose(fan,.12,0,crystal.spread);
    }

    if (!ground || m.seated) this.stance.reset();
    if ((ground && !m.seated) || rolling || down) this.plant(ground,dt);
    for (const sail of this.sails) {
      const s = Math.sign(sail.position.x);
      sail.visible = glide || (m.glide > .04 && jump);
      const bank = m.bank*m.glide;
      sail.position.set(s*.15,1.02+.15*s*sin(bank),.24);
      sail.scale.x = Math.max(.001,m.glide);
      sail.rotation.z = bank+s*(-.12+.05*sin(3.8*this.time)-.69*(1-m.glide));
    }
    p.staffGroup.visible = !p.householdPose && !(down || rolling);
    if (p.staffGroup.visible && !m.seated) this.grip.update(dt,turn,this.time);
    this.arc.update(m,p.staffGroup,p.castSocket,p.activePhase);
    this.wake.update(dt,p,this.sails,ride ? m.ride : m.glide);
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
}
