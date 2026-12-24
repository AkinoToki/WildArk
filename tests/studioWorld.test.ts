import { roofGarden } from "../src/recovery/view/StudioPlans";
import { describe, it, expect, vi } from 'vitest';
import * as T from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { newHomestead } from '../src/recovery/sim/homestead';
import { buildStudio, preset, studioDoor, type StudioDesign, type StudioHouse } from '../src/recovery/sim/studio';
import { HomesteadScene } from '../src/recovery/world/HomesteadScene';
import { walkableSolids } from '../src/recovery/world/StudioExterior';
import { ShoreChannel, shoreMouth, vacant } from '../src/recovery/world/ShoreChannel';
import { RecoveryController } from '../src/recovery/world/RecoveryController';
import { SandboxArena } from '../src/sandbox/SandboxArena';
import { createProceduralMaterials } from '../src/visuals/ProceduralMaterials';

const cabin: StudioDesign = {
  kind: 'cabin', width: 5, depth: 4, floors: 1, seed: 7, palette: 0,
  roof: 'gable', windows: 2, awning: true, lamps: true, bend: 0, spacing: 2,
};
async function site(depth = 12) {
  const noop = () => {};
  const physics = new PhysicsWorld(new T.Scene(), {
    onReactionLog: noop, onSound: noop, onFloatingNumber: noop, onSpRefill: noop,
  });
  await physics.init();
  const at = { x: 14, y: 0, z: 28, turn: 0 };
  const point = (x: number, y: number, z: number, turn = 0) =>
    new T.Vector3(x, y, z).applyAxisAngle(T.Object3D.DEFAULT_UP, turn * Math.PI / 2).add(at);
  physics.addStaticBox(point(0, -0.5, 0), new T.Vector3(12, 0.5, depth), null, '地面');
  const scene = new HomesteadScene(physics), h = newHomestead();
  scene.sync(h);
  const initialCount = physics.world.colliders.len();
  const probe = (turn = 0, d = cabin) => scene.probeStudio(h, point(0, 0, -5), d, 14.09, 27.92, turn);
  return { physics, at, scene, point, h, initialCount, probe };
}

