import { localSurface, topOf } from '../sim/surface';
import { furnitureYaw, gapSquared, footprint } from '../sim/furniturePose';
import { studySky } from '../world/WindowLight';
import { addRoomLighting, paintAppliance } from '../world/HomeFurniture';
import { entryFrame, hitsDivider } from '../sim/floorPlan';
import { RoomSight } from '../world/RoomSight';
import { upperContains } from '../sim/upperPlan';
import { hasStairs, studioFloor, upperFloor, stairPath, inStairwell } from '../sim/studioStairs';
import { courtyardModel } from '../world/Courtyard';
import type { Courtyard } from '../sim/courtyard';
import * as T from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { buildExterior } from '../world/StudioExterior';
import { buildFurniture, buildInterior } from '../world/StudioInterior';
import { roomContains, roomDoor } from '../sim/roomPlan';
import { furniture, type Furnishing, type StudioDesign, type FurnitureKind } from '../sim/studio';

const up = new T.Vector3(0, 1, 0);
const ground = new T.Plane(up, 0);
const quarter = Math.PI / 2;
const defaultYaw = 0.61;
function dispose(root: T.Object3D) {
  root.removeFromParent();
  root.traverse((o) => {
    if (o instanceof T.Mesh || o instanceof T.Line) {
      o.geometry.dispose();
      for (const m of [o.material].flat()) m.dispose();
    }
  });
}

