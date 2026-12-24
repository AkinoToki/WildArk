import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { PlayerController } from '../player/PlayerController';
import { prepareEquipment, makeSail } from './FieldOperator';
import { OperatorMotion } from './OperatorMotion';
import { SlopeStance } from './SlopeStance';
import { StaffGrip } from './StaffGrip';
import { StaffArc } from './StaffArc';
import { FlightWake } from './FlightWake';
import { lightOperator, type OperatorLights } from './OperatorLighting';

const { PI, sin, cos } = Math;
const { smoothstep } = THREE.MathUtils;


// Collect support vertices once, in the bind pose. Only the soles are sampled
// in regular movement. A roll can also rest on the back, head or folded ears.
export function supports(g: THREE.BufferGeometry) {
  const vertices = g.getAttribute('position');
  const feet = new Set<number>(), shell = new Set<number>();
  const indices = g.getAttribute('skinIndex');
  const p = new THREE.Vector3();
  const groups = new Map<number,number[]>();
  for (let i=0;i<vertices.count;i++) {
    const bone = indices.getX(i);
    if (!groups.has(bone)) groups.set(bone,[]);
    groups.get(bone)!.push(i);
  }
  for (const list of groups.values()) {
    for (let i=0;i<68;i++) {
      const y = 1 - 2*i/67, r = Math.sqrt(1-y*y);
      const d = new THREE.Vector3(r*cos(i*2.4),y,r*sin(i*2.4));
      let best = -Infinity, at = 0;
      for (const index of list) {
        const dot = p.fromBufferAttribute(vertices,index).dot(d);
        if (dot > best) { best = dot; at = index; }
      }
      shell.add(at);
      if (vertices.getY(at) < .065) feet.add(at);
    }
  }
  return { feet: [...feet], shell: [...shell] };
}

/** Own only the rendered character. The capsule, world motion and casting
 * remain authoritative in PlayerController, including during the baked clip. */
export class RabbitRig {
  private readonly facing = new THREE.Group();
  private readonly pivot = new THREE.Group();
  private readonly motion: OperatorMotion;
  private readonly stance: SlopeStance;
  private readonly arc: StaffArc;
  private readonly wake: FlightWake;
  private readonly skin: THREE.SkinnedMesh;
  private readonly atlas: THREE.MeshBasicMaterial;
  private readonly points;
  private readonly mixer: THREE.AnimationMixer;
  private readonly action: THREE.AnimationAction;
  private readonly sails;
  private readonly sample = new THREE.Vector3();
  private readonly grip: StaffGrip;
  private playing = false;
  private time = 0;

  constructor(private readonly player: PlayerController, asset: Pick<GLTF,'scene'|'animations'>,
    lighting?: OperatorLights) {
    const {scene, animations} = asset;
    const skin = scene.getObjectByName('WA_Rabbit');
    const clip = THREE.AnimationClip.findByName(animations,'Defeated_WildArk');
    if (!(skin instanceof THREE.SkinnedMesh) || !(skin.material instanceof THREE.MeshBasicMaterial) || !clip) {
      throw new Error('Expected the skinned Web rabbit and its Defeated_WildArk clip');
    }
    scene.updateMatrixWorld(true);
    this.motion = new OperatorMotion(skin.skeleton);
    this.stance = new SlopeStance(skin.skeleton, player.physics);
    this.grip = new StaffGrip(player,this.motion,this.stance);
    this.skin = skin;
    this.atlas = skin.material;
    this.atlas.toneMapped = false;
    if (lighting) lightOperator(this.atlas, lighting.sun, lighting.flash, () => player.damage.flash, lighting.lights);
    this.points = supports(skin.geometry);
    skin.castShadow = true;
    // The bind-pose bounding sphere does not include the tucked or airborne poses.
    skin.frustumCulled = false;
    this.mixer = new THREE.AnimationMixer(scene);
    this.action = this.mixer.clipAction(clip).setLoop(THREE.LoopOnce,1);
    this.action.clampWhenFinished = true;

    // Native soles-to-tips height 1 m, +Z forward. Keep the controller's
    // foot origin and -Z heading, with clearance inside the 2.02 m capsule.
    const cloth = prepareEquipment(player);
    this.arc = new StaffArc(player.group);
    this.wake = new FlightWake(player.group);
    this.facing.name = 'Rabbit';
    this.facing.scale.setScalar(1.98);
    scene.position.set(0,-.36,-.053);
    this.pivot.add(scene);
    this.facing.add(this.pivot);
    player.group.add(this.facing);
    this.sails = [-1,1].map(side => {
      const wing = makeSail(side,player.group,cloth);
      wing.name = 'Rabbit glider';
      return wing;
    });
    this.update(0);
  }

