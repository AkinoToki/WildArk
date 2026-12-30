import { projectPoint, siteRegion } from '../../world/WorldRegistry';
import { flightOrigin, flightPort, tileRegions } from './RegionalSites';
import * as T from 'three';
import type { PhysicsWorld } from '../../physics/PhysicsWorld';
import { cargoPaint, Finish, PaintedParts } from '../../visuals/CargoCase';
import { routePosition } from '../sim/airway';
import { distributionPorts } from '../sim/distribution';
import {
  convoyLimit, type DistributionState, type NetworkPort, type Shipment, type SupplyRoute,
} from '../sim/distributionTypes';
import { limit, supplies, type HomesteadState, type Supply } from '../sim/homestead';
import { TICK_MS, type RecoverySnapshot, type Vec3Like } from '../sim/types';
import { PaintedBatch } from './PaintedBatch';
import { warehouseDeck } from './Warehouse';

const ink = 0x132938, steel = 0x436372, white = 0xfafff0;
const teal = 0x00c3ae, petrol = 0x037c84, yellow = 0xffbb36;
const sides = [-1, 1];
const motorX = .993, motorY = .046, bay = -.755;
const tint: Record<Supply, number> = {
  wood: 0xffb96c, seed: 0x9cf198, metal: 0x91d5ff, grain: 0xffdf74, ore: 0xcca2ff, brick: 0xff8e75,
};

// The network courier has two shrouded fans and a rigid underbelly lock.
// The front scanner faces +Z. Fore and aft lights are visible from the ground.
function courier() {
  const hull = new PaintedParts(), lamps = new PaintedBatch();
  hull.bevel([.698, .305, 1.338], [0, -.046, .025], ink, .073);
  hull.bevel([.657, .205, 1.284], [0, .064, .059], teal, .077, Finish.Enamel);
  hull.bevel([.488, .139, .689], [0, .159, .147], white, .06, Finish.Enamel);
  hull.bevel([.604, .198, .212], [0, -.045, .663], petrol, .065, Finish.Enamel);
  hull.bevel([.508, .138, .076], [0, -.049, .761], ink, .031);
  hull.bevel([.467, .159, .291], [0, .01, -.585], steel, .043);
  for (let i = 0; i < 4; i++) hull.box([.342, .02, .033], [0, .167, -.411 + i * .058], ink);
  lamps.add('box', 0xa9fffe, 0, -.048, .798, .369, .061, .016);

  for (const side of sides) {
    hull.add(new T.BoxGeometry(.217, .014, .064).rotateY(.568 * side),
      [side * .078, .231, .28], petrol);
    hull.bevel([.085, .153, .76], [side * .344, -.035, .02], white, .023, Finish.Enamel);
    hull.bevel([.092, .113, .279], [side * .356, -.169, .028], yellow, .019, Finish.Enamel);
    // A swept tail fin and a broad saddle connect each annular wing to the body.
    hull.add(new T.BoxGeometry(.062, .241, .239).rotateX(-.42),
      [side * .282, .1, -.55], teal, side * -.19, Finish.Enamel);
    hull.bevel([.234, .151, .419], [side * .382, .009, -.023], ink, .034);
    hull.bevel([.117, .166, .281], [side * .392, .02, -.024], yellow, .027, Finish.Enamel);
    lamps.add('box', 0xff5f42, side * .123, .014, -.731, .156, .054, .018);
    const x = side * motorX;
    hull.add(new T.LatheGeometry([
      new T.Vector2(.498, -.087), new T.Vector2(.584, -.087), new T.Vector2(.61, -.054),
      new T.Vector2(.61, .051), new T.Vector2(.576, .092), new T.Vector2(.503, .092),
      new T.Vector2(.485, .055), new T.Vector2(.485, -.05), new T.Vector2(.498, -.087),
    ], 28), [x, motorY, 0], teal, 0, Finish.Enamel);
    hull.add(new T.CylinderGeometry(.614, .614, .048, 28, 1, true), [x, motorY, 0], white);
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3;
      hull.add(new T.BoxGeometry(.042, .034, .447).rotateY(a),
        [x + .308 * Math.sin(a), -.021, .308 * Math.cos(a)], ink);
    }
    hull.cylinder(.121, .197, [x, .014, 0], steel);
    hull.cylinder(.132, .045, [x, -.062, 0], ink);
    lamps.add('round', 0x70ffdd, x, -.088, 0, .15, .021, .15);
    for (const end of sides) {
      hull.bevel([.195, .109, .099], [x, .053, end * .568], white, .022);
      lamps.add('box', end > 0 ? 0x79fff9 : 0xff633e, x, .053, end * .619, .131, .05, .011);
      hull.box([.057, .12, .12], [side * .307, -.205, end * .261], steel);
    }
  }
  return { hull: hull.merge(), lamps: lamps.bake() };
}

