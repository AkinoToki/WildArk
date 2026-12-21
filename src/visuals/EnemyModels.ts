import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { EnemyKind, EnemyAction } from '../combat/EnemyAI';
import { cargoPaint, Finish, PaintedParts } from './CargoCase';
import { GuardRig } from './GuardRig';
import { SlugRig } from './SlugRig';
import { reflectInLake } from './LakeReflection';

const ink = 0x172030, slate = 0x3b5162, rim = 0x88999a, ivory = 0xf8efd5;
const amber = 0xffb121, coral = 0xf65234, red = 0x9a302e;
const { smoothstep } = THREE.MathUtils;

// Bake the enamel, inset seams and registration marks into one draw per joint.
function shell() {
  const p = new PaintedParts();
  const oval = (w: number, h: number, d: number) =>
    new THREE.SphereGeometry(1, 12, 7).scale(w, h, d);
  p.add(oval(.46, .25, .59), [0,.34,-.08], ink);
  // Interlocking dorsal plates and a low, dark inset face.
  for (const [z, w, y] of [[-.40,.36,.42],[-.15,.445,.49],[.12,.48,.52]]) {
    p.add(oval(w,.25,.28), [0,y,z], red, 0, Finish.Enamel);
    p.add(oval(w*.99,.236,.265), [0,y+.039,z-.009], coral, 0, Finish.Enamel);
  }
  p.bevel([.82,.40,.42], [0,.411,.398], ink, .14);
  p.bevel([.77,.095,.33], [0,.565,.449], ivory,.044,Finish.Enamel);
  for (const side of [-1,1]) {
    p.box([.204,.066,.027], [side*.17,.428,.61], amber, side*.29);
    p.box([.10,.035,.03], [side*.152,.416,.613], ivory, side*.29);
    p.add(new THREE.ConeGeometry(.101,.292,5).rotateX(2.6),[side*.263,.252,.55],ivory,-side*.44);
    p.add(oval(.117,.173,.198), [side*.413,.405,.28], coral, 0, Finish.Enamel);
    p.turn = side*Math.PI/2;
    p.add(new THREE.CylinderGeometry(.077,.077,.025,8).rotateX(Math.PI/2),[-side*.28,.407,.523],ink);
    p.box([.095,.035,.014], [-side*.28,.407,.538], amber, side*.48);
    p.turn = 0;
  }
  // Crystals curve toward the tail, so the front view reads as a three-pronged crest.
  const base = new THREE.Color(0xff5521), tip = new THREE.Color(0xffed95), gradient = new THREE.Color();
  for (const side of [-1,0,1]) {
    const x = .205*side, y = side ? .685 : .782;
    const tilt = -.50*side;
    p.add(new THREE.CylinderGeometry(.105,.124,.211,5).rotateX(-.36),[x,y,-.14],ink,tilt);
    p.add(new THREE.ConeGeometry(.107,.212,5).rotateX(-.36),
      [x+.058*side,y+.148,-.20], (_x,h) => gradient.lerpColors(base,tip,smoothstep(h,y+.055,y+.24)),tilt);
  }
  return p.merge();
}

function legs() {
  const p = new PaintedParts();
  // Each set forms one supporting tripod; the other set is rotated 180 degrees.
  for (const [side,z] of [[1,-.33],[-1,0],[1,.33]]) {
    p.add(new THREE.CylinderGeometry(.095,.065,.29,6),[side*.453,.158,z],slate,side*.56);
    p.cylinder(.071,.244,[side*.356,.269,z],ink,side*1.26);
    p.bevel([.16,.112,.217],[side*.521,.056,z],ink,.042);
    p.bevel([.18,.145,.214],[side*.47,.24,z],ivory,.053,Finish.Enamel);
  }
  return p.merge();
}