// The workshop is a paused, on-demand diorama. It never moves a live body or
// changes the main camera, weather, render scale, or the operator's skeleton.
export class StudioStage {
  private readonly renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
  private readonly camera = new T.OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
  private readonly scene = new T.Scene();
  private readonly sight = new RoomSight();
  private readonly ray = new T.Raycaster();
  private readonly sun = new T.DirectionalLight(0xffe7bb, 2.18);
  private readonly ground = new T.Mesh(
    new T.PlaneGeometry(60, 60),
    new T.ShadowMaterial({ opacity: 0.19, color: 0x2c4440 }),
  );
  private readonly cache = new Map<string, string>();
  private model = new T.Group();
  private props: T.Group[] = [];
  private ghost?: T.Group;
  private avatar?: T.Object3D;
  private outline?: T.Box3Helper;
  private dimensions = new T.Vector3();
  private centre = new T.Vector3();
  private design?: StudioDesign;
  private layout: Furnishing[] = [];
  private level = 0;
  private width = 0;
  private height = 0;
  private inside = false;
  private needsDraw = false;
  private stride = 0;
  yaw = defaultYaw;
  pitch = 0.48;
  zoom = 1;
  bounds = false;
  sky = 0;
  constructor(
    private host: HTMLElement,
    private hero: T.Group,
  ) {
    const r = this.renderer;
    r.setPixelRatio(Math.min(devicePixelRatio, 1.65));
    r.shadowMap.enabled = true;
    r.shadowMap.type = T.PCFSoftShadowMap;
    this.sun.position.set(-5, 10, 6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.2, far: 35 });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.017;
    const rim = new T.DirectionalLight(0xffedae, 0.82);
    rim.position.set(3, 4, -5);
    this.ground.rotation.x = -quarter;
    this.ground.position.y = -0.013;
    this.ground.receiveShadow = true;
    this.scene.add(new T.HemisphereLight(0xfff7eb, 0xc3d1dc, 1.96), this.sun, rim, this.ground);
    host.prepend(r.domElement);
  }
  resetCamera(inside = this.inside) {
    const upper = inside && this.level === 1;
    this.yaw = upper ? -defaultYaw : defaultYaw;
    this.pitch = upper ? 0.87 : inside ? 0.63 : 0.48;
    this.zoom = 1;
    this.dirty();
  }
  private dirty() {
    this.needsDraw = true;
  }
  clear() {
    this.sight.restore();
    this.clearGhost();
    this.removeHero();
    dispose(this.model);
    for (const p of this.props) dispose(p);
    this.props = [];
    if (this.outline) dispose(this.outline);
    this.outline = undefined;
    this.design = undefined;
    this.renderer.domElement.hidden = true;
    this.needsDraw = false;
  }
  private removeHero() {
    if (!this.avatar) return;
    this.avatar.removeFromParent();
    // Geometries and textures belong to the actual player.
    this.avatar.traverse((o) => {
      if (o instanceof T.SkinnedMesh) o.skeleton.dispose();
    });
    this.avatar = undefined;
  }
  private frameModel(o: T.Object3D) {
    const box = new T.Box3().setFromObject(o);
    box.getSize(this.dimensions);
    box.getCenter(this.centre);
    return box;
  }
  show(d: StudioDesign, items: Furnishing[] | undefined, level = 0, walk = false, yard?: Courtyard) {
    const inside = !!items;
    const reset =
      inside !== this.inside ||
      (inside &&
        this.level !== level &&
        Math.abs(this.yaw) === defaultYaw &&
        (this.pitch === 0.63 || this.pitch === 0.87));
    this.level = level;
    if (reset) this.resetCamera(inside);
    this.clear();
    this.inside = inside;
    this.design = d;
    this.renderer.domElement.hidden = false;
    this.ground.visible = !inside;
    const sky=studySky[this.sky];
    this.sun.intensity=inside?[1.68,.96,.28][this.sky]:2.18;
    this.sun.color.setHex(inside?[0xffe7bb,0xffa259,0x95baff][this.sky]:0xffe7bb);
    if(inside)this.sun.position.copy(sky.dir).normalize().multiplyScalar(14);
    else this.sun.position.set(-5,10,6);
    this.model = yard ? courtyardModel(yard) : inside ? buildInterior(d, level) : buildExterior(d);
    this.scene.add(this.model);
    const box = this.frameModel(this.model);
    if (!inside) {
      this.outline = new T.Box3Helper(box.expandByScalar(0.04), 0x1c7768);
      this.scene.add(this.outline);
    }
    this.layout = items ?? [];
    this.layout.forEach((f, i) => {
      if (f.level !== level) return;
      const p = buildFurniture(f.kind, this.design?.decor, f.level, f);
      paintAppliance(p, f);
      p.userData.index = i;
      p.position.set(f.x, 0, f.z);
      p.rotation.y = furnitureYaw(f);
      this.scene.add(p);
      this.props.push(p);
    });
    if (inside) addRoomLighting(this.model, d, this.layout, level, this.props,true)?.(sky);
    if (inside && d.atrium && level === 1) {
      // Frame the upper plate first. Through the void, show the real lower
      // fittings, without letting them intercept clicks on the upper floor.
      const lower = buildInterior(d, 0);
      lower.position.y = studioFloor - upperFloor;
      for (const f of this.layout)
        if (!f.level) {
          const prop = buildFurniture(f.kind, d.decor, 0, f);
          paintAppliance(prop, f);
          prop.position.set(f.x, 0, f.z);
          prop.rotation.y = furnitureYaw(f);
          lower.add(prop);
        }
      addRoomLighting(lower, d, this.layout, 0,[],true)?.(sky);
      lower.userData.below = true;
      const duplicate = this.model.getObjectByName('stair-descent');
      if (duplicate) duplicate.visible = false;
      this.model.add(lower);
    }
    if (walk) this.addHero();
    this.dirty();
  }
  private addHero() {
    const a = clone(this.hero);
    const door = roomDoor(this.design!);
    if (this.level && hasStairs(this.design!)) {
      const { x, z } = stairPath(this.design!)[2];
      a.position.set(x, 0, z);
    } else {
      const pos = this.design!.entryWall
        ? entryFrame(this.design!).point(0, -0.85)
        : { x: door.x, z: door.z - 0.85 };
      a.position.set(pos.x, 0, pos.z);
    }
    a.rotation.set(0, Math.PI * 0.86 + (this.level ? 0 : entryFrame(this.design!).yaw), 0);
    a.visible = true;
    a.scale.setScalar(0.88);
    this.avatar = a;
    this.scene.add(a);
  }
  private passable(x: number, z: number) {
    const d = this.design!;
    if (
      hitsDivider(d, this.level, x, z, 0.4) ||
      !(this.level ? upperContains : roomContains)(d, x, z, 0.48) ||
      (hasStairs(d) && inStairwell(d, x, z, 0.32))
    )
      return false;
    return !this.layout.some((f) => {
      if (f.level !== this.level || f.kind === 'rug') return false;
      return gapSquared(footprint(f), x, z) < 0.4 ** 2;
    });
  }
  step(dx: number, dz: number, dt: number) {
    const a = this.avatar;
    if (!a) return;
    if (!dx && !dz) {
      if (a.position.y !== 0) {
        a.position.y = 0;
        this.dirty();
      }
      return;
    }
    const v = new T.Vector3(dx, 0, dz)
      .normalize()
      .applyAxisAngle(up, this.yaw)
      .multiplyScalar(Math.min(dt, 0.05) * 2.9);
    const p = a.position;
    if (this.passable(p.x + v.x, p.z)) p.x += v.x;
    if (this.passable(p.x, p.z + v.z)) p.z += v.z;
    a.rotation.y = Math.atan2(-v.x, -v.z);
    this.stride += dt * 13;
    p.y = Math.abs(Math.sin(this.stride)) * 0.042;
    this.dirty();
  }
  private project(width: number, height: number, preview = false) {
    const a = width / height;
    const { x, y, z } = this.dimensions;
    const yaw = preview ? defaultYaw : this.yaw,
      pitch = preview ? 0.48 : this.pitch;
    const sin = Math.abs(Math.sin(yaw)),
      cos = Math.abs(Math.cos(yaw));
    const visibleWidth = x * cos + z * sin;
    const visibleHeight = y * Math.cos(pitch) + (z * cos + x * sin) * Math.sin(pitch);
    const half =
      (Math.max(visibleHeight, visibleWidth / a) * (preview ? 0.56 : 0.64)) / (preview ? 1 : this.zoom);
    const c = this.camera;
    Object.assign(c, { left: -half * a, right: half * a, top: half, bottom: -half });
    c.far = Math.max(100, Math.hypot(x, z) * 2.5);
    c.position.setFromSphericalCoords(Math.max(32, Math.hypot(x, z)), quarter - pitch, yaw).add(this.centre);
    c.lookAt(this.centre);
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
    if (!preview && this.inside) {
      for (const obj of this.model.children.flatMap((child) =>
        child.userData.below ? child.children : [child],
      )) {
        const side = obj.userData.wall;
        if (side !== undefined) obj.visible = pitch < 1.48 && Math.cos(yaw - side * quarter) < -0.02;
      }
    }
  }
  draw(force = false) {
    const w = this.host.clientWidth,
      h = this.host.clientHeight;
    if (!w || !h || !this.design) return;
    if (w !== this.width || h !== this.height) {
      this.width = w;
      this.height = h;
      this.renderer.setSize(w, h, false);
      this.dirty();
    }
    if (!this.needsDraw && !force) return;
    if (this.outline) this.outline.visible = this.bounds;
    this.project(w, h);
    this.sight.restore();
    if (this.avatar) {
      this.scene.updateMatrixWorld(true);
      this.sight.reveal(this.camera, this.avatar.position, [this.model, ...this.props]);
    }
    this.renderer.render(this.scene, this.camera);
    this.needsDraw = false;
  }
  thumb(design: StudioDesign | Courtyard | FurnitureKind) {
    const key = JSON.stringify(design);
    const cached = this.cache.get(key);
    if (cached) return cached;
    const item =
      typeof design === 'string'
        ? buildFurniture(design)
        : 'parts' in design
          ? courtyardModel(design)
          : design.kitPlan
            ? buildInterior(design, 0)
            : buildExterior(design);
    for (const o of item.children)
      if (o.userData.wall !== undefined) o.visible = Math.cos(defaultYaw - o.userData.wall * quarter) < -0.02;
    const box = this.dimensions.clone(),
      centre = this.centre.clone();
    const visible = this.scene.children.filter((o) => !(o instanceof T.Light) && o.visible);
    visible.forEach((o) => (o.visible = false));
    this.scene.add(item);
    this.frameModel(item);
    this.project(136, 96, true);
    const r = this.renderer;
    r.setSize(136, 96, false);
    r.shadowMap.enabled = false;
    r.render(this.scene, this.camera);
    const url = r.domElement.toDataURL();
    r.shadowMap.enabled = true;
    dispose(item);
    visible.forEach((o) => (o.visible = true));
    this.dimensions.copy(box);
    this.centre.copy(centre);
    this.width = 0;
    if (this.cache.size >= 64) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, url);
    return url;
  }
  private aim(e: PointerEvent | MouseEvent) {
    const r = this.host.getBoundingClientRect();
    this.ray.setFromCamera(
      new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2),
      this.camera,
    );
  }
  pick(e: PointerEvent | MouseEvent) {
    this.aim(e);
    const hit = this.ray.intersectObjects(this.props, true)[0];
    let obj: T.Object3D | undefined = hit?.object;
    while (obj && obj.userData.index === undefined) obj = obj.parent ?? undefined;
    return (obj?.userData.index ?? -1) as number;
  }
  surfaceHit(e: PointerEvent | MouseEvent) {
    const index = this.pick(e),
      item = this.layout[index];
    const top = item && topOf(item);
    if (!top) return;
    const hit = this.ray.ray.intersectPlane(new T.Plane(up, -top.y), new T.Vector3());
    if (!hit) return;
    const p = localSurface(item, hit);
    if (Math.abs(p.x) <= 0.76 && Math.abs(p.z) <= top.depth / 2 + 0.01) return { ...p, index };
  }
  point(e: PointerEvent | MouseEvent) {
    this.aim(e);
    return this.ray.ray.intersectPlane(ground, new T.Vector3());
  }
  clearGhost() {
    if (this.ghost) dispose(this.ghost);
    this.ghost = undefined;
    this.props.forEach((p) => (p.visible = true));
    this.dirty();
  }
  preview(input: Furnishing[] | Furnishing, bad: boolean, selection: number[] | number) {
    const moving = Array.isArray(selection) ? selection : [selection];
    const members = Array.isArray(input) ? input : [input];
    const signature = JSON.stringify(members.map((f) => [f.kind, f.surface]));
    if (this.ghost?.name !== signature) {
      this.clearGhost();
      this.ghost = new T.Group();
      this.ghost.name = signature;
      this.scene.add(this.ghost);
      for (const f of members) {
        const g = buildFurniture(f.kind, this.design?.decor, f.level, f);
        g.name = f.kind;
        const s = furniture[f.kind];
        const base = new T.Mesh(
          new T.BoxGeometry(s.w + 0.045, 0.025, s.d + 0.045),
          new T.MeshBasicMaterial({ transparent: true, opacity: 0.66, depthWrite: false }),
        );
        base.name = 'marker';
        base.position.y = 0.059;
        g.add(base);
        this.ghost.add(g);
      }
    }
    for (const p of this.props) p.visible = !moving.includes(p.userData.index);
    this.ghost.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.material.color.setHex(
          o.name === 'marker' ? (bad ? 0xfc5c49 : 0x19d49e) : bad ? 0xff6666 : 0xeeffef,
        );
      }
    });
    this.ghost.children.forEach((obj, i) => {
      const f = members[i];
      obj.position.set(f.x, 0.073, f.z);
      obj.rotation.y = furnitureYaw(f);
    });
    this.dirty();
  }
}
