import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PlayerController } from '../player/PlayerController';

const INK = 0x18181b, NAVY = 0x283449, STEEL = 0x51637d;
const IVORY = 0xe7ecf2, GOLD = 0xfacc15, CYAN = 0x0ea5e9;
const { damp, clamp } = THREE.MathUtils;

// Bake each articulated section, including all its trim, into one vertex-coloured mesh.
class Section {
  private parts: THREE.BufferGeometry[] = [];

  add(geometry: THREE.BufferGeometry, tint: number, x: number, y: number, z: number, tilt = 0): void {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.rotateZ(tilt).translate(x, y, z);
    const count = g.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    const color = new THREE.Color(tint);
    for (let i = 0; i < count; ++i) color.toArray(colors, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.parts.push(g);
  }

  box(tint: number, w: number, h: number, d: number, x: number, y: number, z: number, r = 0, tilt = 0): void {
    const shape = r ? new RoundedBoxGeometry(w, h, d, 1, r) : new THREE.BoxGeometry(w, h, d);
    this.add(shape, tint, x, y, z, tilt);
  }

  mount(parent: THREE.Object3D, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
    const mesh = new THREE.Mesh(mergeGeometries(this.parts), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
}

function makeLimbs(root: THREE.Group, torso: THREE.Mesh, mat: THREE.Material, side: number) {
  const thigh = new Section();
  thigh.box(NAVY, .245, .37, .29, 0, -.14, 0, .05);
  thigh.box(INK, .26, .05, .31, 0, -.16, 0);
  thigh.box(STEEL, .055, .15, .15, .13 * side, -.155, -.04, .018);
  const hip = thigh.mount(root, mat, side * .154, .78, 0);
  const leg = new Section();
  leg.box(INK, .215, .35, .25, 0, -.145, 0, .035);
  leg.box(STEEL, .18, .15, .08, 0, -.025, -.129, .025);
  leg.box(GOLD, .226, .034, .264, 0, -.19, 0);
  leg.box(IVORY, .26, .18, .37, 0, -.344, -.049, .042);
  leg.box(INK, .27, .055, .38, 0, -.431, -.049);
  const knee = leg.mount(hip, mat, 0, -.32, 0);

  const sleeve = new Section();
  sleeve.box(NAVY, .204, .332, .27, 0, -.135, 0, .042);
  sleeve.box(IVORY, .224, .133, .29, 0, -.051, 0, .038);
  sleeve.box(CYAN, .21, .053, .28, 0, -.168, 0);
  const arm = sleeve.mount(torso, mat, side * .394, .538, 0);
  const glove = new Section();
  glove.box(INK, .18, .34, .212, 0, -.16, 0, .045);
  glove.box(IVORY, .2, .144, .22, 0, -.115, 0, .024);
  glove.box(GOLD, .195, .042, .214, 0, -.21, 0);
  const elbow = glove.mount(arm, mat, 0, -.292, 0);

  const flap = new Section();
  flap.box(NAVY, .312, .388, .045, 0, -.19, 0, .014);
  flap.box(IVORY, .30, .045, .049, 0, -.33, 0);
  flap.box(side < 0 ? CYAN : GOLD, .046, .187, .052, side * .092, -.25, 0);
  const hem = flap.mount(torso, mat, side * .164, .075, .192);

  const wing = new Section();
  for (let i = 0; i < 3; ++i) {
    const length = 1.68 - .31 * i;
    const shape = new THREE.BoxGeometry(length, .042, .25);
    shape.rotateY(-side * (.16 + .095 * i));
    wing.add(shape, i === 1 ? 0x75e9fa : CYAN, side * length * .48, 0, .21 * i + .122);
  }
  wing.add(new THREE.BoxGeometry(1.77, .09, .1).rotateY(-side * .16), INK, side * .845, .015, -.01);
  wing.box(GOLD, .115, .115, .307, side * 1.58, .015, .187);
  const sail = wing.mount(torso, mat, side * .148, .595, .386);
  return { side, hip, knee, arm, elbow, hem, sail };
}

function makeTorso(parent: THREE.Group, mat: THREE.Material) {
  const jacket = new Section();
  jacket.box(NAVY, .635, .705, .408, 0, .276, 0, .085);
  jacket.box(INK, .683, .115, .43, 0, .073, 0, .032);
  jacket.box(IVORY, .664, .173, .435, 0, .474, 0, .048);
  jacket.box(GOLD, .078, .112, .042, 0, .086, -.226);
  jacket.box(IVORY, .699, .197, .496, 0, .63, 0, .088, .065);
  jacket.box(CYAN, .675, .048, .495, 0, .595, 0, .02, -.085);
  // Hard-shell field pack with enamel chevron, latches and twin sample canisters.
  jacket.box(INK, .47, .516, .24, 0, .305, .267, .055);
  jacket.box(IVORY, .389, .377, .159, 0, .331, .337, .039);
  jacket.box(NAVY, .324, .252, .04, 0, .319, .414, .013);
  for (const s of [-1, 1]) {
    jacket.box(IVORY, .064, .179, .021, s * .049, .327, .432, 0, .55 * s);
    jacket.box(STEEL, .09, .407, .154, .256 * s, .289, .254, .036);
    jacket.box(CYAN, .096, .12, .156, .256 * s, .292, .26);
    jacket.box(GOLD, .058, .048, .04, s * .131, .152, .416);
  }
  const torso = jacket.mount(parent, mat, 0, .78);
  const hood = new Section();
  hood.box(0xffdec1, .516, .415, .454, 0, .195, -.034, .097);
  hood.box(INK, .606, .499, .476, 0, .277, .077, .127);
  hood.box(NAVY, .618, .301, .553, 0, .395, -.015, .115);
  hood.box(INK, .547, .127, .095, 0, .193, -.236, .039);
  hood.box(CYAN, .46, .041, .02, 0, .199, -.284);
  for (const s of [-1, 1]) {
    hood.add(new THREE.ConeGeometry(.139, .333, 4), NAVY, s * .231, .605, .042, -s * .34);
    hood.add(new THREE.ConeGeometry(.083, .182, 4), STEEL, s * .235, .601, .099, -s * .34);
    hood.box(STEEL, .087, .214, .179, s * .301, .201, 0, .032);
    hood.box(GOLD, .068, .065, .161, s * .324, .218, 0);
    for (let i = 0; i < 3; ++i) {
      const lock = new THREE.ConeGeometry(.108, .302 + .059 * i, 5).rotateX(Math.PI);
      hood.add(lock, i % 2 ? INK : NAVY, s * (.057 + .092 * i), .167, .252 - i * .019, -s * .188);
    }
  }
  // Rear visor telemetry stays visible from the over-the-shoulder camera.
  hood.box(STEEL, .483, .086, .08, 0, .291, .304, .028);
  hood.box(CYAN, .304, .042, .026, 0, .291, .345);
  return { torso, head: hood.mount(torso, mat, 0, .674, 0) };
}

// A short strip with fixed segment lengths. Each free segment follows the one ahead
// of it, so a gust passes down the scarf without stretching its tip.
function makeScarf(parent: THREE.Object3D) {
  const strip = new THREE.PlaneGeometry(.146, 1, 1, 12);
  const positions = strip.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(positions.count * 3);
  for (let i = 0; i < positions.count; ++i) {
    new THREE.Color(i >= 22 ? GOLD : i >= 20 ? INK : IVORY).toArray(colors, i * 3);
  }
  strip.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  positions.setUsage(THREE.DynamicDrawUsage);
  const scarf = new THREE.Mesh(strip, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  scarf.position.set(-.237, .649, .208);
  scarf.frustumCulled = false;
  parent.add(scarf);
  const p = new THREE.Vector3(), dir = new THREE.Vector3();
  return (time: number, wind: number, lift: number) => {
    p.set(0, 0, 0);
    for (let i = 0; i <= 12; ++i) {
      const t = i / 12, wave = Math.sin(7 * time - t * 6);
      const roll = .046 * Math.sin(t * 4 - time * 4);
      positions.setXYZ(i * 2, p.x - .074, p.y - roll, p.z);
      positions.setXYZ(i * 2 + 1, p.x + .074, p.y + roll, p.z);
      dir.set(-.28 * (1 - t) + t * (.81 * wind + .165 * wave), -.03 + t * (lift - .96 + .32 * wave), 1 - .56 * t * (1 - lift));
      p.addScaledVector(dir.normalize(), .085);
    }
    positions.needsUpdate = true;
    strip.computeVertexNormals();
  };
}

/** A visual adapter for the controller's public scene group. No changes to physics,
 * camera, casting or locomotion. Preserve the phase crystal and controller swing. */
export class OperatorRig {
  private root = new THREE.Group();
  private torso: THREE.Mesh;
  private head: THREE.Mesh;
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
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .68 });
    player.group.add(this.root);
    const { torso, head } = makeTorso(this.root, mat);
    this.torso = torso;
    this.head = head;
    this.limbs = [-1, 1].map(s => makeLimbs(this.root, torso, mat, s));
    this.scarf = makeScarf(torso);
    this.update(0);
  }

  update(dt: number): void {
    const { locomotion: state, velocity: v, chargeRatio, group, yaw } = this.player;
    const speed = Math.hypot(v.x, v.z);
    const t = this.clock += dt;
    this.stride += dt * Math.min(16, (state === 'climbing' ? Math.abs(v.y) : speed) * 1.56);
    this.run = damp(this.run, state === 'grounded' ? Math.min(1, speed / 9) : 0, 13, dt);
    this.jump = damp(this.jump, +(state === 'airborne'), 14, dt);
    this.glide = damp(this.glide, +(state === 'gliding'), 11, dt);
    this.ride = damp(this.ride, +(state === 'riding'), 11, dt);
    this.climb = damp(this.climb, +(state === 'climbing'), 13, dt);

    const { stride, run, glide, jump, ride, climb } = this;
    const bob = .011 * Math.sin(3.5 * t) + .052 * run * Math.abs(Math.cos(stride));
    const flight = glide + ride;
    const turn = yaw - group.rotation.y;
    const offset = Math.atan2(Math.sin(turn), Math.cos(turn));
    this.root.rotation.y = offset * ride;
    this.torso.position.y = .78 + bob - .075 * ride;
    this.torso.rotation.set(-.19 * run - .32 * flight - .13 * jump - .42 * +(state === 'dodging'),
      .105 * Math.sin(stride) * run, .044 * run * Math.cos(stride));
    this.head.rotation.x = -.54 * this.torso.rotation.x + .02 * Math.cos(t * 2);
    for (const { side, hip, knee, arm, elbow, hem, sail } of this.limbs) {
      const step = side * Math.sin(stride), tuck = Math.max(0, -side * Math.cos(stride));
      hip.rotation.x = run * (.74 * step + .28 * tuck) + climb * (.623 * step + .62) +
        jump * (.45 + side * .35) + ride * (.56 + side * .46) - glide * .316;
      knee.rotation.x = -run * (.1 + tuck) - .67 * jump - .416 * glide - ride * (.93 + side * .186) - climb * (1 + .5 * step);
      arm.rotation.z = side * (.119 + 1.17 * glide + .33 * ride);
      arm.rotation.x = -(side < 0 ? .72 : .31) * run * step + .42 * jump + climb * (2.1 - .54 * step) + .34 * chargeRatio;
      elbow.rotation.x = .27 + run * .37 + (side > 0 ? .53 : .16) + .43 * chargeRatio - glide * .31;
      hem.rotation.set(-.36 - .48 * run - .7 * flight + .117 * Math.sin(t * 8 + side), 0, side * .082);
      sail.visible = glide > .025;
      sail.scale.x = Math.max(.001, glide);
      sail.rotation.z = side * (-.167 + .092 * Math.sin(t * 3.8) - .8 * (1 - glide));
    }
    const heading = this.root.rotation.y + group.rotation.y;
    // Project the meadow's +X/-Z prevailing wind onto the operator's right axis.
    const { x, z } = this.player.position;
    const gust = Math.sin(.28 * x - .39 * z - 2.4 * t + .72 * Math.sin(.42 * x + .2 * z));
    const wind = (.8 * Math.cos(heading) + .6 * Math.sin(heading)) * (.34 + .66 * THREE.MathUtils.smoothstep(gust, -.5, .93));
    this.scarf(t, wind, clamp(.16 + speed * .072 + flight * .6 - v.y * .028, 0, 1.12));
    if (this.crystal) {
      this.crystal.emissiveIntensity = 1.26 + .12 * Math.sin(t * 3.25) + chargeRatio * 2.35;
    }
    if (this.staff) {
      const hand = this.limbs[1].elbow;
      this.grip.set(0, -.28, 0);
      hand.localToWorld(this.grip);
      group.worldToLocal(this.grip);
      this.staff.position.copy(this.grip).multiplyScalar(1 - ride);
      this.staff.position.y += ride * .126;
      // The controller supplies the next local swing or horizontal skimmer pose.
      this.staffRotation.slerp(this.staff.quaternion, 1 - Math.exp(-22 * dt));
      this.staff.quaternion.copy(this.staffRotation);
      this.staff.rotateOnWorldAxis(THREE.Object3D.DEFAULT_UP, this.root.rotation.y);
      // Slide the shaft in the palm as the arm swings past the hip to keep its
      // lower tip above the sole plane. A horizontal skimmer skips the offset.
      const axisY = this.grip.copy(THREE.Object3D.DEFAULT_UP).applyQuaternion(this.staff.quaternion).y;
      if (axisY > .1) this.staff.translateY(Math.max(0, 1.1 + (.046 - this.staff.position.y) / axisY));
    }
  }
}