function armour() {
  const p = new PaintedParts();
  p.bevel([.72,.37,.48], [0,.813,0], ink,.082);
  p.bevel([.84,.56,.62], [0,1.185,0], slate,.102);
  p.bevel([.70,.26,.12], [0,1.255,.302], ivory,.053,Finish.Enamel);
  p.bevel([.255,.145,.031], [0,1.235,.364],ink,.012);
  for (const x of [-.064,0,.064]) p.box([.032,.08,.012],[x,1.235,.38],amber,-.43);
  p.bevel([.61,.61,.315], [0,1.13,-.33],ink,.063);
  p.bevel([.47,.345,.043], [0,1.19,-.49],amber,.021,Finish.Enamel);
  for (const y of [1.105,1.19,1.275]) p.box([.324,.033,.014],[0,y,-.52],ink);
  // Narrow slit under a low ivory brow, with the warm lens set in shadow.
  p.cylinder(.295,.156,[0,1.46,0],ink);
  p.bevel([.61,.466,.50],[0,1.695,.021],ink,.109);
  p.bevel([.68,.224,.61],[0,1.888,.03],ivory,.089,Finish.Enamel);
  p.bevel([.59,.055,.235],[0,1.786,.265],amber,.023);
  p.bevel([.469,.074,.091],[0,1.692,.276],coral,.031);
  p.box([.34,.027,.012],[0,1.698,.324],ivory);
  p.bevel([.235,.146,.099],[0,1.543,.239],slate,.027);
  for (const side of [-1,1]) {
    p.bevel([.32,.36,.596],[side*.52,1.333,.014],amber,.075,Finish.Enamel);
    p.bevel([.266,.107,.437],[side*.539,1.493,-.018],ivory,.043,Finish.Enamel);
    p.bevel([.181,.285,.46],[side*.337,.799,-.009],slate,.042);
    p.turn = side*Math.PI/2;
    p.add(new THREE.CylinderGeometry(.123,.123,.107,10).rotateX(Math.PI/2),[0,1.676,.31],slate);
    p.add(new THREE.CylinderGeometry(.07,.07,.017,8).rotateX(Math.PI/2),[0,1.676,.366],rim);
    p.box([.255,.08,.019],[0,1.323,.682],ink);
    p.turn = 0;
  }
  p.bevel([.271,.418,.398],[.509,1.086,.084],slate,.052);
  return p.merge();
}

function boot() {
  const p = new PaintedParts();
  p.bevel([.245,.471,.286],[0,.592,-.024],ink,.059);
  p.bevel([.302,.316,.35],[0,.336,-.023],slate,.038);
  p.bevel([.29,.228,.105],[0,.448,.156],ivory,.048,Finish.Enamel);
  p.bevel([.36,.21,.495],[0,.105,.065],ink,.038);
  p.bevel([.33,.094,.222],[0,.177,.184],rim,.03);
  return p.merge();
}

function bulwark() {
  const p = new PaintedParts();
  const polygon = new THREE.Shape();
  polygon.moveTo(-.36,.645);
  polygon.lineTo(.36,.645); polygon.lineTo(.51,.49);
  polygon.lineTo(.51,-.372); polygon.lineTo(.32,-.589);
  polygon.lineTo(0,-.678); polygon.lineTo(-.32,-.589);
  polygon.lineTo(-.51,-.372); polygon.lineTo(-.51,.49);
  polygon.closePath();
  for (const [scale, z, depth, tint] of [[1,0,.126,ink],[.935,.13,.037,ivory],[.82,.172,.022,slate]]) {
    const plate = new THREE.ExtrudeGeometry(polygon,{depth,bevelThickness:.012,bevelSize:.011,bevelSegments:1});
    p.add(plate.scale(scale,scale,1), [0,0,z],tint,0,Finish.Enamel);
  }
  p.bevel([.57,.14,.053],[0,.346,.212],ink,.023);
  p.box([.383,.046,.011],[0,.35,.244],0x95f5ff);
  for (const side of [-1,1]) {
    p.bevel([.113,.739,.087],[side*.431,.002,.18],amber,.033);
    for (const y of [-.257,.271]) {
      p.add(new THREE.CylinderGeometry(.031,.031,.026,6).rotateX(Math.PI/2),[side*.43,y,.232],ink);
    }
    for (const y of [.036,-.185]) p.box([.36,.123,.016],[side*.146,y,.217],amber,side*.53);
  }
  return p.merge();
}

function arm() {
  const p = new PaintedParts();
  p.add(new THREE.CylinderGeometry(.134,.146,.50,7).rotateX(-.74), [0,-.193,.18],slate);
  p.bevel([.265,.252,.245],[0,-.40,.39],ink,.045);
  return p.merge();
}

