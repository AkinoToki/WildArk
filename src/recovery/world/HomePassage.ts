import {crossing as roomTravel} from '../sim/indoorClimate';
import {rooftop,roomPlant} from './HousePlant';
import {energized,poweredLayout} from '../sim/homePower';
import { slipAt } from '../sim/floorWater';
import { indoorRain } from './IndoorRain';
import { gateTravel } from '../sim/homeWater';
import * as T from 'three';
import { addRoomLighting, paintAppliance } from './HomeFurniture';
import type { PhysicsWorld, SandboxBody } from '../../physics/PhysicsWorld';
import type { InputSnapshot } from '../../core/InputManager';
import type { PlayerController } from '../../player/PlayerController';
import { footprint, gapSquared, furnitureDegrees, furnitureYaw } from '../sim/furniturePose';
import { furniture, type StudioHouse, type Furnishing } from '../sim/studio';
import { RoomSight } from './RoomSight';
import { atriums, extensions, upperContains } from '../sim/upperPlan';
import { entrances, entryFrame } from '../sim/floorPlan';
import { roomContains, nearestDoor } from '../sim/roomPlan';
import type { Vec3Like } from '../sim/types';
import {
  studioFloor as floor,
  upperFloor,
  hasStairs,
  studioStairs,
  stairPath,
  inStairwell,
} from '../sim/studioStairs';
import { buildFurniture, buildInterior } from './StudioInterior';
import { setDoorOpen, walkableDoor } from './StudioExterior';
import { disposeYardParts } from './YardFinish';

const quarter = Math.PI / 2;

import { furnitureHeights, type SkySample } from './WindowLight';
// Rotation is stored in quarter turns. Use the same axes as studioDoor.
const cosine=[1,0,-1,0],sine=[0,1,0,-1];
export function outsideReach(s:StudioHouse,p:Vec3Like,pad=3){
  // Bound all wall orientations and every door's 0.85 + 1.85 m trigger.
  const limit=Math.max(s.design.width,s.design.depth)*.5+pad;
  return Math.abs(p.x-s.at.x)>limit||Math.abs(p.z-s.at.z)>limit;
}
export function localFeet(s: StudioHouse, p: Vec3Like) {
  const x = p.x - s.at.x,
    z = p.z - s.at.z;
  const c = cosine[s.at.turn], t = sine[s.at.turn];
  return { x: c * x - t * z, z: c * z + t * x, y: p.y - s.at.y };
}

export function inHome(s: StudioHouse, p: Vec3Like) {
  if(outsideReach(s,p))return false;
  const { x, z, y } = localFeet(s, p);
  // Terrace and downstairs volumes must never compete for the same camera.
  const ceiling = s.design.kitPlan ? 2.36 : hasStairs(s.design) ? 5.78 : 2.78;
  if (
    y > upperFloor - 0.12 &&
    y < ceiling &&
    atriums(s.design).some((v) => Math.abs(x - v.x) <= v.w / 2 && Math.abs(z - v.z) <= v.d / 2)
  )
    return true;
  const inside = s.design.upperOutline && y >= upperFloor - 0.12 ? upperContains : roomContains;
  return y > -0.26 && y < ceiling && inside(s.design, x, z, 0.001);
}

export function homeLevel(s: StudioHouse, p: Vec3Like) {
  if (!hasStairs(s.design)) return 0;
  const { x, z, y } = localFeet(s, p);
  return y >= upperFloor - 0.12 || (y > 1.8 && inStairwell(s.design, x, z)) ? 1 : 0;
}

export function wetFooting(s: StudioHouse, feet: Vec3Like) {
  if (!s.rain) return 0;
  const p = localFeet(s, feet), level = homeLevel(s, feet);
  if (Math.abs(p.y - (level ? upperFloor : floor)) > .23) return 0;
  return slipAt(s, p, level);
}

export function stairAction(s: StudioHouse, p: Vec3Like) {
  if (!hasStairs(s.design)) return;
  const { x, z, y } = localFeet(s, p);
  const { startZ, endX, innerZ, outerX, outerZ, side } = studioStairs(s.design);
  const across = side * x;
  if (across > 0.78 && across <= outerX && z >= startZ - 0.15 && Math.abs(y - floor) < 0.25) {
    // A moved door may share the foot of the stairs. Keep F for exiting at
    // the assisted arrival, leaving both a forward and a lateral approach
    // to the stairs even when a guard rail faces the centre of the doorway.
    const gate = gateOffset(s, p);
    if (
      (s.design.entryX || s.design.entryWall || s.design.exits?.length) &&
      Math.abs(gate.x) < 0.44 &&
      gate.gap > -1.05 &&
      nearEntrance(s, p)
    )
      return;
    return 'up';
  }
  if (across <= endX + 0.15 && z >= outerZ && z <= innerZ + 0.25 && Math.abs(y - upperFloor) < 0.25)
    return 'down';
}