  update(dt: number, sun?: THREE.Color): void {
    const p = this.player, m = this.motion;
    this.time += dt;
    // Base wash underneath the directional light and nearby arts flashes.
    if (sun) this.atlas.color.setRGB(.24+.76*sun.r,.35+.72*sun.g,.4+.87*sun.b);
    const down = p.locomotion === 'defeated';
    if (down && !this.playing) {
      this.action.reset().fadeIn(.14).play();
      this.playing = true;
    } else if (!down && this.playing) {
      // Stopping the mixer first restores its saved pre-clip local transforms.
      this.action.stop();
      this.playing = false;
    }
    if (down) {
      // K previews the whole clip, including recovery. A real defeat holds
      // at the bowed pose (frame 54) until the player redeploys.
      const remaining = p.hp > 0 ? dt : Math.max(0, 54/30 - this.action.time);
      this.mixer.update(Math.min(dt, remaining));
      if (this.action.paused && p.hp > 0) p.toggleDefeatPreview();
    } else m.update(p,dt);

    const roll = p.locomotion === 'rolling' ? p.rollProgress : 0;
    const diff = p.yaw-p.group.rotation.y;
    const turn = down ? 0 : Math.atan2(sin(diff),cos(diff))*m.ride;
    this.facing.rotation.y = PI+turn+(down ? 0 : m.turn);
    this.pivot.rotation.set(2*PI*smoothstep(roll,.12,.89),0,.15*m.curl*sin(2*PI*roll));
    this.pivot.position.set(0,.36,0);
    const planted = p.locomotion === 'grounded' || p.locomotion === 'crouching';
    if (!planted || m.seated) this.stance.reset();
    if (down || roll > 0 || (planted && !m.seated)) this.groundSkin(roll > 0, planted, dt);
    // The hinges bank as one surface. A quick flare near full extension
    // catches the air, then the tips settle into a slower shared flex.
    const bank = m.bank*m.glide;
    const flare = p.locomotion === 'gliding' ? 6.75*m.glide*m.glide*(1-m.glide) : 0;
    for (const wing of this.sails) {
      const s = Math.sign(wing.position.x);
      wing.visible = !down && m.glide > .025;
      wing.position.set(.15*s,1.03+.15*s*sin(bank),.29);
      wing.scale.x = Math.max(.001,m.glide*(1+.085*flare));
      wing.rotation.z = bank+s*(-.11+.05*sin(3.8*this.time)-.72*(1-m.glide)+.24*flare);
    }
    p.staffGroup.visible = !p.householdPose && !down && m.curl < .94;
    if (!down && !m.seated) this.grip.update(dt,turn,this.time);
    this.arc.update(m,p.staffGroup,p.castSocket,p.activePhase);
    this.wake.update(dt,p,this.sails,p.locomotion === 'riding' ? m.ride : m.glide);
  }

  private groundSkin(rolling: boolean, plant: boolean, dt: number) {
    // updateWorldMatrix alone skips the SkinnedMesh bind-matrix update.
    // Refresh it before reading blended vertices, even on the very first frame.
    this.facing.updateWorldMatrix(true,false);
    this.facing.updateMatrixWorld(true);
    const y = this.player.group.position.y;
    if (plant) this.stance.apply(this.facing,y,dt);
    const bind = this.skin.geometry.attributes.position;
    const support = rolling ? this.points.shell : this.points.feet;
    let low = Infinity;
    for (const i of support) {
      this.skin.getVertexPosition(i,this.sample);
      this.sample.applyMatrix4(this.skin.matrixWorld);
      const floor = plant ? this.stance.floorAt(this.sample,bind.getX(i)>0) : y;
      low = Math.min(low,this.sample.y-floor);
    }
    // A tucked stride rolls onto the outer sole, just beyond its sampled hull.
    const clearance = rolling ? .007 : this.player.locomotion === 'crouching' ? .002 : .001;
    this.pivot.position.y += (clearance - low)/this.facing.scale.y;
  }
}
