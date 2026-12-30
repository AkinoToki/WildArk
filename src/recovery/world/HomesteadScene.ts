import { siteRegion, projectPoint } from '../../world/WorldRegistry';
import { localSites } from './RegionalSites';
import { entrances, entryFrame } from '../sim/floorPlan';
import { courtyardModel } from './Courtyard';
import type { Courtyard } from '../sim/courtyard';
import { liveKitRooms } from '../sim/kitRoom';
import { exposed } from '../sim/homeWater';
import { HomePassage, homeLevel, inHome, localFeet } from './HomePassage';
import type { PlayerController } from '../../player/PlayerController';
import {
  builtTiles,
  components,
  fittings,
  levelHeight,
  type Level,
  snapBase,
  type Tile,
  type Part,
  type KitAction,
} from '../sim/architecture';
import {
  span,
  stairStart,
  stairRun,
  stairEnd,
  stairRise,
  stairHalfWidth,
  stairElevation,
  landingDepth,
  approachEnd,
} from '../sim/stairLayout';
import { buildKitPart, kitSolids } from './KitArchitecture';
import { enclosed, studioDoor, studioSiteError, studioSize, projections, type StudioDesign, type StudioHouse } from '../sim/studio';
import { buildExterior, buildWalkableExterior, walkableSolids } from './StudioExterior';
import { disposeYardParts } from './YardFinish';
import * as T from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld, SandboxBody } from '../../physics/PhysicsWorld';
import {
  coverage,
  halfSize,
  siteError,
  stage,
  stations,
  recipes,
  type HomesteadState,
  type Location,
  type Structure,
} from '../sim/homestead';
import type { Vec3Like } from '../sim/types';
import { buildHomesteadModel } from './HomesteadModels';
import { wildPost } from './WildPost';
import { postSky } from './PostFestival';

const up = new T.Vector3(0, 1, 0),
  down = new T.Vector3(0, -1, 0),
  identity = new T.Quaternion();
const heights: Record<Structure | 'base', number> = {
  base: 3.86,
  shelter: 3.36,
  plot: 1.1,
  maple: 4.5,
  flowers: 1,
  cistern: 1.6,
  path: 0.1,
  lantern: 2.4,
  warehouse: 1.85,
};
type Mount = { root: T.Group; bodies: SandboxBody[]; label: string };
// Stations use negative keys, ordinary pieces 1–64 and legacy tiles 101–132.
const STUDIO_BASE = 200;
export const snap = (n: number) => Math.round(n * 4) / 4;

