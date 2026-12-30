import { projectPoint } from '../../world/WorldRegistry';
import { flightOrigin, flightPort, tileRegions } from './RegionalSites';
import * as T from 'three';
import type { PhysicsWorld } from '../../physics/PhysicsWorld';
import { cargoPaint, Finish, PaintedParts } from '../../visuals/CargoCase';
import {
  freightLimit, freightPosition, freightSlotLimit, freightTrips,
  type FreightPort, type FreightTrip,
} from '../sim/freight';
import type { HomesteadState } from '../sim/homestead';
import { TICK_MS, type Vec3Like } from '../sim/types';
import { campPorts } from '../sim/architecture';
import { PaintedBatch } from './PaintedBatch';

const navy = 0x172838, gunmetal = 0x42596a, silver = 0xb4c8c6;
const enamel = 0xffb609, ivory = 0xfff2cc, copper = 0xcd6333;
const cyan = 0x5ffff7, amber = 0xffcd3f;
const sides = [-1, 1];
const motorX = 1.08, motorZ = .74, rotorY = .19;
const hookY = -.255, suspension = 1.26, caseHeight = .58;
const stackLimit = 3;
const tau = 2 * Math.PI;
const up = new T.Vector3(0, 1, 0);

// +Z is the nose. The raised yellow cowl, recessed optical bar and a pair
// of running lights remain distinct from below a high cruising aircraft.
function airframe() {
  const hull = new PaintedParts(), lamps = new PaintedBatch();
  hull.bevel([.86, .36, 1.52], [0, 0, 0], navy, .105);
  hull.bevel([.74, .18, 1.21], [0, -.114, .045], ivory, .066, Finish.Enamel);
  hull.bevel([.82, .19, 1.26], [0, .146, .1], enamel, .067, Finish.Enamel);
  hull.bevel([.52, .093, .61], [0, .237, -.17], gunmetal, .026);
  for (let i = 0; i < 6; i++) {
    hull.box([.407, .019, .044], [0, .282, -.38 + i * .08], navy);
  }
  hull.bevel([.63, .24, .17], [0, -.016, .764], ivory, .053, Finish.Enamel);
  hull.bevel([.527, .153, .067], [0, -.016, .838], navy, .029);
  hull.bevel([.54, .24, .34], [0, .018, -.718], gunmetal, .04);
  hull.box([.41, .105, .032], [0, .021, -.894], navy);
  hull.cylinder(.135, .089, [0, -.214, 0], gunmetal);
  hull.cylinder(.11, .035, [0, hookY, 0], enamel);
  for (const side of sides) {
    hull.add(new T.CylinderGeometry(.061, .062, .032, 10).rotateX(Math.PI / 2),
      [side * .147, -.016, .872], gunmetal);
    lamps.add('round', cyan, side * .147, -.016, .89, .086, .016, .086, 0, Math.PI / 2);
    lamps.add('box', 0xff5839, side * .12, .021, -.914, .136, .067, .014);
    hull.bevel([.12, .18, .57], [side * .421, -.004, 0], enamel, .038, Finish.Enamel);
    hull.add(new T.BoxGeometry(.234, .01, .071).rotateY(side * .54),
      [side * .092, .244, .441], navy);
    // Insulated skids and two tense diagonal members beneath each motor arm.
    hull.bevel([.075, .067, 1.05], [side * .476, -.3, -.032], navy, .024);
    for (const end of sides) {
      const x = side * motorX, z = end * motorZ;
      hull.box([.04, .249, .081], [side * .412, -.215, end * .307], gunmetal, side * .57);
      hull.box([.083, .074, .125], [side * .476, -.3, end * .422], enamel);
      hull.turn = Math.atan2(x, z);
      hull.bevel([.183, .121, .953], [0, .026, .867], ivory, .04, Finish.Enamel);
      hull.box([.085, .018, .6], [0, .088, .759], navy);
      hull.bevel([.211, .143, .182], [0, .025, .58], enamel, .021, Finish.Enamel);
      hull.add(new T.BoxGeometry(.057, .047, .907).rotateX(-.143), [0, -.072, .842], gunmetal);
      hull.turn = 0;

      // Closed annular shrouds let the sky show through the moving blades.
      const rim = new T.LatheGeometry([
        new T.Vector2(.555, -.038), new T.Vector2(.58, -.06), new T.Vector2(.608, -.042),
        new T.Vector2(.608, .043), new T.Vector2(.559, .043), new T.Vector2(.555, -.038),
      ], 24);
      hull.add(rim, [x, rotorY, z], end > 0 ? enamel : ivory, 0, Finish.Enamel);
      for (let i = 0; i < 3; i++) {
        const angle = i * tau / 3;
        const strut = new T.BoxGeometry(.036, .036, .462).rotateX(-.076).rotateY(angle);
        hull.add(strut, [x + .346 * Math.sin(angle), .123, z + .346 * Math.cos(angle)], gunmetal);
      }
      hull.cylinder(.167, .202, [x, .043, z], navy);
      hull.cylinder(.178, .061, [x, .112, z], enamel);
      hull.cylinder(.126, .055, [x, -.068, z], gunmetal);
      hull.cylinder(.06, .063, [x, .154, z], copper);
      lamps.add('round', end > 0 ? cyan : amber, x, -.104, z, .166, .024, .166);
      lamps.add('box', end > 0 ? ivory : 0xff563e, x, rotorY, z + end * .605, .158, .049, .02);
    }
  }
  return { hull: hull.merge(), lamps: lamps.bake() };
}