function fan() {
  const blade = new PaintedBatch();
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 2 / 5;
    for (const [r, length, color] of [[.246, .328, ink], [.444, .066, yellow]]) {
      blade.add('box', color, r * Math.sin(a), 0, r * Math.cos(a), .092, .027, length, a, 0, .23);
    }
  }
  blade.add('round', white, 0, .03, 0, .218, .082, .218);
  blade.add('hex', petrol, 0, .073, 0, .099, .035, .099);
  return blade.bake();
}

function canister() {
  const pack = new PaintedParts();
  pack.bevel([.751, .47, .612], [0, .258, 0], white, .048, Finish.Enamel);
  for (const y of [.045, .49]) pack.bevel([.792, .086, .67], [0, y, 0], ink, .021);
  for (const side of sides) {
    pack.box([.088, .533, .642], [side * .279, .272, 0], petrol);
    pack.turn = side > 0 ? 0 : Math.PI;
    pack.box([.291, .22, .022], [0, .268, .31], ink);
    for (const x of [-.056, .056]) for (const y of [-.027, .027]) {
      pack.box([.096, .031, .013], [x, .268 + y, .325], white, y > 0 ? -.71 : .71);
    }
    pack.turn = side * Math.PI / 2;
    pack.box([.256, .077, .029], [0, .341, .375], ink);
    for (const x of [-.088, 0, .088]) pack.box([.048, .109, .018], [x, .18, .377], steel, -.37);
    pack.turn = 0;
  }
  return pack.merge();
}

function chevrons() {
  const signal = new PaintedBatch();
  for (const y of [-.076, .076]) for (const side of sides) {
    signal.add('box', 0xffffff, .089 * side, y, 0, .232, .058, .054, 0, 0, -.56 * side);
  }
  return signal.bake();
}

function buildTraffic(group: T.Group) {
  const paint = cargoPaint(), light = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const blade = new T.MeshStandardMaterial({ vertexColors: true, roughness: .62, metalness: .26 });
  function batch(name: string, geometry: T.BufferGeometry, material: T.Material, capacity: number) {
    const mesh = new T.InstancedMesh(geometry, material, capacity);
    mesh.name = 'network_' + name;
    mesh.castShadow = mesh.receiveShadow = material === paint;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    group.add(mesh);
    return mesh;
  }
  const { hull, lamps } = courier();
  return {
    hull: batch('hull', hull, paint, convoyLimit),
    lamps: batch('lamps', lamps, light, convoyLimit),
    fans: batch('fans', fan(), blade, convoyLimit * 2),
    cases: batch('cases', canister(), paint, limit + convoyLimit),
    signals: batch('signals', chevrons(), light, convoyLimit * 2),
  };
}

type Fleet = ReturnType<typeof buildTraffic>;
interface Motion {
  elapsed: number;
  yaw: number;
  tilt: number;
  roll: number;
  lift: number;
}

function signalHeight({ at, id }: NetworkPort, home: HomesteadState): number {
  if (id.startsWith('camp:')) {
    // Modular routes reserve headroom for future expansion. Keep the signal
    // close to the existing roof until the upper storey actually goes up.
    if (at.clearance && home.tiles?.some(t => t.upper && 'camp:' + (100 + t.id) === id)) {
      return at.clearance - 1.68;
    }
    return 3.92;
  }
  if (id.startsWith('post:')) return id === 'post:cloud' ? 3.63 : 3.04;
  if (id.startsWith('store:')) return warehouseDeck + .97;
  return 2.64;
}

const sending = 1, receiving = 2;

/** Decorative traffic only. Flight and inventory ownership stay in the simulation. */
export class NetworkTraffic {
  private readonly root = new T.Group();
  private readonly frame = new T.Object3D();
  private readonly part = new T.Object3D();
  private readonly color = new T.Color();
  private readonly motion = new WeakMap<Shipment, Motion>();
  private readonly lanes = Array.from({ length: convoyLimit }, () => ({ point: new T.Vector3(), lift: 0 }));
  private readonly signals = new Map<NetworkPort, number>();
  private readonly ports = new Map<string, NetworkPort>();
  private fleet?: Fleet;
  private trail?: T.InstancedMesh;
  private trailFlight?: Shipment;
  private trailTick = -1;
  private network?: DistributionState;
  private tick = -1;
  private revision = -1;
  private time = 0;

  constructor(private readonly physics: PhysicsWorld) {
    this.root.name = 'network_traffic';
    this.root.visible = false;
    physics.scene.add(this.root);
  }