function hammer() {
  const p = new PaintedParts();
  p.cylinder(.061,.862,[0,.217,0],rim);
  p.cylinder(.086,.089,[0,-.21,0],amber);
  p.bevel([.339,.291,.514],[0,.72,0],slate,.063);
  for (const sign of [-1,1]) {
    p.bevel([.387,.349,.096],[0,.72,sign*.224],amber,.037,Finish.Enamel);
    p.bevel([.336,.304,.06],[0,.72,sign*.289],ink,.029);
    p.box([.017,.174,.077],[sign*.173,.721,0],ivory,.41);
  }
  return p.merge();
}

function arc() {
  const pieces = [];
  for (let i=0; i<4; i++) {
    const a = i*Math.PI/2;
    pieces.push(new THREE.RingGeometry(.923,1,12,1,a+.13,Math.PI/2-.26));
    pieces.push(new THREE.PlaneGeometry(.238,.067).translate(.91,0,0).rotateZ(a));
  }
  return mergeGeometries(pieces)!;
}

let bug: ReturnType<typeof slugParts> | undefined;
let heavy: ReturnType<typeof guardParts> | undefined;
let warningArc: THREE.BufferGeometry | undefined;
function slugParts() { return { kind: 'slug' as const, body: shell(), feet: legs() }; }
function guardParts() { return { kind: 'guard' as const, body: armour(), feet: boot(), shield: bulwark(), arm: arm(), hammer: hammer() }; }

/** Feet at y=0, forward +Z. Only child poses change. The rigid body owns the world transform. */
export class EnemyModel {
  readonly root = new THREE.Group();
  private paint = cargoPaint();
  private body: THREE.Mesh;
  private slug?: SlugRig;
  private warden?: GuardRig;
  private readonly stance = {pace:0,crouch:0,slam:0,open:0};
  private readonly feet: THREE.Mesh[];
  private readonly warning = new THREE.Mesh(warningArc ??= arc(), new THREE.MeshBasicMaterial({
    color: 0xff2424, side: THREE.DoubleSide, toneMapped: false, transparent: true, depthWrite: false,
    forceSinglePass: true,
  }));
  private readonly guard?: {shield: THREE.Mesh; arm: THREE.Mesh; hammer: THREE.Mesh};
  private stride = 0;
  private time = 0;

  constructor(kind: EnemyKind) {
    const parts = kind === 'slug' ? (bug ??= slugParts()) : (heavy ??= guardParts());
    const mesh = (geometry: THREE.BufferGeometry, name: string) => {
      const node = new THREE.Mesh(geometry, this.paint);
      node.name = name;
      node.castShadow = node.receiveShadow = true;
      return node;
    };
    this.root.name = kind;
    this.body = mesh(parts.body, 'body');
    this.feet = [mesh(parts.feet,'left'), mesh(parts.feet,'right')];
    this.root.add(this.body,...this.feet);
    if (parts.kind === 'guard') {
      const shield = mesh(parts.shield,'shield'), hand = mesh(parts.arm,'arm'), tool = mesh(parts.hammer,'hammer');
      this.guard = {shield,arm:hand,hammer:tool};
      this.body.add(shield, hand);
      hand.position.set(-.552,1.26,0);
      hand.add(tool);
      tool.position.set(0,-.40,.39);
    } else this.feet[1].rotation.y = Math.PI;
    reflectInLake(this.root);
    this.warning.name = 'warning';
    this.warning.renderOrder = 3;
    this.root.add(this.warning);
    this.reset();
  }

  installSlug(rig: SlugRig) {
    if (this.guard || this.slug) return;
    this.root.remove(this.body,...this.feet);
    this.feet.length = 0;
    this.slug = rig;
    this.body = rig.body;
    const paint = rig.body.material;
    paint.color.copy(this.paint.color);
    paint.emissive.copy(this.paint.emissive);
    this.paint.dispose();
    this.paint = paint;
    reflectInLake(this.body);
    this.root.add(this.body);
  }

  installGuard(scene: THREE.Group) {
    if (!this.guard || this.warden) return;
    const rig = new GuardRig(scene,this.guard.hammer);
    this.root.remove(this.body,...this.feet);
    this.feet.length = 0;
    this.warden = rig;
    this.body = rig.body;
    reflectInLake(rig.root);
    this.root.add(rig.root);
    this.poseGuard();
  }

