import * as T from 'three';
import type { PhysicsWorld, SandboxBody } from '../../physics/PhysicsWorld';
import type { InputSnapshot } from '../../core/InputManager';
import type { PlayerController } from '../../player/PlayerController';
import { furnitureSize, type StudioHouse, type Furnishing } from '../sim/studio';
import { roomContains, roomDoor } from '../sim/roomPlan';
import type { Vec3Like } from '../sim/types';
import { buildFurniture, buildInterior } from './StudioInterior';
import { setDoorOpen, walkableDoor } from './StudioExterior';
import { disposeYardParts } from './YardFinish';

const quarter = Math.PI / 2;
const floor = 0.11;
const furnitureHeights = {
  bed: 0.64,
  sofa: 0.91,
  table: 0.55,
  chair: 0.94,
  shelf: 2.1,
  plant: 0.56,
  lamp: 1.5,
  desk: 0.84,
  stove: 1.35,
  cabinet: 1.08,
  radio: 1.02,
};

export function localFeet(s: StudioHouse, p: Vec3Like) {
  const x = p.x - s.at.x,
    z = p.z - s.at.z;
  const a = s.at.turn * quarter,
    c = Math.round(Math.cos(a)),
    t = Math.round(Math.sin(a));
  return { x: c * x - t * z, z: c * z + t * x, y: p.y - s.at.y };
}

export function inHome(s: StudioHouse, p: Vec3Like) {
  const { x, z, y } = localFeet(s, p);
  return y > -0.26 && y < 2.78 && roomContains(s.design, x, z, 0.001);
}

/** Resolve furniture edits against the live capsule, even while the workshop pauses time. */
export function coversVisitor(s: StudioHouse, items: Furnishing[], p: Vec3Like) {
  if (!inHome(s, p)) return false;
  const { x, z } = localFeet(s, p);
  return items.some((f) => {
    if (f.level || f.kind === 'rug') return false;
    const size = furnitureSize(f);
    return (
      Math.hypot(Math.max(0, Math.abs(f.x - x) - size.w / 2), Math.max(0, Math.abs(f.z - z) - size.d / 2)) <
      0.4
    );
  });
}

function gateOffset(s: StudioHouse, feet: Vec3Like) {
  const point = localFeet(s, feet),
    door = roomDoor(s.design);
  return { x: point.x - door.x, gap: point.z - door.z, y: point.y };
}

export function nearEntrance(s: StudioHouse, p: Vec3Like) {
  const { x, gap, y } = gateOffset(s, p);
  return (
    Math.abs(y) < 0.85 && (gap < 0 ? Math.abs(x) < 0.78 && gap >= -1.4 : Math.hypot(x, gap - 0.85) <= 1.85)
  );
}

/** F steers a short ordinary walk. A live obstacle, player input or lost footing can interrupt it. */
export class DoorWalk {
  private remaining = 1.85;
  constructor(
    readonly home: StudioHouse,
    readonly leaving: boolean,
  ) {}
  steer(player: Pick<PlayerController, 'position' | 'yaw' | 'locomotion'>, input: InputSnapshot, dt: number) {
    this.remaining -= dt;
    if (
      this.remaining <= 0 ||
      input.moveX ||
      input.moveZ ||
      input.rollPressed ||
      input.jumpPressed ||
      input.ridePressed ||
      input.resetPressed ||
      input.lmbPressed ||
      input.aimHeld ||
      !['grounded', 'crouching'].includes(player.locomotion)
    )
      return;
    const { x, gap } = gateOffset(this.home, player.position);
    if (Math.abs(gap) > 3 || Math.abs(x) > 2) return;
    const goal = this.leaving ? 1.46 : -0.88;
    if (Math.abs(x) < 0.11 && Math.abs(gap - goal) < 0.12) return;
    // Approach squarely, rather than pressing the capsule against the jamb.
    const side = this.leaving ? -1 : 1;
    const dz = (Math.abs(x) > 0.19 && side * gap > 0 ? side * 0.72 : goal) - gap;
    const angle = this.home.at.turn * quarter - player.yaw;
    const length = Math.hypot(x, dz);
    return {
      ...input,
      moveX: (-x * Math.cos(angle) + dz * Math.sin(angle)) / length,
      moveZ: (x * Math.sin(angle) + dz * Math.cos(angle)) / length,
      sprint: false,
      walkSpeed: Math.min(3.6, length * 9),
    };
  }
}