  update(s: RecoverySnapshot, dt: number, feet: Vec3Like, followed?: SupplyRoute): void {
    if (this.trail) this.trail.visible = false;
    const h = s.homestead, net = h?.distribution;
    const active = net?.routes.some(r => r.flight);
    if (net !== this.network) {
      this.network = net;
      this.ports.clear();
      this.time = 0;
    }
    if (!h || !net || (!active && !h.pieces.some(p =>
      p.kind === 'warehouse' && p.at && net.stores['store:' + p.id]))) {
      if (this.root.visible && this.fleet) {
        for (const mesh of Object.values(this.fleet)) mesh.count = 0;
      }
      this.root.visible = false;
      return;
    }
    const region = this.physics.frame?.region;
    if (region) {
      flightOrigin(this.root,region);
      feet = projectPoint(feet,region,'whitecove');
    }
    // The factory graph is only needed during flights. All couriers share one
    // port lookup between simulation ticks, including while menus are open.
    if (active && (!this.ports.size || this.tick !== s.header.tick || this.revision !== s.header.revision)) {
      this.ports.clear();
      const tiles = region && tileRegions(h.tiles ?? []);
      for (const port of distributionPorts(s)) {
        if (tiles) port.at = flightPort(port, tiles);
        this.ports.set(port.id, port);
      }
      this.tick = s.header.tick;
      this.revision = s.header.revision;
    }
    const fleet = this.fleet ??= buildTraffic(this.root);
    this.root.visible = true;
    dt = T.MathUtils.clamp(dt, 0, .1);
    this.time += dt;
    this.signals.clear();
    for (const mesh of Object.values(fleet)) mesh.count = 0;
    for (const route of net.routes) {
      if (!route.flight || fleet.hull.count >= convoyLimit) continue;
      const a = this.ports.get(route.from), b = this.ports.get(route.to);
      if (!a || !b) continue;
      const path = region && route.via.length ? {
        ...route, via: route.via.map(p => projectPoint({...p,y:0},siteRegion(p),'whitecove')),
      } : route;
      this.fly(fleet, path, route.flight, a.at, b.at, dt);
      if (route === followed) this.trace(path, route.flight, a.at, b.at);
      this.signals.set(a, (this.signals.get(a) ?? 0) | sending);
      this.signals.set(b, (this.signals.get(b) ?? 0) | receiving);
    }
    for (const [port, flags] of this.signals) {
      const height = signalHeight(port, h);
      const paired = flags === (sending | receiving);
      if (flags & sending) this.signal(fleet, feet, port.at, height, true, paired);
      if (flags & receiving) this.signal(fleet, feet, port.at, height, false, paired);
    }
    // A single case represents stock, tinted for the most abundant item.
    // It sits inside the landing pad even when the player rotates the warehouse.
    for (const { kind, at, id } of h.pieces) {
      if (kind !== 'warehouse' || !at) continue;
      const stock = net.stores['store:' + id];
      if (!stock) continue;
      const position = region ? projectPoint(at,siteRegion(at),'whitecove') : at;
      if (Math.hypot(position.x - feet.x, position.z - feet.z) > 60) continue;
      const item = supplies.reduce((a, b) => (stock[a] ?? 0) >= (stock[b] ?? 0) ? a : b);
      if (!stock[item]) continue;
      this.part.position.copy(position);
      this.part.position.y += warehouseDeck;
      this.part.rotation.set(0, at.turn * Math.PI / 2, 0);
      this.part.scale.setScalar(1);
      this.part.updateMatrix();
      this.load(fleet, item);
    }
    for (const mesh of Object.values(fleet)) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }

  // A single extra draw only while tracking. Sample backwards along the
  // manifest path so a turn, a resumed save or a new flight never draws a
  // straight jump between unrelated points.
  private trace(route: SupplyRoute, flight: Shipment, from: Vec3Like, to: Vec3Like) {
    const size = 13;
    if (!this.trail) {
      const dots = new T.InstancedMesh(new T.OctahedronGeometry(1),
        new T.MeshBasicMaterial({ toneMapped: false }), size);
      dots.name = 'network_trace';
      dots.setColorAt(0, this.color.setHex(0xffdd33));
      for (let i = 1; i < size; i++) dots.setColorAt(i, this.color.setHex(0x6bffe0).multiplyScalar(1 - i / 16));
      this.trail = dots;
      this.root.add(dots);
    }
    const dots = this.trail;
    dots.visible = true;
    if (this.trailFlight === flight && this.trailTick === flight.elapsed) return;
    this.trailFlight = flight;
    this.trailTick = flight.elapsed;
    const p = this.frame.position;
    dots.setMatrixAt(0, this.part.matrix.makeScale(.26, .42, .26).setPosition(p.x,p.y + 1.25,p.z));
    dots.count = 1;
    for (let i = 1; i < size && i <= flight.elapsed; i++) {
      const sample = routePosition(from, to, route.via, (flight.elapsed - i) / flight.duration);
      if (p.distanceToSquared(sample) < 1.5) continue;
      const radius = .13 * (1 - i / (size + 2));
      dots.setMatrixAt(dots.count++, this.part.matrix.makeScale(radius,radius,radius)
        .setPosition(sample.x,sample.y,sample.z));
    }
    dots.instanceMatrix.needsUpdate = true;
    dots.computeBoundingSphere();
  }

