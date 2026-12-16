import * as THREE from 'three';
import type { PlayerController } from '../player/PlayerController';
import { dressStaff, fieldCloth, makeTorso, makeLimbs } from './FieldOperator';

const { damp, clamp, lerp, smoothstep } = THREE.MathUtils;
const THIGH = .32, SHIN = .30, SOLE = .1585;

// A pair of bias-cut tails share one draw. March along a unit tangent so
// each stays the same length as the crosswind and running speed change.
function makeScarf(parent: THREE.Object3D) {
  const steps = 20, lanes = 4, columns = lanes+1;
  const strips = new THREE.BufferGeometry();
  const colors: number[] = [], indices: number[] = [];
  const gold = new THREE.Color(0xffbc29), rust = new THREE.Color(0xe67d16);
  const cream = new THREE.Color(0xffdf88), ink = new THREE.Color(0x343043);
  for (let tail = 0; tail < 2; tail++) {
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= lanes; j++) {
        const n = colors.length / 3;
        const fill = i === steps-3 || i === steps-2 ? ink : i >= steps-1 ? cream : tail ? rust : gold;
        const value = j===0 || j===3 ? .76 : 1;
        colors.push(fill.r*value,fill.g*value,fill.b*value);
        if (i && j) indices.push(n-columns-1,n-1,n,n,n-columns,n-columns-1);
      }
    }
  }
  const positions = new THREE.BufferAttribute(new Float32Array(colors.length),3);
  positions.setUsage(THREE.DynamicDrawUsage);
  strips.setAttribute('position',positions);
  strips.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  strips.setIndex(indices);
  const silk = new THREE.MeshLambertMaterial({ vertexColors:true, side:THREE.DoubleSide });
  // Soft transmission for the thin edges of the two backlit cloth panels.
  silk.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      #if NUM_HEMI_LIGHTS > 0
        outgoingLight += .49 * diffuseColor.rgb * hemisphereLights[0].skyColor;
      #endif
      #include <opaque_fragment>
    `);
  };
  const scarf = new THREE.Mesh(strips,silk);
  scarf.name = 'Wind scarf';
  scarf.position.set(-.244,.65,.106);
  scarf.frustumCulled = false;
  parent.add(scarf);
  const p = new THREE.Vector3(), dir = new THREE.Vector3();
  const across = new THREE.Vector3(), face = new THREE.Vector3();
  return (time: number, wind: number, lift: number, fold: number, curl: number) => {
    scarf.rotation.x = .79 * fold;
    scarf.scale.setScalar((1-.96*curl)*(1-.44*fold));
    let n = 0;
    for (let tail = 0; tail < 2; tail++) {
      p.set(0,-.032*tail,0);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, phase = 4.28*time - t*6.74 - .74*tail;
        const turn = .9 - .59*lift - .22*tail + .19*Math.sin(phase);
        dir.set(-1.14*(1-t) - t*(turn-.56*wind),
          .26 - .64*t + .29*lift + .32*Math.sin(phase) - .31*tail,
          .79 + .68*lift - .34*t + .21*tail).normalize();
        const twist = .49*Math.sin(phase+.35) + .57*t + .29*tail;
        across.set(0,1,0).addScaledVector(dir,-dir.y).normalize().applyAxisAngle(dir,twist);
        face.crossVectors(dir,across);
        for (let j = 0; j <= lanes; j++) {
          const u = 2*j/lanes-1;
          const width = u*(tail ? .047 : .09)*(1-.29*t);
          const plait = .019*Math.cos(u*4.1+.86*phase)*(1-.42*tail);
          const cut = Math.max(0, t-.82)*(.46*u-.51*(1-Math.abs(u)));
          positions.setXYZ(n++,p.x+across.x*width+face.x*plait+dir.x*cut,
            p.y+across.y*width+face.y*plait+dir.y*cut,p.z+across.z*width+face.z*plait+dir.z*cut);
        }
        p.addScaledVector(dir, (tail ? .99 : 1.52)/steps);
      }
    }
    positions.needsUpdate = true;
    strips.computeVertexNormals();
  };
}

/** A visual adapter for the controller's public scene group. No changes to physics,
 * camera, casting or locomotion. Preserve the phase crystal and controller swing. */
export class OperatorRig {
  private root = new THREE.Group();
  private torso: THREE.Mesh;
  private head: THREE.Mesh;
  private ears: THREE.Mesh;
  private limbs: ReturnType<typeof makeLimbs>[];
  private scarf: ReturnType<typeof makeScarf>;
  private staff?: THREE.Group;
  private crystal?: THREE.MeshStandardMaterial;
  private grip = new THREE.Vector3();
  private staffRotation = new THREE.Quaternion();
  private clock = 0;
  private stride = 0;
  private run = 0;
  private glide = 0;
  private ride = 0;
  private jump = 0;
  private climb = 0;
  private shimmy = 0;
  private crouch = 0;
  private impact = 0;
  private landing = 0;
  private lastVerticalSpeed = 0;
  private readonly holster = new THREE.Vector3();
  private readonly sling = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -.66);
  private readonly pivot = new THREE.Vector3();
  private supportY = Infinity;

  constructor(private player: PlayerController) {
    // Leave controller-owned meshes intact and use the staff as the animation socket.
    for (const part of player.group.children) {
      if (part instanceof THREE.Group && part.children.some(m => m instanceof THREE.Mesh && m.geometry instanceof THREE.OctahedronGeometry)) {
        this.staff = part;
        for (const item of part.children) {
          item.position.y -= .85;
          if (item instanceof THREE.Mesh && item.geometry instanceof THREE.OctahedronGeometry
            && item.material instanceof THREE.MeshStandardMaterial) this.crystal = item.material;
        }
      } else if (part instanceof THREE.Mesh) {
        part.visible = false;
      } else if (part instanceof THREE.Group) {
        // Controller toggles glider visibility, keep its placeholder panels hidden.
        for (const panel of part.children) panel.visible = false;
      }
    }
    const mat = fieldCloth();
    if (this.staff) dressStaff(this.staff, mat);
    player.group.add(this.root);
    const { torso, head, ears } = makeTorso(this.root, mat);
    this.torso = torso;
    this.head = head;
    this.ears = ears;
    this.limbs = [-1, 1].map(s => makeLimbs(this.root, torso, mat, s));
    this.scarf = makeScarf(torso);
    this.update(0);
  }

  update(dt: number): void {
    const { locomotion: state, velocity: v, chargeRatio, group, yaw } = this.player;
    const speed = Math.hypot(v.x, v.z);
    const t = this.clock += dt;
    const crouching = state === 'crouching';
    const grounded = state === 'grounded' || crouching;
    const climbing = state === 'climbing';
    const roll = state === 'rolling' ? this.player.rollProgress : 0;
    const curl = smoothstep(roll, 0, .23) * (1 - smoothstep(roll, .75, 1));
    const mantle = this.player.mantleProgress;
    const vault = Math.sin(Math.PI * mantle);

    // Settle into the landing with both knees. A drop from the skimmer and
    // a soft glide have different compression even when the player is still.
    if (grounded && this.lastVerticalSpeed < -3) {
      this.impact = clamp(-this.lastVerticalSpeed / 15, 0, 1);
    }
    this.landing = damp(this.landing, this.impact, 29, dt);
    this.impact = damp(this.impact, 0, 11, dt);
    this.lastVerticalSpeed = v.y;
    const cadence = climbing ? Math.hypot(speed, v.y) * 3.4 : speed * (crouching ? 3.5 : 1.72);
    this.stride += dt * Math.min(16, cadence) * (climbing && v.y < 0 ? -1 : 1);
    this.crouch = damp(this.crouch, +(crouching || state === 'rolling'), 17, dt);
    this.run = damp(this.run, grounded ? Math.min(1, speed / (crouching ? 5 : 9)) : 0, 13, dt);
    this.jump = damp(this.jump, +(state === 'airborne'), 14, dt);
    this.glide = damp(this.glide, +(state === 'gliding'), 11, dt);
    this.ride = damp(this.ride, +(state === 'riding'), 11, dt);
    this.climb = damp(this.climb, climbing ? 1 - smoothstep(mantle, .42, .82) : 0, 18, dt);
    const lateral = v.x * Math.cos(group.rotation.y) - v.z * Math.sin(group.rotation.y);
    this.shimmy = damp(this.shimmy, climbing ? clamp(lateral / 3.5, -1, 1) : 0, 15, dt);

    const { stride, run, glide, jump, ride, crouch, climb } = this;
    const bob = .008 * Math.sin(3.5 * t) + run * (.033 - .065 * Math.abs(Math.cos(stride)));
    const flight = glide + ride;
    const turn = yaw - group.rotation.y;
    const offset = Math.atan2(Math.sin(turn), Math.cos(turn));
    const fold = Math.max(crouch, this.landing);
    const hipY = lerp(.77 + bob - .38 * fold - .075 * ride, .43, curl);
    const hipZ = lerp(.11 * fold + .1 * climb, .2, curl);
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(-2 * Math.PI * smoothstep(roll, .12, .89), offset * ride,
      .20 * curl * Math.sin(roll * Math.PI * 2), 'YXZ');
    this.torso.position.set(0, hipY, hipZ);
    const lean = -.19 * run - .32 * flight - .13 * jump - .42 * +(state === 'dodging')
      - fold - .16 * climb - .62 * vault;
    this.torso.rotation.set(lerp(lean, -1.27, curl),
      .105 * Math.sin(stride) * run + .16 * curl, .044 * run * Math.cos(stride));
    this.head.rotation.x = lerp(-.58 * lean + .02 * Math.cos(t * 2) + .22 * climb, -1.17, curl);
    const rest = (1-fold) * (1-run) * (1-climb) * (1-jump) * (1-flight) * (1-curl);
    this.head.rotation.y = rest * (.115*Math.sin(.81*t) + .034*Math.sin(2.3*t)) + .09*this.shimmy;
    this.head.rotation.z = -.035*rest*Math.sin(1.26*t);
    this.ears.rotation.x = 1.57 * fold + rest*(.044*Math.cos(t*2.7)+.093*Math.pow(Math.max(0,Math.sin(3.6*t)),18));
    this.ears.scale.y = 1 - .94 * curl;
    for (const { side, hip, knee, ankle, arm, elbow, hem, sail } of this.limbs) {
      const step = side * Math.sin(stride), tuck = Math.max(0, -side * Math.cos(stride));
      const reach = step * .77 + side * .23;
      hip.position.set(side * (.154 + .055 * fold), hipY, hipZ);

      // Solve the sagittal two-link chain for the stance foot. The same
      // 32/30 cm segments support a flat sole in a walk, squat or landing.
      const pull = vault * (side > 0 ? 1 : -.3);
      const strideZ = lerp(run * (.33 * step + .19 * tuck), .17 + .055 * side + run * .30 * step, fold);
      const advance = lerp(strideZ + .076*side*rest, .30 + .09 * pull, climb);
      const lift = lerp(run * tuck * (.27 - .12 * fold), .21 + .16 * reach + .14 * pull, climb);
      const rise = hipY - SOLE - lift;
      const cosBend = (rise * rise + advance * advance - THIGH ** 2 - SHIN ** 2) / (2 * THIGH * SHIN);
      const bend = Math.acos(clamp(cosBend, -1, 1));
      const swing = Math.atan2(advance, rise) + Math.atan2(SHIN * Math.sin(bend), THIGH + SHIN * Math.cos(bend));
      const strideWeight = Math.max(0, 1 - jump - flight);
      const thigh = swing * strideWeight +
        jump * (.45 + side * .35) + ride * (.56 + side * .46) - glide * .316;
      const shin = -bend * strideWeight - .67 * jump - .416 * glide - ride * (.93 + side * .186);
      hip.rotation.x = lerp(thigh, 1.53 + .13 * side, curl);
      hip.rotation.z = .25 * this.shimmy * reach + side*.063*rest;
      knee.rotation.x = lerp(shin, -2.32 + .14 * side, curl);
      ankle.rotation.z = -side*.063*rest;
      ankle.rotation.y = -side*.128*rest;
      ankle.rotation.x = lerp((bend - swing) * strideWeight + .36 * run * tuck, .26, curl);

      // Hands reach alternately over the opposite knee. Pull both palms
      // down as the hips rise past the lip, then tuck for the shoulder roll.
      const wave = -(side < 0 ? .72 : .31) * run * step + .42 * jump + .34 * chargeRatio;
      arm.position.z = climb * (.058 - .103 * reach * reach);
      arm.rotation.z = side * (.119 + 1.17 * glide + .33 * ride + .20 * fold) - .27 * this.shimmy * reach;
      arm.rotation.x = lerp(lerp(wave + 1.18 * fold, 1.53 - .97 * reach - 1.36 * vault, climb), 2.14, curl);
      elbow.rotation.x = lerp(lerp(.27 + run * .37 + (side > 0 ? .53 : .16)
        + .43 * chargeRatio - glide * .31, 1.32 + .81 * reach, climb), 1.36, curl);
      hem.rotation.set(lerp(-.23 - .48*run - .68*flight + .084*Math.sin(t*6+side), .49, fold),
        side*.25, side*(.076+.034*Math.sin(t*4)) + .034*Math.sin(t*2.4));
      hem.scale.y = 1-.34*fold-.39*curl;
      sail.visible = glide > .025 && state !== 'rolling';
      sail.scale.x = Math.max(.001, glide);
      sail.rotation.z = side * (-.167 + .092 * Math.sin(t * 3.8) - .8 * (1 - glide));
    }

    if (roll > 0) {
      // Rotate about the tucked shoulder rather than the soles. The support
      // point moves from the boots to the shoulder pack and back again.
      this.pivot.set(0, .55, -.1).applyQuaternion(this.root.quaternion);
      this.root.position.z = -.1 - this.pivot.z;
      this.root.updateWorldMatrix(true, true);
      this.supportY = Infinity;
      this.root.traverseVisible(this.measureSupport);
      this.root.position.y = group.position.y - this.supportY;
    }
    const heading = this.root.rotation.y + group.rotation.y;
    // Project the meadow's +X/-Z prevailing wind onto the operator's right axis.
    const { x, z } = this.player.position;
    const gust = Math.sin(.28 * x - .39 * z - 2.4 * t + .72 * Math.sin(.42 * x + .2 * z));
    const wind = (.8 * Math.cos(heading) + .6 * Math.sin(heading)) * (.34 + .66 * THREE.MathUtils.smoothstep(gust, -.5, .93));
    this.scarf(t, wind, clamp(.16 + speed * .072 + flight * .6 - v.y * .028, 0, 1.12), fold, curl);
    if (this.crystal) {
      this.crystal.emissiveIntensity = 1.26 + .12 * Math.sin(t * 3.25) + chargeRatio * 2.35;
    }
    if (this.staff) {
      const hand = this.limbs[1].elbow;
      this.grip.set(0, -.28, 0);
      hand.localToWorld(this.grip);
      group.worldToLocal(this.grip);
      const stow = Math.max(climb, curl);
      this.staff.scale.setScalar(lerp(1 - .51 * crouch - .34 * climb, .001, curl));
      this.holster.set(.05, .35, .515);
      this.torso.localToWorld(this.holster);
      group.worldToLocal(this.holster);
      this.staff.position.copy(this.grip).lerp(this.holster, stow).multiplyScalar(1 - ride);
      this.staff.position.y += ride * .126;
      // The controller supplies the next local swing or horizontal skimmer pose.
      this.staffRotation.slerp(this.staff.quaternion, 1 - Math.exp(-22 * dt));
      this.staff.quaternion.copy(this.staffRotation).slerp(this.sling, stow);
      this.staff.rotateOnWorldAxis(THREE.Object3D.DEFAULT_UP, this.root.rotation.y);
      // Slide the shaft in the palm as the arm swings past the hip to keep its
      // lower tip above the sole plane. A horizontal skimmer skips the offset.
      const axisY = this.grip.copy(THREE.Object3D.DEFAULT_UP).applyQuaternion(this.staff.quaternion).y;
      if (axisY > .1) this.staff.translateY(Math.max(0, 1.1 * this.staff.scale.y + (.046 - this.staff.position.y) / axisY));
    }
  }

  private measureSupport = (mesh: THREE.Object3D): void => {
    if (!(mesh instanceof THREE.Mesh) || mesh.geometry.attributes.position.usage === THREE.DynamicDrawUsage) return;
    const p = mesh.geometry.attributes.position.array, m = mesh.matrixWorld.elements;
    for (let i = 0; i < p.length; i += 3) {
      this.supportY = Math.min(this.supportY, m[1] * p[i] + m[5] * p[i + 1] + m[9] * p[i + 2] + m[13]);
    }
  };
}