describe('Studio plans in the live Rapier world', () => {
  it('fits the starter cabin on the playable service court and preserves access to its door', async () => {
    const { physics, scene, h } = await site();
    const noop = () => {};
    const gradient = () => ({ addColorStop: noop });
    const ctx = new Proxy({
      createLinearGradient: gradient, createRadialGradient: gradient,
      getImageData: () => ({ data: new Uint8Array(0) }),
    }, { get: (obj, key) => Reflect.get(obj, key) ?? noop });
    vi.stubGlobal('Path2D', class {});
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
    try {
      new SandboxArena(physics.scene, physics, createProceduralMaterials()).rebuild();
      const ctrl = new RecoveryController(physics, {}, null);
      ctrl.mount(false);
      scene.sync(h);
      physics.world.updateSceneQueries();
      const feet = new T.Vector3(53.48, 0, 1.32);
      const d = preset();
      expect(scene.probeStudio(h, feet, preset('lodge'), 45.25, 5.5, 0).reason).toBe('');
      const sky = roofGarden(preset(), 'sky');
      expect(scene.probeStudio(h, feet, sky, 45.25, 5.5, 3).reason).toBe('');
      expect(scene.probeStudio(h, feet, sky, 44.5, 5.5, 1).reason).toBe('');
      const large = { ...d, width: 10, depth: 8 };
      expect(scene.probeStudio(h, feet, large, 42.5, 5, 0).reason).toContain('范围');
      expect(scene.probeStudio(h, feet.clone().setX(50.5), large, 42.5, 5, 0).reason).toBe('');
      const { at, reason } = scene.probeStudio(h, feet, d, 45, 3.5, 1);
      expect(reason).toBe('');
      expect(buildStudio(h, d, at, feet)).toBe('');
      scene.sync(h);
      expect(scene.canArrive({ ...studioDoor(h.studios![0]), turn: 1 })).toBe(true);
    } finally {
      physics.world.free();
      vi.unstubAllGlobals();
    }
  }, 18000);

  it('keeps restored channel rocks clear of a saved door and the building behind it', async () => {
    const { physics, h } = await site();
    try {
      const at = { x: -6, y: 0, z: 13.5, turn: 2 };
      expect(buildStudio(h, cabin, at, { x: 0, y: 0, z: 13.5 })).toBe('');
      expect(vacant(h, shoreMouth, 1.04, 0.72)).toBe(false);
      const channel = new ShoreChannel(physics);
      channel.mount(h);
      expect(channel.site).not.toEqual(shoreMouth);
      expect(vacant(h, channel.site, 1.04, 0.72)).toBe(true);
      expect(channel.weight).toBeUndefined();
    } finally { physics.world.free(); }
  });

  it('snaps once, checks all footings and the rotated door landing, and rejects loose obstructions', async () => {
    const { physics, point, probe, at } = await site();
    try {
      expect(probe()).toEqual({ at, reason: '' });
      const crate = physics.addDynamicBox(point(2.85, 0.7, 0), new T.Vector3(0.18, 0.7, 0.18),
        new T.Group(), '箱子', ['MovableBody'], 1, 1);
      physics.world.updateSceneQueries();
      expect(probe().reason).toBe('');
      expect(probe(1).reason).toContain('门前');
      expect(probe(3).reason).toBe('');
      crate.body.setTranslation(point(0.6, 1, 0), true);
      physics.world.propagateModifiedBodyPositionsToColliders();
      physics.world.updateSceneQueries();
      expect(probe().reason).toContain('挡住');
    } finally { physics.world.free(); }
  });

  it('requires support beyond the wall at the doorway even if the whole house fits', async () => {
    const { physics, probe } = await site(2.2);
    try {
      expect(probe().reason).toContain('门前');
      expect(probe(1).reason).toContain('悬空');
      expect(probe(0, { ...cabin, kind: 'fence' }).reason).toBe('');
    } finally { physics.world.free(); }
  });

  it.each([0, 1, 2, 3])('keeps the door accessible and retires all rotated solids on turn %i', async (turn) => {
    const { physics, scene, point, h, initialCount, probe } = await site();
    try {
      const { at, reason } = probe(turn);
      expect(reason).toBe('');
      const house: StudioHouse = { id: 1, at, design: { ...cabin }, items: [] };
      h.studios = [house];
      scene.sync(h);
      const count = initialCount + walkableSolids(cabin).length + 2;
      expect(physics.world.colliders.len()).toBe(count);
      expect(scene.canArrive({ ...studioDoor(house), turn })).toBe(true);
      const front = point(0, 1.2, 4, turn);
      const towards = point(0, 1.2, 3, turn).sub(front);
      const trace = () => physics.raycast(front, towards, 5);
      const hit = trace();
      expect(hit?.distance).toBeCloseTo(2.08, 2);
      const root = physics.scene.getObjectByName('营造工坊 1')!;
      expect(root.rotation.y).toBeCloseTo(turn * Math.PI / 2);
      const mesh = root.getObjectByProperty('isMesh', true) as T.Mesh;
      const geometry = vi.spyOn(mesh.geometry, 'dispose');
      const material = vi.spyOn(mesh.material as T.Material, 'dispose');
      house.items.push({ kind: 'plant', level: 0, x: -1, z: -1, turn: 1 });
      scene.sync(h);
      expect(physics.scene.getObjectByName(root.name)).toBe(root);
      expect(trace()?.body).toBe(hit?.body);
      expect(geometry).not.toHaveBeenCalled();
      scene.sync(newHomestead());
      expect(physics.world.colliders.len()).toBe(initialCount);
      expect(root.parent).toBeNull();
      expect(trace()).toBeNull();
      expect(geometry).toHaveBeenCalledTimes(1);
      expect(material).toHaveBeenCalledTimes(1);
      scene.sync(h);
      physics.clearDynamicWorld();
      scene.sync(h);
      expect(trace()?.distance).toBeCloseTo(2.08, 2);
      expect(physics.scene.children.filter(o => o.name === root.name)).toHaveLength(1);
    } finally { physics.world.free(); }
  });

  it('leaves the gallery walkable, then follows a rotated bent fence with real blocking surfaces', async () => {
    const { physics, scene, point, h, at } = await site();
    try {
      const house: StudioHouse = { id: 1, at: { ...at, turn: 1 }, design: preset('gallery'), items: [] };
      h.studios = [house];
      scene.sync(h);
      const along = new T.Vector3(0, 0, -1);
      const side = new T.Vector3(-1, 0, 0);
      expect(physics.raycast(point(0, 1.2, 4), along, 8)).toBeNull();
      expect(physics.raycast(point(2, 1.2, 0), side, 4)?.distance).toBeCloseTo(0.94, 1);
      house.design = { ...preset('fence'), bend: 2 };
      scene.sync(h);
      expect(physics.raycast(point(3, 0.9, 0), side, 4)?.distance).toBeLessThan(1.1);
      expect(physics.raycast(point(3, 0.9, -2.5), side, 4)?.distance).toBeGreaterThan(2.4);
      expect(physics.raycast(point(3, 1.8, 0), side, 4)).toBeNull();
    } finally { physics.world.free(); }
  });

  it('shows the actual design without touching physics and disposes previews on replacement and exit', async () => {
    const { physics, at, scene, initialCount } = await site();
    try {
      const preview = physics.scene.children[0]!;
      scene.previewStudio(cabin, at, false);
      expect(preview.visible).toBe(true);
      const ghost = preview.children[0];
      const mesh = ghost.getObjectByProperty('isMesh', true) as T.Mesh;
      const dispose = vi.spyOn(mesh.geometry, 'dispose');
      scene.previewStudio(cabin, { ...at, x: 15, turn: 1 }, true);
      expect(preview.position.x).toBe(15);
      expect(preview.rotation.y).toBeCloseTo(Math.PI / 2);
      expect(preview.children[0]).toBe(ghost);
      expect(dispose).not.toHaveBeenCalled();
      scene.previewStudio({ ...cabin, seed: 13 }, at, false);
      expect(dispose).toHaveBeenCalledTimes(1);
      expect(preview.children[0]).not.toBe(ghost);
      expect(physics.world.colliders.len()).toBe(initialCount);
      scene.clearPreview();
      expect(preview.visible).toBe(false);
      expect(preview.children).toHaveLength(0);
      scene.previewAt('plot', at, false);
      expect(preview.visible).toBe(true);
      expect(preview.children).not.toContain(ghost);
    } finally { physics.world.free(); }
  });
});