  private fly(fleet: Fleet, route: SupplyRoute, flight: Shipment, from: Vec3Like, to: Vec3Like, dt: number) {
    const { elapsed, duration } = flight, { via, id } = route;
    const last = this.motion.get(flight);
    const prev = last && elapsed >= last.elapsed && elapsed - last.elapsed <= 2 ? last : undefined;
    const tick = prev ? Math.min(elapsed, prev.elapsed + dt * 1000 / TICK_MS) : elapsed;
    const progress = tick / duration;
    const at = routePosition(from, to, via, progress);
    const next = routePosition(from, to, via, Math.min(1, progress + .25 / duration));
    const speed = Math.hypot(next.x - at.x, next.z - at.z) * 4000 / TICK_MS;
    const a = progress < .5 ? from : via.at(-1) ?? from, b = progress < .5 ? via[0] ?? to : to;
    const heading = speed > .001 ? Math.atan2(next.x - at.x, next.z - at.z)
      : prev?.yaw ?? Math.atan2(b.x - a.x, b.z - a.z);

    // Locally stagger coincident departures without moving their map coordinates.
    const lane = this.lanes[fleet.hull.count];
    lane.point.copy(at);
    lane.lift = 0;
    for (let i = 0; i < fleet.hull.count; i++) {
      const other = this.lanes[i];
      const near = 1 - T.MathUtils.smoothstep(other.point.distanceTo(at), 2.75, 6);
      lane.lift = Math.max(lane.lift, near * (other.lift + 1.08));
    }
    const pose = prev ?? { elapsed: tick, yaw: heading, roll: 0, tilt: 0, lift: lane.lift };
    const turn = Math.atan2(Math.sin(heading - pose.yaw), Math.cos(heading - pose.yaw));
    pose.elapsed = tick;
    pose.yaw += T.MathUtils.damp(0, turn, 10, dt);
    pose.roll = T.MathUtils.damp(pose.roll, T.MathUtils.clamp(-turn * .26, -.25, .25), 6, dt);
    pose.tilt = T.MathUtils.damp(pose.tilt, Math.min(.147, speed * .014), 5, dt);
    pose.lift = T.MathUtils.damp(pose.lift, lane.lift, 6, dt);
    this.motion.set(flight, pose);

    const { frame, part } = this;
    frame.position.copy(at);
    frame.position.y += pose.lift + .018 * Math.sin(this.time * 2.8 + id);
    frame.rotation.set(pose.tilt, pose.yaw, pose.roll, 'YXZ');
    frame.updateMatrix();
    fleet.hull.setMatrixAt(fleet.hull.count++, frame.matrix);
    fleet.lamps.setMatrixAt(fleet.lamps.count++, frame.matrix);
    part.scale.setScalar(1);
    for (const side of sides) {
      part.position.set(side * motorX, motorY, 0);
      part.rotation.set(0, side * (this.time * 21 + id), 0);
      part.updateMatrix();
      fleet.fans.setMatrixAt(fleet.fans.count++, part.matrix.premultiply(frame.matrix));
    }
    part.matrix.makeTranslation(0, bay, 0).premultiply(frame.matrix);
    this.load(fleet, route.item);
  }

  private load(fleet: Fleet, item: Supply) {
    fleet.cases.setColorAt(fleet.cases.count, this.color.setHex(tint[item]));
    fleet.cases.setMatrixAt(fleet.cases.count++, this.part.matrix);
  }

  private signal(fleet: Fleet, feet: Vec3Like, at: Vec3Like, height: number, outbound: boolean, paired: boolean) {
    const { part } = this;
    const dx = feet.x - at.x, dz = feet.z - at.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 55) return;
    const sign = outbound ? 1 : -1;
    part.position.copy(at);
    part.position.y += height + sign * .058 * Math.sin(this.time * 3.6);
    part.rotation.set(0, Math.atan2(dx, dz), outbound ? 0 : Math.PI, 'YXZ');
    if (paired) part.translateX(.24);
    part.scale.setScalar(T.MathUtils.clamp(.98 - (distance - 42) / 13, .01, 1));
    part.updateMatrix();
    fleet.signals.setColorAt(fleet.signals.count, this.color.setHex(outbound ? 0x56fbe6 : 0xffbc4d));
    fleet.signals.setMatrixAt(fleet.signals.count++, part.matrix);
  }
}