/** Resolve furniture edits against the live capsule, even while the workshop pauses time. */
export function coversVisitor(s: StudioHouse, items: Furnishing[], p: Vec3Like) {
  if (!inHome(s, p)) return false;
  const { x, y, z } = localFeet(s, p);
  return items.some((f) => {
    if (f.kind === 'rug') return false;
    const base = f.level ? upperFloor : floor;
    if (y >= base + furnitureHeights[f.kind] || y + 2.02 <= base) return false;
    return gapSquared(footprint(f), x, z) < 0.4 ** 2;
  });
}

function gateOffset(s: StudioHouse, feet: Vec3Like, locked?: ReturnType<typeof nearestDoor>) {
  const point = localFeet(s, feet);
  const door = locked ?? nearestDoor(s.design, point.x, point.z);
  const dx = point.x - door.x,
    dz = point.z - door.z;
  const c = Math.cos(door.side * quarter),
    sin = Math.sin(door.side * quarter);
  return { x: c * dx - sin * dz, gap: sin * dx + c * dz, y: point.y, door };
}

function entranceIndex(s: StudioHouse, p: Vec3Like) {
  if (!s.design.exits?.length) return 0;
  const { door } = gateOffset(s, p);
  return entrances(s.design).findIndex((site) => {
    const frame = entryFrame(site);
    return frame.x === door.x && frame.z === door.z;
  });
}

export function doorSetting(s: StudioHouse, p: Vec3Like) {
  return s.rain?.modes['d' + entranceIndex(s, p)];
}

export function doorName(s: StudioHouse, p: Vec3Like) {
  if (!s.design.exits?.length) return '';
  const index = entranceIndex(s, p);
  return index > 0 ? ' · 副门 ' + index : ' · 主门';
}

export function nearEntrance(s: StudioHouse, p: Vec3Like) {
  if(outsideReach(s,p))return false;
  const { x, gap, y } = gateOffset(s, p);
  return (
    Math.abs(y) < 0.85 && (gap < 0 ? Math.abs(x) < 0.78 && gap >= -1.4 : Math.hypot(x, gap - 0.85) <= 1.85)
  );
}