  private poseGuard() {
    const { pace, crouch, slam, open } = this.stance;
    this.warden!.pose(this.stride,pace,this.time,crouch,slam,open,this.paint);
    this.warning.position.set(0,1.31,1.16);
  }

  reset() {
    this.stride = this.time = 0;
    this.stance.pace = this.stance.open = 0;
    this.paint.color.setHex(0xffffff);
    this.update(0, 'patrol', 0, 0, false, true);
  }

  update(dt: number, action: EnemyAction, progress: number, speed: number, controlled: boolean, shieldUp: boolean,
    locked = true) {
    const t = THREE.MathUtils.clamp(progress,0,1);
    const charge = !controlled && action === 'telegraph';
    const moving = !controlled && (action === 'chase' || action === 'patrol');
    const pace = moving ? Math.min(1, speed * 1.5) : 0;
    if (!controlled) this.time += dt;
    const guard = this.guard;
    if (moving) this.stride += dt * speed * (guard ? 6.2 : 12);
    const step = Math.sin(this.stride) * pace;
    const wind = charge ? smoothstep(t,0,.68) : 0;
    const slam = charge && guard ? smoothstep(t,.70,1) : !controlled && action === 'strike' ? 1 :
      !controlled && action === 'recover' ? 1 - smoothstep(t,0,.76) : 0;
    const crouch = wind * (1-slam);
    const bob = Math.sin(this.time*3)*.012 + Math.abs(step)*.032;
    this.warning.visible = charge;
    this.paint.emissive.setRGB(charge ? .31*t : 0,0,0);
    if (charge) {
      this.warning.rotation.z = this.time*3 + t*2;
      this.warning.material.opacity = .9 + .1 * Math.sin(t*28);
      this.warning.material.color.setRGB(2,.012+.12*t**6,.015);
    }

    if (guard) {
      this.warning.scale.setScalar(charge ? .45 + .185*t : 0);
      // Keep a late swap on the current pose. Ease the feet into stops and
      // bring the shield back over the chest after a broken defence.
      this.stance.pace = controlled ? 0 : this.stance.pace +
        THREE.MathUtils.clamp(pace-this.stance.pace,-12*dt,12*dt);
      this.stance.crouch = crouch;
      this.stance.slam = slam;
      this.stance.open = shieldUp && !controlled ?
        Math.max(smoothstep(slam,.28,1),this.stance.open-7.5*dt) : 1;
      if (this.warden) return this.poseGuard();
      this.body.position.y = bob + .033*crouch - .075*slam;
      guard.shield.position.set(shieldUp ? .147 : .61,shieldUp ? .92 : .81,shieldUp ? .389 : .07);
      guard.shield.rotation.y = shieldUp ? .06 : 1.13;
      guard.arm.rotation.x = -.07 - 1.85*crouch + .53*slam;
      // The wrist counter-rotates until the moving head meets the ground at strike onset.
      guard.hammer.rotation.x = -.5*crouch + 2*slam - guard.arm.rotation.x;
      this.warning.position.set(0,1.358,.691);
    } else {
      this.warning.position.set(0,charge ? 1.21 : .474,.42);
      this.warning.scale.setScalar(charge ? (locked ? .408-.14*t : .51-.13*t) : 0);
      if (charge) {
        this.warning.rotation.z=locked ? 0 : this.time*4;
        this.warning.material.color.setRGB(1,locked ? .021+.40*t**9 : .42,.026);
        this.paint.emissive.setRGB(locked ? .29+.25*t : .18,locked ? .024 : .08,.005);
      }
      if (this.slug) {
        this.slug.pose(controlled ? 'stopped' : action,t,this.stride,this.time,pace,crouch);
        return;
      }
      this.body.position.set(0,bob + .132*slam,-.074*crouch + .089*slam);
      this.body.scale.set(1+.085*crouch,1-.27*crouch-.09*slam,1-.11*crouch+.18*slam);
    }
    for (let i=0; i<2; i++) {
      const phase = i === 0 ? 1 : -1;
      this.feet[i].position.set(guard ? .224*phase : 0, Math.max(0,phase*step)*(guard ? .097 : .071),
        phase * Math.cos(this.stride)*pace*(guard ? .163 : .087));
      if (!guard) {
        this.feet[i].position.y += .104*slam;
        this.feet[i].position.z += .034*slam;
        this.feet[i].scale.x = 1 - .1*slam;
      }
    }
  }
}
