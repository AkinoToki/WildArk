import { it, expect, vi } from 'vitest';
import * as T from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { rooftop } from '../src/recovery/world/HousePlant';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { newHomestead } from '../src/recovery/sim/homestead';
import { connect, validWiring } from '../src/recovery/sim/houseWiring';
import { remapWater, tickRunoff } from '../src/recovery/sim/homeWater';
import {
  auditRoof,
  craftRoof,
  place,
  repairRoof,
  unitsFor,
  serviceLife,
  frame,
  validRoof,
  roofIssue,
  freshUnit,
} from '../src/recovery/sim/roofPlan';
function setup() {
  const h = newHomestead(),
    s: StudioHouse = {
      id: 1,
      at: { x: 45, y: 0, z: 4, turn: 1 },
      design: { ...preset(), width: 7, depth: 5 },
      items: [],
    };
  h.studios = [s];
  const p = connect(s);
  p.hybrid = false;
  p.solar = p.wind = true;
  unitsFor(s);
  return { s, h, p };
}
it('blocks the ridge, existing chimney, other machines and unsupported edges on concave roofs', () => {
  const { s, p } = setup();
  const list = p.units!,
    a = list[0];
  expect(validRoof(s)).toBe(true);
  expect(place(s, 0, { x: 0, z: 1 })).toContain('屋脊');
  expect(place(s, 0, { x: 3, z: 0 })).toContain('超出');
  expect(place(s, 0, list[1].at)).toContain('间距');
  expect(place(s, 0, { x: s.design.seed % 2 ? -2 : 2, z: -1.25 })).toContain('构件');
  expect(
    roofIssue(
      {
        ...s.design,
        roof: 'flat',
        outline: [
          { x: -3, z: -3 },
          { x: 3, z: -3 },
          { x: 3, z: 3 },
          { x: 0.25, z: 3 },
          { x: 0.25, z: 0 },
          { x: -0.25, z: 0 },
          { x: -0.25, z: 3 },
          { x: -3, z: 3 },
        ],
      },
      [],
      a,
      { x: 0, z: 1 },
    ),
  ).toContain('超出');
  expect(validRoof(s)).toBe(true);
  list[1].at = a.at;
  expect(validRoof(s)).toBe(false);
});
it('takes missing materials from storage, idles broken equipment, and retains wear through packing and teardown', () => {
  const { s, h, p } = setup();
  h.cargo.wood = h.cargo.metal = 0;
  h.locker = { wood: 2, metal: 2 };
  expect(craftRoof(h, s, 'solar')).toContain('完成');
  expect(h.locker).toEqual({ wood: 1, metal: 1 });
  expect(craftRoof(h, s, 'wind')).toContain('不足');
  expect(h.locker).toEqual({ wood: 1, metal: 1 });
  expect(auditRoof(h, { ...h.cargo })).toBe(true);
  const x = s.design.seed % 2 ? 2 : -2;
  expect(place(s, 2, { x, z: -1.25 })).toContain('安装');
  const tick = () => tickRunoff(h, { rain: 0, wind: 1 });
  tick();
  expect(p.produced).toBe(82);
  p.units![2].age = serviceLife;
  tick();
  expect(p.produced).toBe(132);
  expect(repairRoof(h, s, 2)).toContain('完成');
  tick();
  expect(p.produced).toBe(214);
  expect(validWiring(s)).toBe(true);
  place(s, 2);
  expect(p.units![2].age).toBe(1);
  remapWater(h, s);
  h.studios = [];
  expect(h.roofStock?.[0].age).toBe(1);
  expect(auditRoof(h, { ...h.cargo })).toBe(true);
  h.ledger.roof!.solar++;
  expect(auditRoof(h, { ...h.cargo })).toBe(false);
});
it('updates real Rapier contacts on a turned shell after relocation and disposal', async () => {
  const physics = new PhysicsWorld(new T.Scene(), {
    onFloatingNumber: vi.fn(),
    onReactionLog: vi.fn(),
    onSound: vi.fn(),
    onImpact: vi.fn(),
    onSpRefill: vi.fn(),
  });
  await physics.init();
  try {
    const { s, p } = setup(),
      shell = new T.Group();
    shell.position.set(45, 0, 4);
    shell.rotation.y = Math.PI / 2;
    const update = rooftop(shell, s, new Set(), physics);
    const hit = (site: T.Vector3) => {
      update(0.1, 1);
      physics.world.updateSceneQueries();
      return !!physics.world.intersectionWithShape(
        site,
        { x: 0, y: 0, z: 0, w: 1 },
        new RAPIER.Capsule(0.25, 0.16),
      );
    };
    const spot = (i: number) => {
      const u = p.units![i],
        { x, y, z } = frame(s.design, u, u.at!);
      return new T.Vector3(x, y + (i ? 1 : 0), z).applyQuaternion(shell.quaternion).add(shell.position);
    };
    const old = spot(0);
    expect(hit(old)).toBe(true);
    expect(hit(spot(1))).toBe(true);
    expect(place(s, 0, { x: s.design.seed % 2 ? 2 : -2, z: -1.25 }, 1)).toContain('安装');
    expect(hit(old)).toBe(false);
    expect(hit(spot(0))).toBe(true);
    place(s, 0);
    expect(hit(old)).toBe(false);
    update.dispose(true);
    physics.world.updateSceneQueries();
    expect(physics.world.colliders.len()).toBe(0);
  } finally {
    physics.world.free();
  }
});