/** A furnished ground floor lives in world coordinates. Only the near house needs interior meshes. */
export class HomePassage {
  private door?: SandboxBody;
  private furniture: SandboxBody[] = [];
  private signature = '';
  private items: Furnishing[] = [];
  private room?: T.Group;
  private opening = 0;
  private blend = 0;
  private readonly view = new T.PerspectiveCamera();
  private readonly target = new T.Vector3();
  private readonly eye = new T.Vector3();
  private readonly materials = new Set<T.Material>();
  constructor(
    private physics: PhysicsWorld,
    readonly home: StudioHouse,
    private shell: T.Group,
    private tiles?: T.Group[],
  ) {
    const d = home.design,
      gate = walkableDoor(d);
    if (!tiles) this.door = this.box(gate.x, gate.y, gate.z, gate.w, gate.h, gate.d, '门扇');
    shell.traverse((o) => {
      if (o instanceof T.Mesh) for (const m of [o.material].flat()) this.materials.add(m);
    });
    this.sync(home.items);
  }
  private box(x: number, y: number, z: number, w: number, h: number, d: number, name: string) {
    const centre = new T.Vector3(x, y, z).applyQuaternion(this.shell.quaternion).add(this.shell.position);
    return this.physics.addStaticBox(
      centre,
      new T.Vector3(w / 2, h / 2, d / 2),
      null,
      '室内 · ' + name,
      [],
      this.shell.quaternion,
    );
  }
  sync(items: Furnishing[]) {
    const signature = JSON.stringify(items);
    if (signature === this.signature) return false;
    this.signature = signature;
    this.items = items;
    this.releaseRoom();
    for (const b of this.furniture) this.physics.retireBody(b);
    this.furniture = [];
    for (const f of items) {
      if (f.level || f.kind === 'rug') continue;
      const { w, d } = furnitureSize(f),
        h = furnitureHeights[f.kind];
      this.furniture.push(this.box(f.x, floor + h / 2, f.z, w, h, d, f.kind));
    }
    return true;
  }
  private mountRoom() {
    const room = buildInterior(this.home.design, 0, true);
    room.position.copy(this.shell.position);
    room.position.y += floor;
    room.quaternion.copy(this.shell.quaternion);
    for (const f of this.items) {
      if (f.level) continue;
      const model = buildFurniture(f.kind);
      model.position.set(f.x, 0, f.z);
      model.rotation.y = f.turn * quarter;
      room.add(model);
    }
    room.name = '实景室内 ' + this.home.id;
    this.physics.scene.add(room);
    room.updateMatrixWorld(true);
    return (this.room = room);
  }
  private releaseRoom() {
    if (!this.room) return;
    this.room.removeFromParent();
    disposeYardParts(this.room);
    this.room = undefined;
  }
  dispose(live: boolean) {
    this.releaseRoom();
    if (this.tiles) for (const tile of this.tiles) tile.visible = true;
    if (live) {
      if (this.door) this.physics.retireBody(this.door);
      for (const b of this.furniture) this.physics.retireBody(b);
    }
  }
  update(feet: Vec3Like, dt: number, walking: boolean) {
    const { x, gap, y } = gateOffset(this.home, feet);
    const inside = inHome(this.home, feet);
    const crossing = Math.abs(x) < 1.04 && Math.abs(gap + 0.17) < 0.68 && y < 2.52 && y > -0.4;
    const near = walking || crossing || (Math.abs(x) < 1.04 && Math.abs(gap) < 1.6 && Math.abs(y) < 1.4);
    if (!near && !inside && !this.opening && !this.blend) return;
    const value = crossing ? 1 : T.MathUtils.clamp(this.opening + (near ? 1 : -1) * dt * 5, 0, 1);
    if (value !== this.opening) {
      if (this.door) setDoorOpen(this.shell, value);
      this.opening = value;
      const closed = value < 0.67;
      if (this.door && this.door.collider.isEnabled() !== closed) {
        this.door.collider.setEnabled(closed);
        this.physics.world.updateSceneQueries();
      }
    }
    const goal = inside ? 1 : near ? 0.72 * T.MathUtils.smoothstep(0.8 - gap, 0, 0.8) : 0;
    this.blend = T.MathUtils.damp(this.blend, goal, 12, dt);
    if (this.blend < 0.003) this.blend = 0;
    if (this.blend > 0.997) this.blend = 1;
    const opacity = 1 - T.MathUtils.smoothstep(this.blend, 0.03, 0.72);
    this.shell.visible = opacity > 0;
    for (const m of this.materials) {
      const fading = opacity < 1;
      if (m.transparent !== fading) {
        m.transparent = fading;
        m.needsUpdate = true;
      }
      m.opacity = opacity;
    }
    if (inside || this.opening || this.blend) {
      const room = this.room ?? this.mountRoom();
      // Kit tiles share their materials with neighbouring rooms. Swap only these
      // roots, keeping their original solids and permanently open door frames.
      room.visible = !this.tiles || this.blend > 0.2;
      if (this.tiles) for (const tile of this.tiles) tile.visible = !room.visible;
    } else if (this.room) {
      this.room.visible = false;
      if (this.tiles) for (const tile of this.tiles) tile.visible = true;
    }
  }
  frame(player: Pick<PlayerController, 'camera' | 'yaw' | 'position' | 'pitch'>) {
    if (!this.room || !this.blend) return;
    const { camera, yaw, position } = player;
    const d = this.home.design;
    const view = this.view.copy(camera);
    const distance = Math.max(5.1, (Math.hypot(d.width, d.depth) * 0.95) / Math.min(1, camera.aspect));
    this.target.copy(position).lerp(this.shell.position, 0.65);
    this.target.y += 0.85;
    this.eye
      .setFromSphericalCoords(distance, 1.02 - T.MathUtils.clamp(player.pitch, -0.34, 0.78) * 0.6, yaw)
      .add(this.target);
    view.position.copy(this.eye);
    view.lookAt(this.target);
    view.position.lerp(camera.position, 1 - this.blend);
    view.quaternion.slerp(camera.quaternion, 1 - this.blend);
    view.updateMatrixWorld();
    const local = localFeet(this.home, view.position);
    for (const wall of this.room.children) {
      const side = wall.userData.wall;
      if (side === undefined) continue;
      const dx = local.x - wall.position.x,
        dz = local.z - wall.position.z;
      const behind = [dz, dx, -dz, -dx][side] > -0.12;
      wall.visible = this.blend < 0.1 || !behind;
    }
    if (this.blend) return view;
  }
}