function propeller() {
  const blade = new PaintedBatch();
  for (let i = 0; i < 3; i++) {
    const angle = i * tau / 3;
    const section = (r: number, length: number, width: number, color: number) =>
      blade.add('box', color, Math.sin(angle) * r, 0, Math.cos(angle) * r,
        width, .022, length, angle, 0, .16);
    section(.229, .368, .093, navy);
    section(.429, .032, .093, ivory);
    section(.485, .08, .083, enamel);
  }
  blade.add('round', gunmetal, 0, .018, 0, .192, .089, .192);
  blade.add('hex', ivory, 0, .072, 0, .132, .029, .132);
  return blade.bake();
}

function sling() {
  const rig = new PaintedBatch();
  for (const side of sides) for (const end of sides) {
    const x = side * .31, z = end * .263;
    rig.limb([0, 0, 0], [x, caseHeight - suspension, z], .021, gunmetal, 'hex');
    rig.add('box', copper, x, caseHeight - suspension, z, .076, .065, .068);
  }
  return rig.bake();
}

// Local origin is the base so a waiting load can be stacked on another one.
function parcel() {
  const pack = new PaintedParts();
  pack.bevel([.751, .446, .65], [0, .282, 0], enamel, .039, Finish.Enamel);
  pack.bevel([.793, .082, .695], [0, .041, 0], navy, .019);
  pack.bevel([.794, .087, .695], [0, caseHeight - .0435, 0], ivory, .019, Finish.Enamel);
  for (const side of sides) {
    pack.box([.076, .528, .684], [side * .23, .299, 0], navy);
    pack.box([.079, .023, .62], [side * .23, .578, 0], gunmetal);
    pack.turn = side > 0 ? 0 : Math.PI;
    pack.bevel([.303, .238, .034], [0, .291, .332], navy, .016);
    for (const wing of sides) {
      pack.box([.141, .044, .012], [wing * .052, .331, .351], ivory, -wing * .62);
      pack.box([.072, .083, .022], [wing * .23, .405, .343], silver);
    }
    pack.box([.052, .108, .012], [0, .278, .351], ivory);
    pack.turn = side * Math.PI / 2;
    pack.bevel([.305, .113, .041], [0, .389, .379], gunmetal, .017);
    pack.box([.217, .04, .017], [0, .384, .398], navy);
    for (const x of [-.082, 0, .082]) pack.box([.035, .098, .016], [x, .191, .378], ivory, -.39);
    pack.turn = 0;
  }
  return pack.merge();
}

/** A hollow diamond with a bright centre reads from every horizontal bearing. */
function beacon() {
  const mark = new PaintedBatch();
  for (const side of sides) for (const end of sides) {
    mark.limb([side * .18, 0, 0], [0, end * .225, 0], .033, 0xffffff, 'box');
    mark.limb([0, 0, side * .18], [0, end * .225, 0], .033, 0xffffff, 'box');
  }
  mark.add('bud', 0xffffff, 0, 0, 0, .143, .211, .143);
  return mark.bake();
}

function buildFleet(root: T.Group) {
  const paint = cargoPaint();
  const steel = new T.MeshStandardMaterial({ vertexColors: true, roughness: .64, metalness: .27 });
  const light = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  function batch(name: string, geometry: T.BufferGeometry, material: T.Material, capacity: number) {
    const mesh = new T.InstancedMesh(geometry, material, capacity);
    mesh.name = 'freight_' + name;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.receiveShadow = mesh.castShadow = material === paint;
    root.add(mesh);
    return mesh;
  }
  const { hull, lamps } = airframe();
  return {
    body: batch('body', hull, paint, freightLimit),
    lights: batch('lights', lamps, light, freightLimit),
    blades: batch('blades', propeller(), steel, 4 * freightLimit),
    cables: batch('cables', sling(), steel, freightLimit),
    cases: batch('cases', parcel(), paint, freightLimit + stackLimit * freightSlotLimit),
    marks: batch('marks', beacon(), light, freightLimit + freightSlotLimit),
  };
}