it('supports a projecting deck over a drop but rejects an elevated obstruction', async () => {
  const { physics, point, probe } = await site(3.65);
  try {
    const d = roofGarden(preset(), 'balcony');
    physics.world.updateSceneQueries();
    expect(probe(0, d).reason).toBe('');
    physics.addStaticBox(point(1.55, 3, 3.75), new T.Vector3(.12,.4,.12), null, '梁');
    physics.world.updateSceneQueries();
    expect(probe(0, d).reason).toContain('阳台');
  } finally {
    physics.world.free();
  }
});

import {entryEdge,rectangle} from '../src/recovery/sim/floorPlan';
import {moveDoor} from '../src/recovery/sim/openings';
it('checks both occupied thresholds and the complete landing before a live wall edit',async()=>{
 const {physics,scene,at,point,h}=await site(3);
 try{
  const home={id:1,design:cabin,at,items:[]};
  h.studios=[home];scene.sync(h);
  const corners=rectangle(cabin);
  const frame={...cabin,outline:[...entryEdge(cabin),...corners.slice(1),corners[0]]};
  const side=moveDoor(frame,0,{x:2.5,z:0})!;
  const back=moveDoor(frame,0,{x:0,z:-2})!;
  const feet=point(0,.11,0);
  expect(scene.renovationError(h,home,side,feet)).toBe('');
  expect(scene.renovationError(h,home,side,point(0,.11,1.95))).toContain('门槛');
  expect(scene.renovationError(h,home,side,point(2.5,0,0))).toContain('门槛');
  expect(scene.renovationError(h,home,back,feet)).toContain('落脚');
  physics.addStaticBox(point(4,.65,0),new T.Vector3(.18,.65,.2),null,'门前障碍');
  physics.world.updateSceneQueries();
  expect(scene.renovationError(h,home,side,feet)).toContain('落脚');
  expect(home.design).toEqual(cabin);
 }finally{physics.world.free()}
});