/** Match the hero camera and physics, including the moving authority boundary on reset. */
import { houseRain } from './HouseRain';
export class HomesteadScene {
  private rainKey?: string;
  private mounted = new Map<number, Mount>();
  private frames = new Map<string, T.Group>();
  private world?: RAPIER.World;
  private preview = new T.Group();
  private readonly green = new T.MeshBasicMaterial({
    color: 0x59ffbf,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  private readonly blocked = new T.MeshBasicMaterial({
    color: 0xff4534,
    transparent: true,
    opacity: 0.61,
    depthWrite: false,
  });
  private readonly base = new T.Mesh(new T.BoxGeometry(1, 0.06, 1), this.green);
  private readonly stripe = new T.Mesh(
    new T.BoxGeometry(1, 0.08, 0.095),
    new T.MeshBasicMaterial({ color: 0xffdf3e }),
  );
  // One dashed outline per active placement, never persisted or part of collision.
  private readonly range = new T.LineLoop(
    new T.BufferGeometry().setFromPoints(
      Array.from({ length: 161 }, (_, i) => {
        const a = ((i % 160) * Math.PI) / 80;
        return new T.Vector3(Math.sin(a), 0, Math.cos(a));
      }),
    ),
    new T.LineDashedMaterial({
      dashSize: 0.046,
      gapSize: 0.028,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    }),
  ).computeLineDistances();
  private viewKey = '';
  private streetRestored = false;
  private studioPreview?: T.Group;
  private readonly removeTint = new T.MeshBasicMaterial({
    color: 0xffb84a,
    transparent: true,
    opacity: 0.64,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  private readonly axisX = new T.Vector3(1, 0, 0);
  private readonly kitMap = new Map<number, { signature: string; location: Location }>();
  constructor(
    private physics: PhysicsWorld,
    private shade?: (root: T.Object3D) => void,
  ) {
    physics.scene.add(this.preview);
    this.preview.visible = false;
  }
  private prototype(label: string, create: () => T.Group) {
    let model = this.frames.get(label);
    if (!model) {
      model = create();
      // Mounted models share prototype materials. The editor ghost replaces
      // them with an unlit tint, so the cloud hook is installed only once.
      this.shade?.(model);
      this.frames.set(label, model);
    }
    return model.clone();
  }
  previewAt(kind: Structure, at: Location, invalid: boolean, removing = false) {
    const wheat = kind==='lantern' && this.streetRestored;
    const next = kind + invalid + removing + wheat;
    if (this.viewKey !== next) {
      this.releaseStudioPreview();
      this.preview.clear();
      const material = invalid ? this.blocked : this.green;
      this.base.material = material;
      const [width, depth] = recipes[kind].footprint;
      this.base.scale.set(width, 1, depth);
      this.base.position.y = 0.04;
      this.stripe.scale.x = width * 0.54;
      this.stripe.position.set(0, 0.062, depth / 2);
      this.preview.add(this.base, this.stripe);
      if (!removing) {
        const model = this.prototype(kind + '0' + (wheat ? 'wheat' : ''), () => buildHomesteadModel(kind, 0, wheat));
        model.traverse((obj) => {
          if (obj instanceof T.Mesh) {
            obj.material = material;
            obj.castShadow = false;
          }
        });
        this.preview.add(model);
        if (kind === 'cistern' || kind === 'flowers') {
          this.range.position.y = 0.07;
          this.range.material.color.setHex(invalid ? 0xff6455 : kind === 'cistern' ? 0x6beaff : 0xffdf74);
          this.range.scale.setScalar(coverage[kind]);
          this.preview.add(this.range);
        }
      }
      this.viewKey = next;
    }
    this.preview.position.copy(at);
    this.preview.rotation.y = (at.turn * Math.PI) / 2;
    this.preview.visible = true;
  }
  previewKit({ at, kind, remove, level = 0 }: KitAction, invalid: boolean) {
    const key = 'part' + kind + at.turn + !!remove + invalid;
    if (key !== this.viewKey) {
      this.releaseStudioPreview();
      this.preview.clear();
      const model = this.prototype('kit' + kind + at.turn, () => buildKitPart(kind, at.turn));
      model.traverse((obj) => {
        if (obj instanceof T.Mesh) {
          obj.material = invalid ? this.blocked : remove ? this.removeTint : this.green;
          obj.castShadow = false;
          obj.renderOrder = 2;
        }
      });
      this.preview.add(model);
      this.viewKey = key;
    }
    this.preview.position.copy(at);
    this.preview.position.y += level * levelHeight;
    this.preview.rotation.y = 0;
    this.preview.visible = true;
  }

  pickKit(ray: T.Raycaster, level?: Level, point?: T.Vector3): KitAction | undefined {
    let best: KitAction | undefined,
      dist = Infinity;
    for (const [id, entry] of this.kitMap) {
      const root = this.mounted.get(id)?.root;
      if (!root) continue;
      for (const child of root.children) {
        if (level !== undefined && child.userData.level !== level) continue;
        const hit = ray.intersectObject(child, true)[0];
        if (hit && hit.distance < dist) {
          dist = hit.distance;
          point?.copy(hit.point);
          best = {
            kind: child.userData.part,
            level: child.userData.level,
            at: { ...entry.location, turn: child.userData.facing },
            remove: true,
          };
        }
      }
    }
    return best;
  }

  /** Unique designs own their GPU resources. Never retain every random seed in the kit cache. */
  private releaseStudioPreview() {
    if (!this.studioPreview) return;
    disposeYardParts(this.studioPreview);
    this.preview.clear();
    this.viewKey = '';
    this.studioPreview = undefined;
  }
  previewStudio(d: StudioDesign, at: Location, invalid: boolean, yard?: Courtyard) {
    const key = 'studio:' + JSON.stringify(yard ?? d);
    if (this.viewKey !== key || !this.studioPreview) {
      this.releaseStudioPreview();
      this.preview.clear();
      const ghost = yard ? courtyardModel(yard) : buildExterior(d);
      ghost.traverse((part) => {
        if (!(part instanceof T.Mesh)) return;
        part.castShadow = false;
        for (const material of [part.material].flat()) {
          material.transparent = true;
          material.opacity *= 0.8;
        }
      });
      this.studioPreview = ghost;
      this.viewKey = key;
      const half = yard ? { x: yard.width / 2, z: yard.depth / 2 } : studioSize(d, 0);
      this.base.scale.set(half.x * 2 + 0.42, 1, half.z * 2 + 0.42);
      this.base.position.y = 0.055;
      this.preview.add(ghost, this.base);
      if (yard || enclosed(d)) {
        // A yellow arrow on the landing points to the front door in all four rotations.
        const arrow = new T.Shape();
        arrow.moveTo(0, 0);
        arrow.lineTo(-0.52, 0.57);
        arrow.lineTo(-0.19, 0.57);
        arrow.lineTo(-0.19, 1.02);
        arrow.lineTo(0.19, 1.02);
        arrow.lineTo(0.19, 0.57);
        arrow.lineTo(0.52, 0.57);
        arrow.closePath();
        const marker = new T.Mesh(
          new T.ShapeGeometry(arrow),
          new T.MeshBasicMaterial({
            color: 0xffdf3e,
            side: T.DoubleSide,
            toneMapped: false,
          }),
        );
        const gate=entryFrame(d);
        const point=yard?{x:0,z:yard.depth/2-.62}:gate.point(0,.32);
        marker.rotation.set(Math.PI/2,yard?0:gate.yaw,0,'YXZ');
        marker.position.set(point.x,.14,point.z);
        ghost.add(marker);
        if(!yard) for(const site of entrances(d).slice(1)){
          const other=marker.clone(), frame=entryFrame(site), p=frame.point(0,.32);
          other.position.set(p.x,.14,p.z);
          other.rotation.set(Math.PI/2,frame.yaw,0,'YXZ');
          ghost.add(other);
        }
      }
    }
    this.base.material = invalid ? this.blocked : this.green;
    this.studioPreview.traverse((part) => {
      if (part instanceof T.Mesh && part.material instanceof T.MeshStandardMaterial)
        part.material.color.setHex(invalid ? 0xff574b : 0xffffff);
    });
    this.preview.position.copy(at);
    this.preview.rotation.y = (at.turn * Math.PI) / 2;
    this.preview.visible = true;
  }
  clearPreview() {
    this.preview.visible = false;
    this.releaseStudioPreview();
  }

  here(at: Vec3Like) {
    const region = this.physics.frame?.region;
    return !region || region === siteRegion(at);
  }
  localPoint(at: Vec3Like) {
    return projectPoint(at, siteRegion(at), this.physics.frame?.region);
  }
  campHere(port: { id: number; at: Location }) {
    return port.id > 100 ? this.mounted.has(port.id) : this.here(port.at);
  }

  ground(x: number, z: number, baseY: number) {
    const hit = this.physics.world.castRayAndGetNormal(
      new RAPIER.Ray({ x, y: baseY + 2.2, z }, down),
      4.35,
      true,
      RAPIER.QueryFilterFlags.ONLY_FIXED,
      undefined,
      undefined,
      undefined,
      (c) => {
        const body = this.physics.bodyByHandle.get(c.handle);
        return !body?.state.traits.has('Regrowable') && !body?.isIceConstruct;
      },
    );
    if (!hit || hit.normal.y < 0.88 || hit.timeOfImpact < 0.001) return null;
    const owner = this.physics.bodyByHandle.get(hit.collider.handle);
    if (
      owner?.state.traits.has('BrittleRock') ||
      owner?.state.traits.has('Mechanical') ||
      owner?.state.label.startsWith('营建 · ')
    )
      return null;
    return baseY + 2.2 - hit.timeOfImpact;
  }

  probe(h: HomesteadState, feet: Vec3Like, kind: Structure | 'base', x: number, z: number, turn: number) {
    if (kind === 'base') ({ x, z } = snapBase(h, x, z, feet.y));
    x = snap(x);
    z = snap(z);
    const floor = this.ground(x, z, feet.y);
    // Rapier can return a tiny negative offset on a level slab. Persist the same
    // canonical zero as the JSON round trip, including on adjacent foundations.
    const cm = Math.round((floor ?? feet.y) * 100);
    const at = { x, z, turn, y: cm === 0 ? 0 : cm / 100 };
    if (!this.here(at)) return { at, reason: '请选择本区的营建用地' };
    const reason = siteError(h, kind, at, feet);
    if (reason) return { at, reason };
    if (floor === null) return { at, reason: '请选择稳定的地面' };
    const size = halfSize(kind, turn),
      tolerance = kind === 'path' ? 0.08 : 0.16;
    for (const u of [-0.96, 0.96])
      for (const v of [-0.96, 0.96]) {
        const sample = this.ground(x + size.x * u, z + size.z * v, at.y);
        if (sample === null || Math.abs(sample - at.y) > tolerance)
          return { at, reason: '地基不平或边角悬空' };
      }
    return { at, reason: this.blockedVolume(at, size, heights[kind], tolerance) };
  }

  private blockedVolume(at: Location, size: { x: number; z: number }, height: number, tolerance: number) {
    const overlap = this.physics.world.intersectionWithShape(
      { x: at.x, y: at.y + tolerance + height * 0.5, z: at.z },
      identity,
      new RAPIER.Cuboid(size.x - 0.01, height * 0.5, size.z - 0.01),
      undefined,
      undefined,
      undefined,
      undefined,
      (c) => !this.physics.bodyByHandle.get(c.handle)?.state.traits.has('Regrowable'),
    );
    return overlap ? '有物体挡住施工空间' : '';
  }

  // An occupied foundation cannot be probed as vacant construction. Retest the
  // reservations without this house, then sample just the changed approach.
  renovationError(h:HomesteadState, home:StudioHouse, d:StudioDesign, feet:Vec3Like) {
    if(home.design.kitPlan)return '';
    const before=entrances(home.design).map(entryFrame), after=entrances(d).map(entryFrame);
    const changed=[...before,...after].filter(frame=>{
      const others=before.includes(frame)?after:before;
      return !others.some(o=>o.x===frame.x && o.z===frame.z && o.yaw===frame.yaw);
    });
    if(!changed.length)return '';
    const visitor=localFeet(home,feet);
    if(visitor.y<2.55 && visitor.y>-.4 && changed.some(frame=>{
      const p=frame.local(visitor);
      return Math.abs(p.x)<1.2 && Math.abs(p.z)<.68;
    }))return '角色正站在门槛上，请先离开新旧门洞';
    const problem=studioSiteError({...h,studios:h.studios?.filter(s=>s.id!==home.id)},d,home.at);
    return problem||this.entryApproach(d,home.at);
  }
  private entryApproach(d:StudioDesign,at:Location) {
    // The F guide arrives 1.46 m outside a dwelling. A clear map pin alone
    // doesn't rule out a step, a gap or a crate just beyond it.
    for(const design of entrances(d)) for(const distance of [.85,1.46]){
      const p=studioDoor({design,at},distance);
      const y=this.ground(p.x,p.z,p.y);
      if(y===null || Math.abs(y-p.y)>.16 || !this.canArrive({...p,turn:at.turn}))
        return '门前无法落脚，请调整门位或清理障碍';
    }
    return '';
  }

  probeStudio(h: HomesteadState, feet: Vec3Like, d: StudioDesign, x: number, z: number, turn: number) {
    x = snap(x);
    z = snap(z);
    const floor = this.ground(x, z, feet.y);
    const at = { x, z, turn, y: Math.round((floor ?? feet.y) * 100) / 100 || 0 };
    if (!this.here(at)) return { at, reason: '请选择本区的营建用地' };
    const reason = studioSiteError(h, d, at, feet);
    if (reason) return { at, reason };
    if (floor === null) return { at, reason: '请选择稳定的地面' };
    const size = studioSize(d, turn);
    const height = enclosed(d) ? d.floors * 3 + 2.3 : d.kind === 'gallery' ? 3.8 : 1.55;
    const blocked = this.blockedVolume(at, size, height, 0.16);
    if (blocked) return { at, reason: blocked };
    if (projections(d,at).some(balcony=>this.blockedVolume(balcony.at, balcony.size, 1.6, 2.55)))
      return { at, reason: '阳台伸出范围内有障碍物' };
    const supported = (px: number, pz: number) => {
      const y = this.ground(px, pz, at.y);
      return y !== null && Math.abs(y - at.y) <= 0.16;
    };
    // Wide plans can bridge a cut in the ground even when all corners touch.
    const nx = Math.ceil(size.x),
      nz = Math.ceil(size.z);
    for (let i = 0; i <= nx; i++)
      for (let j = 0; j <= nz; j++)
        if (!supported(x + (size.x - 0.05) * ((2 * i) / nx - 1), z + (size.z - 0.05) * ((2 * j) / nz - 1)))
          return { at, reason: '地基不平或下方悬空' };
    if (enclosed(d)) {
      const p = studioDoor({ design: d, at });
      if ((d.entryWall || d.exits?.length) && this.entryApproach(d,at))return {at,reason:'门前无法落脚，请调整门位'};
      if (!supported(p.x, p.z) || !this.canArrive({ ...p, turn }))
        return { at, reason: '门前无法落脚，请旋转建筑或更换位置' };
    }
    return { at, reason: '' };
  }

  /** Live checks in addition to kitError. No Rapier handles are serialized.
   * Ignore this cell's existing fixtures, but keep moving crates and every
   * neighbouring room solid during placement. */
  kitObstruction(h: HomesteadState, op: KitAction, _feet: Vec3Like): string {
    const { at, kind, level = 0 } = op;
    if (!op.remove && kind === 'base') return this.here(at) ? '' : '请选择本区的营建用地';
    const tile = builtTiles(h).find((t) => t.at.x === at.x && t.at.z === at.z);
    if (!tile || !this.mounted.has(100 + tile.id)) return '请先选择地基';
    if (op.remove) return '';
    const own = this.mounted.get(100 + tile.id)?.bodies;
    const facing = new T.Quaternion().setFromAxisAngle(up, (at.turn * Math.PI) / 2);
    const point = (x: number, y: number, z: number) => new T.Vector3(x, y, z).applyQuaternion(facing).add(at);
    const occupied = (z: number, low: number, high: number, width: number, depth: number) =>
      !!this.physics.world.intersectionWithShape(
        point(0, (low + high) / 2, z),
        facing,
        new RAPIER.Cuboid(width / 2, (high - low) / 2, depth / 2),
        undefined,
        undefined,
        undefined,
        undefined,
        (c) => {
          const b = this.physics.bodyByHandle.get(c.handle);
          return !b || (!own?.includes(b) && !b.state.traits.has('Regrowable'));
        },
      );
    if (kind === 'stairs') {
      // Require actual fixed ground under both posts, the whole run and the
      // approach. A distant or elevated column is not support for the foot.
      for (const z of [
        stairStart - landingDepth / 2,
        stairStart,
        stairStart + stairRun / 4,
        stairStart + stairRun / 2,
        stairStart + (3 * stairRun) / 4,
        stairEnd - 0.15,
        stairEnd,
        approachEnd - 0.15,
      ]) {
        for (const x of [-0.81, 0, 0.81]) {
          const p = point(x, 0, z),
            y = this.ground(p.x, p.z, at.y);
          if (y == null || Math.abs(y - at.y) > 0.12) return '楼梯或落脚处悬空，换到平坦的一侧';
        }
      }
      // Slice the clearance along the flight to include the full standing
      // capsule above each tread and the handrails on both sides.
      const slice = (approachEnd - span / 2 - 0.02) / 10;
      for (let i = 0; i < 10; i++) {
        const start = span / 2 + 0.01 + i * slice;
        if (occupied(start + slice / 2, 0.13, stairElevation(start) + 2.12, 2 * stairHalfWidth, slice))
          return '楼梯上方或两侧有障碍，请按 R 换边';
      }
    } else {
      const low = level * levelHeight;
      if (level && occupied(0, stairRise + 0.015, low + 2.65, 3.46, 3.46))
        return '露台上方有障碍，无法搭建二层';
      if (kind === 'roof' || kind === 'terrace') {
        if (occupied(0, low + 2.665, low + (kind === 'roof' ? 3.83 : 2.81), 3.49, 3.49))
          return '屋顶施工位置有障碍';
      } else if (occupied(1.68, low + 0.17, low + 2.65, 3.48, 0.138)) return '墙体位置有障碍';
    }
    return '';
  }

  pick(h: HomesteadState, x: number, z: number) {
    return h.pieces.find((p) => {
      if (!p.at || !this.here(p.at)) return false;
      const box = halfSize(p.kind, p.at.turn);
      return Math.abs(x - p.at.x) <= Math.max(0.45, box.x) && Math.abs(z - p.at.z) <= Math.max(0.45, box.z);
    });
  }
  rayPick(ray: T.Raycaster) {
    let dist = Infinity,
      id = 0;
    for (const [key, v] of this.mounted) {
      if (key <= 0 || key > 100) continue;
      const hit = ray.intersectObject(v.root, true)[0];
      if (hit && hit.distance < dist) {
        dist = hit.distance;
        id = key;
      }
    }
    return id;
  }

  canArrive(at: Location) {
    return !this.physics.world.intersectionWithShape(
      { x: at.x, z: at.z, y: at.y + 1.15 },
      identity,
      new RAPIER.Capsule(0.54, 0.4),
      undefined,
      undefined,
      undefined,
      undefined,
      (c) => !this.physics.bodyByHandle.get(c.handle)?.state.traits.has('Regrowable'),
    );
  }

  private mount(id: number, label: string, model: T.Group, at: Location, kind?: Structure) {
    this.physics.scene.add(model);
    model.position.copy(at);
    model.rotation.y = (at.turn * Math.PI) / 2;
    model.updateMatrixWorld(true);
    const bodies: SandboxBody[] = [];
    const solid = (x: number, y: number, z: number, w: number, h: number, d: number, roll = 0) => {
      const center = new T.Vector3(x, y, z).applyAxisAngle(up, model.rotation.y).add(model.position);
      const rotation = model.quaternion
        .clone()
        .multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), roll));
      bodies.push(
        this.physics.addStaticBox(
          center,
          new T.Vector3(w / 2, h / 2, d / 2),
          new T.Group(),
          '营建 · ' + (kind ? recipes[kind].name : '补给站'),
          kind === 'shelter' ? ['ClimbableWall'] : [],
          rotation,
        ),
      );
    };
    if (kind === 'shelter') {
      solid(0, 1.2, -1.3, 3.46, 2.4, 0.16);
      for (const side of [-1, 1]) {
        solid(side * 1.64, 1.2, -0.4, 0.18, 2.4, 1.8);
        solid(side * 1.64, 1.2, 1.3, 0.18, 2.4, 0.18);
        solid(side * 0.95, 2.86, 0, 2.09, 0.12, 3, -side * 0.434);
      }
    } else if (kind === 'maple') solid(0, 0.78, 0, 0.32, 1.56, 0.32);
    else if (kind === 'warehouse') solid(0, 0.925, 0, 2.02, 1.85, 1.5);
    else if (kind === 'cistern') solid(0, 0.58, 0, 0.92, 1.16, 0.92);
    else if (kind === 'lantern') solid(0, 0.93, 0, 0.18, 1.86, 0.18);
    else if (kind === 'plot') solid(0, 0.09, 0, 2.2, 0.18, 1.5);
    else if (kind === 'path') solid(0, 0.035, 0, 2, 0.07, 2);
    else if (!kind) {
      const window = stations[-id - 1]?.id === 'street';
      const height = window ? 3.1 : 1.02;
      solid(0, height / 2, window ? -0.1 : 0, window ? 2.38 : 2.15, height, window ? 1.04 : 0.92);
      bodies[bodies.length-1].noGroundGrab=true;
    }
    this.mounted.set(id, { root: model, bodies, label });
  }

  private mountTile(tile: Tile) {
    const id = 100 + tile.id,
      signature = JSON.stringify(tile);
    if (this.kitMap.get(id)?.signature === signature && this.mounted.has(id)) return false;
    this.detach(id);
    const root = new T.Group(),
      bodies: SandboxBody[] = [];
    root.position.copy(tile.at);
    root.name = '自建屋 ' + tile.id;
    for (const { kind, turn, level } of components(tile)) {
      const model = this.prototype('kit' + kind + turn, () => buildKitPart(kind, turn));
      model.position.y = level * levelHeight;
      model.userData.level = level;
      model.userData.part = kind;
      model.userData.facing = turn;
      root.add(model);
      for (const { x, y, z, w, h, d, roll } of kitSolids(kind, turn)) {
        const center = new T.Vector3(x, y, z)
          .applyQuaternion(model.quaternion)
          .add(model.position)
          .add(root.position);
        const orientation = model.quaternion
          .clone()
          .multiply(new T.Quaternion().setFromAxisAngle(this.axisX, roll));
        bodies.push(
          this.physics.addStaticBox(
            center,
            new T.Vector3(w / 2, h / 2, d / 2),
            new T.Group(),
            '营建 · ' + fittings[kind].name,
            kind === 'wall' || kind === 'window' ? ['ClimbableWall'] : [],
            orientation,
          ),
        );
      }
    }
    this.physics.scene.add(root);
    root.updateMatrixWorld(true);
    this.mounted.set(id, { root, bodies, label: signature });
    this.kitMap.set(id, { signature, location: { ...tile.at } });
    return true;
  }
  private readonly homes = new Map<number, HomePassage>();

  private kitSignature = '';
  private furnishingSignature = '';
  private kitHomes: StudioHouse[] = [];
  get liveKitHomes(): readonly StudioHouse[] {
    return this.kitHomes;
  }

  // Keep the original public L-room query for callers interested only in those rooms.
  get liveElbows(): readonly StudioHouse[] {
    return this.kitHomes.filter((r) => r.design.kitPlan?.cut);
  }

  // All live plans are expressed in actual 3.5 m bays, even if the furnishing
  // snapshot was authored in a clamped R9 rectangular room.
  private syncKitHomes(h: HomesteadState) {
    const signature = this.kitMap.size > 0 ? JSON.stringify(h.tiles) : '';
    const layout = signature ? JSON.stringify(h.kitLayouts ?? []) : '';
    if (signature === this.kitSignature) {
      if (layout === this.furnishingSignature) return false;
      // Keep the active camera and doorway stable when only a chair has moved.
      this.furnishingSignature = layout;
      const updated = liveKitRooms(h);
      for (const room of this.kitHomes) {
        room.items = updated.find((r) => r.id === room.id)!.items;
        this.homes.get(room.id)!.sync(room.items);
      }
      return true;
    }
    this.releaseKitHomes();
    this.kitSignature = signature;
    this.furnishingSignature = layout;
    if (!signature) return true;
    this.kitHomes = liveKitRooms(h);
    for (const room of this.kitHomes) {
      const tiles: T.Group[] = [];
      const above = room.id>=1100;
      for (const [id, entry] of this.kitMap) {
        const point={...entry.location,y:entry.location.y+(above?stairRise:.16)};
        if (Math.abs(room.at.y-point.y)>=.13 || !inHome(room,point)) continue;
        const root=this.mounted.get(id)!.root;
        // Keep the supporting terrace, stairs and lower walls in the world
        // while the upper room is cut away.
        if(above) {
          for(const part of root.children) if(part instanceof T.Group && part.userData.level===1)tiles.push(part);
        }else tiles.push(root);
      }
      const frame = new T.Group();
      frame.position.copy(room.at);
      frame.position.y -= 0.11;
      frame.rotation.y = (room.at.turn * Math.PI) / 2;
      this.homes.set(room.id, new HomePassage(this.physics, room, frame, tiles));
    }
    return true;
  }
  private releaseKitHomes() {
    for (const room of this.kitHomes) {
      this.homes.get(room.id)?.dispose(this.world === this.physics.world);
      this.homes.delete(room.id);
    }
    this.kitHomes = [];
    this.kitSignature = '';
  }

  homeFrame(
    player: Pick<PlayerController, 'position' | 'camera' | 'yaw' | 'pitch'>,
    dt: number,
    walking?: number,
    sky?: import('./WindowLight').SkySample,
    shadowOrigin = player.position,
  ) {
    const street = this.streetRestored && this.mounted.get(-2);
    if (sky && street) postSky(street.root, sky.day, sky.rain);
    let camera: T.PerspectiveCamera | undefined;
    for (const [id, home] of this.homes) {
      home.update(player.position, dt, walking === id);
      if (sky) home.illuminate(sky, shadowOrigin, dt);
      // While crossing a shared door both rooms fade. Keep the resident view
      // ahead of a neighbour fading out, independent of the construction order.
      const view = home.frame(player);
      if (view && (!camera || inHome(home.home, player.position))) camera = view;
    }
    return camera;
  }

  private mountStudio(house: StudioHouse) {
    const { id, at, design } = house;
    const key = STUDIO_BASE + id;
    // Furniture and interior changes must not invalidate exterior collision handles.
    const label = JSON.stringify([at, design]);
    if (this.mounted.get(key)?.label === label && (!enclosed(design) || this.homes.get(id)?.home === house))
      return this.homes.get(id)?.sync(house.items) ?? false;
    this.detach(key);
    const root = enclosed(design) ? buildWalkableExterior(design) : buildExterior(design);
    root.name = '营造工坊 ' + id;
    root.position.copy(at);
    root.rotation.y = (at.turn * Math.PI) / 2;
    this.shade?.(root);
    this.physics.scene.add(root);
    root.updateMatrixWorld(true);
    const bodies = walkableSolids(design).map(({ x, y, z, w, h, d, yaw = 0, roll = 0, convex }) => {
      const center = new T.Vector3(x, y, z).applyQuaternion(root.quaternion).add(root.position);
      const local = new T.Quaternion().setFromEuler(new T.Euler(0, yaw, roll, 'YXZ'));
      return this.physics.addStaticBox(
        center,
        new T.Vector3(w / 2, h / 2, d / 2),
        null,
        '营建 · ' + root.name,
        enclosed(design) && h > 2 ? ['ClimbableWall'] : [],
        root.quaternion.clone().multiply(local),
        convex,
      );
    });
    if (enclosed(design)) {
      if(!design.outline) bodies.push(
        this.physics.addStaticBox(
          root.position.clone().add(new T.Vector3(0, 0.035, 0)),
          new T.Vector3(design.width / 2 - 0.08, 0.075, design.depth / 2 - 0.08),
          null,
          '室内 · 地板',
          [],
          root.quaternion,
        ),
      );
      this.homes.set(id, new HomePassage(this.physics, house, root));
    }
    this.mounted.set(key, { root, bodies, label });
    return true;
  }
  private detach(id: number) {
    const old = this.mounted.get(id);
    if (!old) return;
    old.root.removeFromParent();
    // Each cloned strand owns a GPU instance buffer. Prototype geometry and
    // material remain shared for save reloads and yard swaps.
    if (id === -2) for (const part of old.root.children) {
      if (part instanceof T.InstancedMesh) part.dispose();
    }
    if (id > STUDIO_BASE) {
      this.homes.get(id - STUDIO_BASE)?.dispose(this.world === this.physics.world);
      this.homes.delete(id - STUDIO_BASE);
      disposeYardParts(old.root);
    }
    // clearDynamicWorld frees the previous Rapier world in its entirety.
    if (this.world === this.physics.world) old.bodies.forEach((b) => this.physics.retireBody(b));
    this.mounted.delete(id);
    this.kitMap.delete(id);
  }
  sync(all: HomesteadState) {
    const h = localSites(all, this.physics.frame?.region);
    let changed = false;
    if (this.world !== this.physics.world) {
      this.rainKey = undefined;
      this.releaseKitHomes();
      for (const id of this.mounted.keys()) this.detach(id);
      this.world = this.physics.world;
    }
    // Large kit yards have hundreds of tiles. Index once instead of one scan per body.
    const tiles=builtTiles(h);
    const tileIds=tiles.length?new Set(tiles.map(t=>t.id)):undefined;
    for (const id of this.mounted.keys()) {
      if (id <= 0) continue;
      const present =
        id > STUDIO_BASE
          ? h.studios?.some((s) => s.id === id - STUDIO_BASE)
          : id > 100
            ? tileIds?.has(id - 100)
            : h.pieces[id - 1]?.at;
      if (!present) {
        this.detach(id);
        changed = true;
      }
    }
    this.streetRestored = h.stops[1].restored;
    stations.forEach((s, i) => {
      const key = -i - 1,
        label = s.id + h.stops[i].restored;
      if (!this.here(s)) {
        if (this.mounted.has(key)) {
          this.detach(key);
          changed = true;
        }
        return;
      }
      if (this.mounted.get(key)?.label === label) return;
      this.detach(key);
      this.mount(
        key,
        label,
        this.prototype(label, () => wildPost(i, h.stops[i].restored)),
        { ...s, turn: 0 },
      );
      changed = true;
    });
    for (const p of h.pieces) {
      if (!p.at) continue;
      const at = p.at,
        value = stage(p),
        wheat = p.kind==='lantern' && this.streetRestored,
        name = p.kind + value + (wheat ? 'wheat' : '');
      const label = name + '@' + [at.x, at.y, at.z, at.turn].join(',');
      if (this.mounted.get(p.id)?.label === label) continue;
      this.detach(p.id);
      this.mount(
        p.id,
        label,
        this.prototype(name, () => buildHomesteadModel(p.kind, value, wheat)),
        at,
        p.kind,
      );
      changed = true;
    }
    for (const t of tiles) if (this.mountTile(t)) changed = true;
    if (this.syncKitHomes(h)) changed = true;
    for (const studio of h.studios ?? []) if (this.mountStudio(studio)) changed = true;
    if (changed || this.rainKey === undefined) {
      const key = JSON.stringify([h.studios?.map(s=>[s.at,s.design]), h.tiles,
        h.pieces.filter(p=>p.kind==='shelter').map(p=>p.at)]);
      if (this.rainKey !== key) {
        const climate = this.physics.climate;
        climate.shelter = houseRain(h);
        climate.shelter.drivenRain = p => {
          if (climate.state.rain <= .01) return false;
          for (const { home } of this.homes.values()) {
            if (!home.design.kitPlan && inHome(home,p) &&
                exposed(home,localFeet(home,p),homeLevel(home,p),climate.state)) return true;
          }
          return false;
        };
        this.rainKey = key;
      }
    }
    if (changed) this.physics.world.updateSceneQueries();
  }
}