/** F steers a short ordinary walk. A live obstacle, player input or lost footing can interrupt it. */
export class DoorWalk {
  private remaining = 1.85;
  private door?: ReturnType<typeof nearestDoor>;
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
    // Lock the chosen opening during one assisted walk, even on a corner bay.
    const { x, gap, door } = gateOffset(this.home, player.position, this.door);
    this.door = door;
    if (Math.abs(gap) > 3 || Math.abs(x) > 2) return;
    // A kit threshold may lead straight into another room or a short landing.
    const goal = this.leaving ? (this.home.design.kitPlan ? 0.88 : 1.46) : -0.88;
    if (Math.abs(x) < 0.11 && Math.abs(gap - goal) < 0.12) return;
    // Approach squarely, rather than pressing the capsule against the jamb.
    const side = this.leaving ? -1 : 1;
    const dz = (Math.abs(x) > 0.19 && side * gap > 0 ? side * 0.72 : goal) - gap;
    const angle = (this.home.at.turn + door.side) * quarter - player.yaw;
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

// Walk ordinary locomotion targets. Neither assisted travel nor WASD writes
// avatar height: only the physics foot probe can lift the player upstairs.
export class StairWalk {
  private remaining = 10;
  private path: { x: number; z: number }[];
  constructor(
    readonly home: StudioHouse,
    readonly descending: boolean,
  ) {
    this.path = stairPath(home.design);
    if (descending) this.path.reverse();
  }
  steer(player: Pick<PlayerController, 'position' | 'yaw' | 'locomotion'>, input: InputSnapshot, dt: number) {
    this.remaining -= dt;
    if (
      this.remaining < 0 ||
      !inHome(this.home, player.position) ||
      input.moveX ||
      input.moveZ ||
      input.jumpPressed ||
      input.rollPressed ||
      input.ridePressed ||
      input.resetPressed ||
      input.lmbPressed ||
      input.aimHeld ||
      !['grounded', 'crouching'].includes(player.locomotion)
    )
      return;
    const feet = localFeet(this.home, player.position);
    while (this.path.length) {
      const point = this.path[0],
        x = point.x - feet.x,
        z = point.z - feet.z;
      const length = Math.hypot(x, z);
      if (length < 0.068) {
        this.path.shift();
        continue;
      }
      const angle = this.home.at.turn * quarter - player.yaw;
      return {
        ...input,
        moveX: (x * Math.cos(angle) + z * Math.sin(angle)) / length,
        moveZ: (-x * Math.sin(angle) + z * Math.cos(angle)) / length,
        sprint: false,
        walkSpeed: Math.min(2.65, length * 8),
      };
    }
  }
}

/** Ground and upper rooms are mounted only as the player approaches a home. */
export class HomePassage {
  private shutters:ReturnType<typeof roomPlant>[]=[];
  private supply?:NonNullable<StudioHouse["rain"]>["supply"];
  private roof?:ReturnType<typeof rooftop>;
  private gates: { body: SandboxBody; opening: number; frame: ReturnType<typeof entryFrame> }[] = [];
  private furniture: SandboxBody[] = [];
  private signature = '';
  private collisionSignature = '';
  private items: Furnishing[] = [];
  private room?: T.Group;
  private upper?: T.Group;
  private upperBlend = 0;
  private readonly upperPaint = new Map<T.Material, boolean>();
  private opening = 0;
  private blend = 0;
  private readonly sight = new RoomSight();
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
    if (!tiles)
      this.gates = entrances(home.design).map((site) => {
        const gate = walkableDoor(site);
        return {
          body: this.box(gate.x, gate.y, gate.z, gate.w, gate.h, gate.d, '门扇', gate.yaw),
          opening: 0,
          frame: entryFrame(site),
        };
      });
    shell.traverse((o) => {
      if (o instanceof T.Mesh) for (const m of [o.material].flat()) this.materials.add(m);
    });
    this.sync(home.items);
  }
  private box(x: number, y: number, z: number, w: number, h: number, d: number, name: string, yaw = 0) {
    const centre = new T.Vector3(x, y, z).applyQuaternion(this.shell.quaternion).add(this.shell.position);
    return this.physics.addStaticBox(
      centre,
      new T.Vector3(w / 2, h / 2, d / 2),
      null,
      '室内 · ' + name,
      [],
      yaw
        ? this.shell.quaternion
            .clone()
            .multiply(new T.Quaternion().setFromAxisAngle(T.Object3D.DEFAULT_UP, yaw))
        : this.shell.quaternion,
    );
  }
  sync(items: Furnishing[]) {
    const signature = JSON.stringify(items);
    if (signature === this.signature) return false;
    this.signature = signature;
    this.items = items;
    this.releaseRoom();
    // Switching a light or record does not move solid furniture or the capsule.
    const collision = JSON.stringify(items.map((f) => [f.kind, f.x, f.z, furnitureDegrees(f), f.level]));
    if (collision === this.collisionSignature) return true;
    this.collisionSignature = collision;
    for (const b of this.furniture) this.physics.retireBody(b);
    this.furniture = [];
    for (const f of items) {
      if (f.kind === 'rug') continue;
      const { w, d } = furniture[f.kind],
        h = furnitureHeights[f.kind];
      this.furniture.push(
        this.box(f.x, (f.level ? upperFloor : floor) + h / 2, f.z, w, h, d, f.kind, furnitureYaw(f)),
      );
    }
    return true;
  }
  private skyLights: ReturnType<typeof addRoomLighting>[] = [];
  private lightAge = 0;
  private waterViews: ReturnType<typeof indoorRain>[] = [];
  illuminate(sky: SkySample, feet: Vec3Like, dt: number) {
    if (!this.room?.visible) return;
    this.lightAge += dt;
    if (this.lightAge < 0.066) return;
    this.lightAge = 0;
    const point = localFeet(this.home, feet),
      level = homeLevel(this.home, feet);
    this.skyLights[0]?.(sky, level ? undefined : point);
    if (this.upper?.visible) this.skyLights[1]?.(sky, level ? point : undefined);
  }
  private electric = 3;
  private wires?:import('../sim/houseWiring').Wiring;
  private mountRoom(level = 0) {
    const {design,items} = this.home.rain?.board ? poweredLayout(this.home) : {design:this.home.design,items:this.items};
    const room = buildInterior(design, level, true);
    room.position.copy(this.shell.position);
    room.position.y += level ? upperFloor : floor;
    room.quaternion.copy(this.shell.quaternion);
    for (const f of items) {
      if (f.level !== level) continue;
      const model = buildFurniture(f.kind, this.home.design.decor, f.level, f);
      paintAppliance(model, f);
      model.userData.furnitureIndex = items.indexOf(f);
      model.position.set(f.x, 0, f.z);
      model.rotation.y = furnitureYaw(f);
      room.add(model);
    }
    if(!this.tiles)this.shutters[level]=roomPlant(room,this.home,level);
    this.skyLights[level] = addRoomLighting(room, design, items, level, [], true);
    if (!this.tiles) this.waterViews[level] = indoorRain(room, this.home, level);
    this.lightAge = 1;
    room.name = '实景室内 ' + this.home.id;
    this.physics.scene.add(room);
    room.updateMatrixWorld(true);
    if (level) {
      room.name += ' · 二层';
      const duplicate = room.getObjectByName('stair-descent');
      if (duplicate) duplicate.visible = false;
      room.traverse((o) => {
        if (o instanceof T.Mesh) for (const m of [o.material].flat()) this.upperPaint.set(m, m.transparent);
      });
      return (this.upper = room);
    }
    return (this.room = room);
  }
  private releaseRoom() {
    this.shutters.length=0;
    this.skyLights = [];
    this.waterViews = [];
    this.sight.restore();
    if (this.upper) {
      this.upper.removeFromParent();
      disposeYardParts(this.upper);
      this.upper = undefined;
      this.upperPaint.clear();
    }
    if (!this.room) return;
    this.room.removeFromParent();
    disposeYardParts(this.room);
    this.room = undefined;
  }
  dispose(live: boolean) {
    this.roof?.dispose(live);
    roomTravel(this.home,0);
    this.releaseRoom();
    this.gates.forEach((_, i) => gateTravel(this.home, i, false));
    if (this.tiles) for (const tile of this.tiles) tile.visible = true;
    if (live) {
      for (const gate of this.gates) this.physics.retireBody(gate.body);
      for (const b of this.furniture) this.physics.retireBody(b);
    }
  }
  update(feet: Vec3Like, dt: number, walking: boolean) {
    this.sight.restore();
    if(!this.tiles && this.home.rain?.plant) (this.roof??=rooftop(this.shell,this.home,this.materials,this.physics))(dt,this.physics.climate.state.wind);
    const mask=Number(energized(this.home,0))+2*Number(energized(this.home,1));
    if(this.supply!==this.home.rain?.supply||this.electric!==mask||this.wires!==this.home.rain?.wiring){this.supply=this.home.rain?.supply;this.wires=this.home.rain?.wiring;this.electric=mask; this.releaseRoom();}
    // Never skip ongoing transitions, powered roof changes or forced openings.
    if(!walking&&!this.opening&&!this.blend&&outsideReach(this.home,feet)){
      const modes=this.home.rain?.modes;
      if(!modes||!this.gates.some((_,i)=>modes['d'+i]==='open'))return;
    }
    const { x, gap, y, door } = gateOffset(this.home, feet);
    const inside = inHome(this.home, feet);
    if(this.home.design.dividers?.length)roomTravel(this.home,homeLevel(this.home,feet),inside?localFeet(this.home,feet):undefined);
    const crossing = Math.abs(x) < 1.04 && Math.abs(gap + 0.17) < 0.68 && y < 2.52 && y > -0.4;
    const near = walking || crossing || (Math.abs(x) < 1.04 && Math.abs(gap) < 1.6 && Math.abs(y) < 1.4);
    if (!near && !inside && !this.opening && !this.blend &&
        !this.gates.some((_, i) => this.home.rain?.modes['d' + i] === 'open')) return;
    // A proximity trigger belongs to one threshold. Finish closing the previous
    // pair independently when the visitor crosses the room or changes direction.
    this.opening = this.gates.length ? 0 : Number(near);
    for (const [i, gate] of this.gates.entries()) {
      const same = gate.frame.x === door.x && gate.frame.z === door.z;
      const mode = this.home.rain?.modes['d' + i];
      // Keep an occupied threshold free until the capsule clears both leaves.
      const active = mode === 'open' || (same && (walking || (crossing && Math.abs(gap + .17) < .56 && gate.opening >= .67) ||
        (near && mode !== 'closed')));
      const value =
        active && crossing && same ? 1 : T.MathUtils.clamp(gate.opening + (active ? 1 : -1) * dt * 5, 0, 1);
      this.opening = Math.max(this.opening, value);
      if (value === gate.opening) continue;
      gate.opening = value;
      setDoorOpen(this.shell, value, i);
      const closed = value < 0.67;
      gateTravel(this.home, i, !closed);
      if (gate.body.collider.isEnabled() !== closed) {
        gate.body.collider.setEnabled(closed);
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
      const fading = opacity < 1 || m.userData.glass === true;
      if (m.transparent !== fading) {
        m.transparent = fading;
        m.needsUpdate = true;
      }
      m.opacity = opacity;
    }
    if (hasStairs(this.home.design)) {
      const upstairs = inside && homeLevel(this.home, feet) === 1;
      this.upperBlend = T.MathUtils.damp(this.upperBlend, upstairs ? 1 : 0, 14, dt);
      if (this.upperBlend < 0.003 || !this.blend) this.upperBlend = 0;
      if (this.upperBlend > 0.997) this.upperBlend = 1;
      if (this.upperBlend) {
        const upper = this.upper ?? this.mountRoom(1);
        upper.visible = true;
        for (const [mat, original] of this.upperPaint) {
          const fading = original || this.upperBlend < 1;
          if (mat.transparent !== fading) {
            mat.transparent = fading;
            mat.needsUpdate = true;
          }
          mat.opacity = this.upperBlend;
        }
      } else if (this.upper) this.upper.visible = false;
    }
    if (inside || this.opening || this.blend) {
      const room = this.room ?? this.mountRoom();
      // Kit tiles share their materials with neighbouring rooms. Swap only these
      // roots, keeping their original solids and permanently open door frames.
      room.visible = !this.tiles || this.blend > 0.2;
      this.shutters[0]?.(dt); if(this.upper?.visible)this.shutters[1]?.(dt);
      this.waterViews[0]?.(this.physics.climate.state, dt, this.gates);
      if (this.upper?.visible) this.waterViews[1]?.(this.physics.climate.state, dt, this.gates);
      if (this.tiles) for (const tile of this.tiles) tile.visible = !room.visible;
    } else if (this.room) {
      this.room.visible = false;
      if (this.tiles) for (const tile of this.tiles) tile.visible = true;
    }
  }
  frame(
    player: Pick<PlayerController, 'camera' | 'yaw' | 'position' | 'pitch'> &
      Partial<Pick<PlayerController, 'seated' | 'group'>>,
  ) {
    if (!this.room || !this.blend) return;
    const { camera, yaw, position } = player;
    const d = this.home.design;
    const view = this.view.copy(camera);
    const lift = hasStairs(d)
      ? T.MathUtils.smoothstep(position.y - this.shell.position.y, floor, upperFloor)
      : 0;
    // Very long assembled galleries can span 32 bays. Follow the operator
    // instead of fitting the full length and shrinking the avatar to a dot.
    const [front, right, back, left] = extensions(d);
    const diagonal = Math.hypot(d.width + left + right, d.depth + front + back);
    const follow = d.kitPlan ? Math.min(1, 13 / diagonal) : 1;
    const distance = Math.max(5.1, (diagonal * follow * (0.95 + lift * 0.105)) / Math.min(1, camera.aspect));
    this.target.copy(position).lerp(this.shell.position, (0.65 + lift * 0.21) * follow);
    if (hasStairs(d)) {
      // Follow the continuous climb while keeping the room centre in view.
      this.target.y =
        this.shell.position.y + Math.min(upperFloor, Math.max(floor, position.y - this.shell.position.y));
    }
    if ((d.sideDecks || d.balcony) && lift > 0) {
      const dx = lift * (right - left) * 0.5,
        dz = lift * (front - back) * 0.5;
      const s = Math.sin(this.home.at.turn * quarter),
        c = Math.cos(this.home.at.turn * quarter);
      this.target.x += dx * c + dz * s;
      this.target.z += dz * c - dx * s;
    }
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
    for (const storey of [this.room, this.upper])
      if (storey?.visible)
        for (const wall of storey.children) {
          const side = wall.userData.wall;
          if (side === undefined) continue;
          const dx = local.x - wall.position.x,
            dz = local.z - wall.position.z;
          const behind = dz * Math.cos(side * quarter) + dx * Math.sin(side * quarter) > -0.12;
          wall.visible = this.blend < 0.1 || !behind;
        }
    if (this.blend > 0.5) {
      const seated = player.seated && !!player.group;
      this.sight.reveal(view, seated ? player.group!.position : position, [this.room, this.upper], seated);
    }
    if (this.blend) return view;
  }
}