type Fleet = ReturnType<typeof buildFleet>;
interface Motion {
  progress: number;
  yaw: number;
  tilt: number;
  lift: number;
}

function pickupSpot(h: HomesteadState, port: FreightPort) {
  let yaw = 0;
  const at = new T.Vector3();
  if (port.id.startsWith('camp:')) {
    const camp = campPorts(h).find(p => 'camp:' + p.id === port.id);
    yaw = (camp?.at.turn ?? 0) * Math.PI / 2;
    // Tuck the stack beside the door on the cabin floor.
    at.set(.98, 0, .76).applyAxisAngle(up, yaw);
  } else if (port.id === 'depot') {
    at.set(.16, .016, 0);
  } else {
    at.set(-.94, .012, 1.12);
  }
  return { at: at.add(port.at), yaw, count: 0 };
}

/** Visuals only. No world bodies or per-aircraft lights enter the shared scene. */
export class FreightFlight {
  private readonly root = new T.Group();
  private readonly motion = new Map<number, Motion>();
  private readonly pickups = new Map<string, ReturnType<typeof pickupSpot>>();
  private readonly frame = new T.Object3D();
  private readonly part = new T.Object3D();
  private readonly color = new T.Color();
  private readonly first = new T.Vector3();
  private fleet?: Fleet;
  private home?: HomesteadState;
  private trips: FreightTrip[] = [];
  private time = 0;

  constructor(private readonly physics: PhysicsWorld) {
    this.root.name = 'recovery_freight';
    this.root.visible = false;
    physics.scene.add(this.root);
  }

  update(h: HomesteadState | undefined, dt: number, focus?: Vec3Like) {
    const orders = h?.freight?.orders;
    if (h !== this.home || (!orders?.length && this.trips.length)) {
      this.home = h;
      this.trips = [];
      this.motion.clear();
      this.pickups.clear();
      this.time = 0;
    }
    if (!h || !orders?.length) {
      if (this.root.visible && this.fleet) {
        for (const mesh of Object.values(this.fleet)) mesh.count = 0;
      }
      this.root.visible = false;
      return;
    }

    const region = this.physics.frame?.region;
    if (region) {
      flightOrigin(this.root,region);
      if (focus) focus = projectPoint(focus,region,'whitecove');
    }
    // Reuse the route snapshot between order changes.
    if (orders.length !== this.trips.length || orders.some((o, i) => {
      const t = this.trips[i];
      return o.id !== t.id || o.elapsed !== t.elapsed || o.deliveries !== t.deliveries ||
        o.duration !== t.duration || o.originId !== t.origin.id || o.contractId !== t.contract.id;
    })) {
      this.trips = freightTrips(h);
      this.pickups.clear();
      const tiles = region && tileRegions(h.tiles ?? []);
      for (const trip of this.trips) {
        if (tiles) {
          trip.origin = { ...trip.origin, at: flightPort(trip.origin, tiles) };
          trip.destination = { ...trip.destination, at: flightPort(trip.destination, tiles) };
          trip.position = freightPosition(trip.origin,trip.destination,trip.progress);
        }
        if (!trip.deliveries) continue;
        const id = trip.origin.id;
        const spot = this.pickups.get(id) ?? pickupSpot(h, trip.origin);
        spot.count = Math.min(stackLimit, spot.count + trip.deliveries);
        this.pickups.set(id, spot);
      }
      for (const id of this.motion.keys()) {
        if (!this.trips.some(t => t.id === id && !t.complete)) this.motion.delete(id);
      }
    }
    const fleet = this.fleet ??= buildFleet(this.root);
    this.root.visible = true;
    dt = T.MathUtils.clamp(dt, 0, .1);
    this.time += dt;
    for (const mesh of Object.values(fleet)) mesh.count = 0;
    for (const trip of this.trips) {
      if (!trip.complete) this.fly(fleet, trip, dt, focus);
    }
    for (const { at, count, yaw } of this.pickups.values()) {
      this.part.position.copy(at);
      this.part.rotation.set(0, yaw, 0);
      this.part.scale.setScalar(.8);
      for (let i = 0; i < count; i++) {
        this.part.updateMatrix();
        fleet.cases.setMatrixAt(fleet.cases.count++, this.part.matrix);
        this.part.position.y += .8 * caseHeight;
      }
      this.mark(fleet, this.part.position, .78, cyan);
    }
    for (const mesh of Object.values(fleet)) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }

