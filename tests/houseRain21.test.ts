import { it, expect, vi } from 'vitest';
import * as T from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { RainField } from '../src/visuals/RainField';
import { rainRoof } from '../src/visuals/WeatherGround';
import { newHomestead, tickHomestead, place } from '../src/recovery/sim/homestead';
import { preset } from '../src/recovery/sim/studio';
import { roofGarden } from '../src/recovery/view/StudioPlans';
import { deckBox } from '../src/recovery/sim/upperPlan';
import { houseRain } from '../src/recovery/world/HouseRain';
import { HomesteadScene } from '../src/recovery/world/HomesteadScene';

const at = { x: 35, y: 0, z: 32, turn: 0 };
it.each([0, 1, 2, 3])('follows the actual concave roof at turn %i and leaves the notch open', (turn) => {
  const h = newHomestead(),
    design = {
      ...preset(),
      roof: 'flat' as const,
      outline: [
        { x: -3, z: -3 },
        { x: 3, z: -3 },
        { x: 3, z: 0 },
        { x: 0, z: 0 },
        { x: 0, z: 3 },
        { x: -3, z: 3 },
      ],
    };
  h.studios = [{ id: 1, design, at: { ...at, turn }, items: [] }];
  const cover = houseRain(h);
  const point = (x: number, z: number) =>
    new T.Vector3(x, 1, z).applyAxisAngle(new T.Vector3(0, 1, 0), (turn * Math.PI) / 2).add(at);
  expect(cover.protectedAt(point(-1, 1))).toBe(true);
  expect(cover.protectedAt(point(1, 1))).toBe(false);
  expect(cover.drops.length).toBeGreaterThan(10);
  for (const p of cover.drops) expect(cover.protectedAt(p)).toBe(false);
});
it('keeps an open upper terrace wet but its underside dry and catches runoff', () => {
  const h = newHomestead(),
    design = roofGarden(preset(), 'balcony');
  h.studios = [{ id: 1, design, at, items: [] }];
  const cover = houseRain(h),
    box = deckBox(design)!;
  expect(cover.top(at.x, at.z + box.z)).toBe(3);
  expect(cover.protectedAt({ ...at, z: at.z + box.z, y: 3.1 })).toBe(false);
  expect(cover.top(at.x, at.z - 1)).toBe(6);
  expect(cover.drops.some((d) => d.floor > 3)).toBe(true);
});
it('updates real rain heights, local wet effects and a single drip batch on build, pack and rebuild', async () => {
  const scene = new T.Scene(),
    rain = { rain: 1, wet: 1, mist: 0.35, wind: 0.48 },
    p = new PhysicsWorld(
      scene,
      { onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSpRefill: vi.fn(), onSound: vi.fn() },
      rain,
    );
  await p.init();
  try {
    const world = new HomesteadScene(p),
      field = new RainField(scene, p),
      camera = new T.PerspectiveCamera(),
      h = newHomestead();
    const update = () => {
      world.sync(h);
      field.update(0.05, camera, rain, true, 0);
    };
    const sample = () => {
      const map = rainRoof.value!.image;
      const n = map.width;
      return (map.data as Float32Array)[Math.floor(0.85 * n) + n * Math.floor(0.82 * n)];
    };
    const feet = new T.Vector3(at.x, 0.2, at.z);
    update();
    const floor = sample();
    const s = { id: 1, design: preset(), at, items: [] };
    h.studios = [s];
    update();
    expect(sample()).toBeGreaterThan(3);
    expect(p.climate.rainAt(feet)).toBe(0);
    expect(p.climate.canSteam(feet)).toBe(false);
    expect(p.climate.frostAt(feet)).toBe(1);
    expect(p.climate.rainAt(feet.clone().setY(8))).toBe(1);
    const initial = rainRoof.value!.version;
    update();
    expect(rainRoof.value!.version).toBe(initial);
    expect(scene.getObjectByName('Eave drops')?.visible).toBe(true);
    h.studios = [];
    update();
    expect(sample()).toBe(floor);
    expect(p.climate.rainAt(feet)).toBe(1);
    expect(scene.getObjectByName('Eave drops')).toBeUndefined();
    h.studios = [s];
    update();
    for (let i = 0; i < 40; i++) field.update(0.1, camera, { ...rain, rain: 0 }, true);
    expect(scene.getObjectByName('Eave drops')?.visible).toBe(false);
  } finally {
    p.world.free();
  }
});
it('shelters only the carried flask while the outdoor rain barrel keeps collecting on the same tick', () => {
  const h = newHomestead();
  expect(place(h, 'cistern', at, { ...at, z: 36 })).toBe('');
  h.flaskMl -= 60;
  const flask = h.flaskMl,
    water = h.pieces[0].waterMl;
  tickHomestead(h, true, true);
  expect(h.flaskMl).toBe(flask);
  expect(h.pieces[0].waterMl).toBe(water + 48);
  tickHomestead(h, true, false);
  expect(h.flaskMl).toBe(flask + 12);
  expect(h.ledger.collectedMl).toBe(108);
});