  private fly(fleet: Fleet, trip: FreightTrip, dt: number, focus?: Vec3Like) {
    const { id, origin, destination, duration, progress } = trip;
    const phase = this.time * 2.7 + id;
    const previous = this.motion.get(id);
    // Fill the gaps between 100 ms ticks. Snap after a time skip or repeat.
    const gap = previous ? (progress - previous.progress) * duration : 0;
    const p = previous && gap > 0 && gap <= 2
      ? Math.min(progress, previous.progress + dt * 1000 / (TICK_MS * duration)) : progress;
    const at = p === progress ? trip.position : freightPosition(origin, destination, p);
    const a = freightPosition(origin, destination, Math.max(0, p - .5 / duration));
    const b = freightPosition(origin, destination, Math.min(1, p + .5 / duration));
    const speed = Math.hypot(b.x - a.x, b.z - a.z) * 1000 / TICK_MS;
    const route = Math.atan2(destination.at.x - origin.at.x, destination.at.z - origin.at.z);
    const heading = speed > .01 ? Math.atan2(b.x - a.x, b.z - a.z) : route + (p >= .5 ? Math.PI : 0);
    // Two simultaneous departures can share an entire path. Stagger their altitudes.
    const lift = fleet.body.count ? 2.45 * (1 - T.MathUtils.smoothstep(this.first.distanceTo(at), 3, 8)) : 0;
    const pose = previous && gap <= 2 ? previous : { progress: p, yaw: heading, tilt: 0, lift };
    const turn = Math.atan2(Math.sin(heading - pose.yaw), Math.cos(heading - pose.yaw));
    pose.yaw += T.MathUtils.damp(0, turn, 7, dt);
    pose.tilt = T.MathUtils.damp(pose.tilt, Math.min(.132, speed * .011), 5, dt);
    pose.lift = T.MathUtils.damp(pose.lift, lift, 5, dt);
    pose.progress = p;
    this.motion.set(id, pose);

    const { frame, part } = this;
    frame.position.copy(at);
    frame.position.y += .033 * Math.sin(phase) + pose.lift;
    if (!fleet.body.count) this.first.copy(frame.position);
    frame.rotation.set(pose.tilt + .012 * Math.cos(phase), pose.yaw, .022 * Math.sin(phase * .73), 'YXZ');
    frame.updateMatrix();
    fleet.body.setMatrixAt(fleet.body.count++, frame.matrix);
    fleet.lights.setMatrixAt(fleet.lights.count++, frame.matrix);
    part.scale.setScalar(1);
    for (const x of sides) for (const z of sides) {
      part.position.set(x * motorX, rotorY, z * motorZ);
      part.rotation.set(0, x * z * (this.time * 28 + id) + x, 0);
      part.updateMatrix();
      fleet.blades.setMatrixAt(fleet.blades.count++, part.matrix.premultiply(frame.matrix));
    }
    // Sling and load swing together in gravity space about the belly hook.
    part.position.set(0, hookY, 0).applyMatrix4(frame.matrix);
    part.rotation.set(.047 * Math.sin(phase) + pose.tilt * .56, pose.yaw, .059 * Math.cos(phase * .84), 'YXZ');
    part.updateMatrix();
    fleet.cables.setMatrixAt(fleet.cables.count++, part.matrix);
    part.translateY(-suspension);
    part.updateMatrix();
    fleet.cases.setMatrixAt(fleet.cases.count++, part.matrix);

    const distance = focus ? frame.position.distanceTo(focus) : 0;
    this.mark(fleet, frame.position, T.MathUtils.clamp(distance * .045, .84, 2.7), trip.returning ? cyan : amber);
  }

  private mark(fleet: Fleet, at: Vec3Like, scale: number, tint: number) {
    const part = this.part;
    part.position.copy(at);
    part.position.y += .31 + .31 * scale + .028 * Math.sin(this.time * 3.6);
    part.rotation.set(0, this.time * 1.33, 0);
    part.scale.setScalar(scale);
    part.updateMatrix();
    fleet.marks.setColorAt(fleet.marks.count, this.color.setHex(tint));
    fleet.marks.setMatrixAt(fleet.marks.count++, part.matrix);
  }
}
