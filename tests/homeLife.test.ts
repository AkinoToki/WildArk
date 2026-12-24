import { describe, expect, it, vi } from 'vitest';
import { Group, Vector3 } from 'three';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { InputSnapshot } from '../src/core/InputManager';
import { applyEcologyAction, type EcologyAction } from '../src/recovery/sim/ecology';
import { advanceRecovery, verifyConservation } from '../src/recovery/sim/engine';
import { reachableFurniture } from '../src/recovery/sim/appliances';
import { newHomestead } from '../src/recovery/sim/homestead';
import { preset, type Furnishing, type StudioHouse } from '../src/recovery/sim/studio';
import { createIrrigatedTrial, validateSnapshot } from '../src/recovery/storage/store';
import { FieldCamps } from '../src/recovery/world/FieldCamps';

const item = (kind: Furnishing['kind'], x = 0, z = -1): Furnishing => ({ kind, x, z, turn: 0, level: 0 });
const room = (items: Furnishing[]): StudioHouse => ({
  id: 1,
  design: preset(),
  items,
  at: { x: 0, y: 0, z: 0, turn: 0 },
});

function play(...items: Furnishing[]) {
  const state = createIrrigatedTrial(),
    h = (state.homestead = newHomestead());
  const home = room(items);
  h.studios = [home];
  const cue = { children: [{ textContent: '' }, { textContent: '' }], toggleAttribute: vi.fn() };
  const player = {
    position: new Vector3(0, 0.11, 0.45),
    group: new Group(),
    seated: false,
    householdPose: undefined as 'sleep' | 'meal' | undefined,
    locomotion: 'grounded',
    hp: 2,
    maxHp: 5,
    energy: new EnergyCircuit(),
    damage: { immunity: 0 },
    chargeRatio: 0,
    swinging: false,
    castTimer: 0,
    sound: { playUiSwitch: vi.fn() },
  };
  player.group.position.copy(player.position);
  const change = vi.fn(),
    log = vi.fn();
  const fields: FieldCamps = Object.assign(Object.create(FieldCamps.prototype), {
    cue,
    changed: change,
    desk: { h },
    log,
    status: {},
    pin: {},
    watch: { update: vi.fn() },
    controller: { state, uiEcology: (action: EcologyAction) => applyEcologyAction(state, action) },
    player,
    scene: { liveKitHomes: [], homeFrame: vi.fn() },
  });
  const frame = (input: Partial<InputSnapshot> = {}, locked = false) => {
    fields.guideWalk(input as InputSnapshot, 0.016, locked);
    fields.poseAtHome();
    fields.update(!locked, true, !!input.interactPressed, 0);
    return cue.children[0].textContent;
  };
  return { fields, state, h, home, frame, player, log, change };
}

const use = { interactPressed: true },
  next = { mineMapStep: 1 };

describe('Standing and sitting at home', () => {
  it.each(['sofa', 'chair'] as const)(
    'sits on a rotated %s without moving the capsule and stands on F',
    (kind) => {
      const { home, player, frame } = play(item(kind, 0, -0.75));
      home.at.turn = 1;
      player.position.set(0.42, 0.11, 0);
      const start = player.position.clone();
      expect(frame(use)).toContain('坐下');
      expect(frame()).toContain('起身');
      expect(player.seated).toBe(true);
      expect(player.position).toEqual(start);
      expect(player.group.position.x).toBeLessThan(-0.5);
      expect(player.group.position.y).toBeCloseTo(0.72);
      expect(player.group.rotation.y).toBeCloseTo(Math.PI * 1.5);
      frame(use);
      expect(player.seated).toBe(false);
      expect(player.group.position).toEqual(start);
      expect(frame()).toContain('坐下');
      frame(use);
      frame();
      frame({ moveX: 1 });
      expect(player.seated).toBe(false);
    },
  );

  it('rests only on whole seconds, caps all gauges and stops on damage or combat', () => {
    const { state, player, frame } = play(item('bed'));
    player.energy.trySpend('cryo', 't2');
    const before = player.energy.getSp('cryo');
    expect(frame(use)).toContain('床边休息');
    state.header.tick += 9;
    frame();
    expect(player.hp).toBe(2);
    state.header.tick++;
    frame();
    frame();
    expect(player.hp).toBe(3);
    expect(player.energy.getSp('cryo')).toBe(Math.min(100, before + 20));
    state.header.tick += 60;
    frame();
    expect(player.hp).toBe(5);
    expect(player.energy.getSp('cryo')).toBe(100);
    player.damage.immunity = 0.8;
    player.hp = 4;
    state.header.tick += 10;
    frame();
    expect(player.hp).toBe(4);
    expect(player.seated).toBe(false);
    player.damage.immunity = 0;
    frame(use);
    frame();
    frame({}, true);
    expect(player.seated).toBe(false);
    player.hp = 0;
    frame(use);
    frame();
    expect(player.seated).toBe(false);
    expect(player.hp).toBe(0);
  });

  it('retains switch priority, cycles to the cabinet, stores and retrieves the exact selected unit', () => {
    const { h, frame, change } = play(item('cabinet', -0.75, -0.5), item('lamp', 0.5, -0.25));
    const before = structuredClone(h.cargo);
    expect(frame()).toContain('关闭阅读灯');
    expect(frame(next)).toContain('打开餐边柜');
    frame(use);
    expect(frame(next)).toContain('种子');
    frame(use);
    expect(h.locker).toEqual({ seed: 1 });
    frame({ ...use, withdrawPressed: true });
    expect(h.cargo).toEqual(before);
    expect(h.locker).toBeUndefined();
    expect(change).toHaveBeenCalledTimes(2);
    expect(frame({ moveX: 1 })).toContain('关闭阅读灯');
  });

  it('requires a lit stove, spends real kitchen stock and grants a single 900-tick ration', () => {
    const { state, frame, h } = play(item('stove', 0, -0.75));
    for (const action of ['tapMaple', 'plant', 'water', 'compost'] as const)
      expect(applyEcologyAction(state, action).ok).toBe(true);
    advanceRecovery(state, 130);
    expect(applyEcologyAction(state, 'water').ok).toBe(true);
    advanceRecovery(state, 20);
    for (const action of ['harvest', 'collectHoney', 'collectSap'] as const)
      expect(applyEcologyAction(state, action).ok).toBe(true);
    expect(frame(use)).toContain('熄灭暖炉');
    expect(frame(next)).toContain('点亮暖炉');
    frame(use);
    expect(frame(next)).toContain('烹饪行粮');
    frame(use);
    expect(state.ecology!.ledger.cooked).toBe(1);
    expect(frame(next)).toContain('食用行粮');
    frame(use);
    frame(use);
    expect(state.ecology!.buffTicks).toBe(900);
    expect(state.ecology!.ledger.rationsUsed).toBe(1);
    expect(verifyConservation(state).ok).toBe(true);
    delete h.studios; // the fixture was never purchased
    expect(validateSnapshot(state).valid).toBe(true);
  });

  it('cannot reach across a partition, another level or the edge of a gallery', () => {
    const seat = item('chair', 0, -0.6);
    const h = room([seat]);
    const p = { x: 0, z: 0.45 };
    expect(reachableFurniture(h, p, 0)).toEqual([seat]);
    expect(reachableFurniture(h, p, 1)).toEqual([]);
    h.design.dividers = [{ a: { x: -3, z: 0 }, b: { x: 3, z: 0 }, door: false, level: 0 }];
    expect(reachableFurniture(h, p, 0)).toEqual([]);
    seat.level = 1;
    h.design.atrium = { x: 0, z: 0, w: 1, d: 1 };
    expect(reachableFurniture(h, p, 1)).toEqual([]);
  });
});

it('distinguishes the terrace threshold from an upstairs wall', () => {
  const seat = { ...item('chair', 0, 1.8), level: 1 };
  const h = room([seat]);
  h.design.floors = 2;
  h.design.upperOutline = [
    { x: 1.25, z: 1.25 },
    { x: -1.25, z: 1.25 },
    { x: -3, z: 1.25 },
    { x: -3, z: -2.5 },
    { x: 3, z: -2.5 },
    { x: 3, z: 1.25 },
  ];
  expect(reachableFurniture(h, { x: 0, z: 0.72 }, 1)).toEqual([seat]);
  seat.x = 1.5;
  expect(reachableFurniture(h, { x: 1.5, z: 0.72 }, 1)).toEqual([]);
});

it('captures Shift + F even when both keys were released before the next game frame', async () => {
  const { InputManager } = await import('../src/core/InputManager');
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', new EventTarget());
  try {
    const input = new InputManager(new EventTarget() as HTMLElement);
    for (const verb of ['keydown', 'keyup']) {
      window.dispatchEvent(Object.assign(new Event(verb), { code: 'KeyF', shiftKey: verb === 'keydown' }));
    }
    expect(input.sample(0.016)).toMatchObject({
      interactPressed: true,
      withdrawPressed: true,
      sprint: false,
    });
    expect(input.sample(0.016)).toMatchObject({ interactPressed: false, withdrawPressed: false });
  } finally {
    vi.unstubAllGlobals();
  }
});

it('chooses five or all in the shared cupboard and moves only available units', () => {
  const { frame, h, change } = play(item('cabinet', 0, -0.75));
  const before = { ...h.cargo };
  frame(use);
  frame({ lockerStep: 1 });
  frame(use);
  expect(h.locker?.wood).toBe(5);
  frame({ lockerStep: 1 });
  frame(use);
  expect(h.locker?.wood).toBe(before.wood);
  frame(use);
  expect(change).toHaveBeenCalledTimes(2);
  frame({ ...use, withdrawPressed: true });
  expect(h.locker).toBeUndefined();
  expect(h.cargo).toEqual(before);
});

it('offers sleep separately, aligns to a rotated bed and restores the capsule heading on interruption', () => {
  const { player, frame, state } = play({ ...item('bed'), angle: 15 });
  const start = player.position.clone();
  frame();
  expect(frame(next)).toContain('睡眠');
  frame(use);
  frame();
  expect(player.householdPose).toBe('sleep');
  expect(player.group.rotation.x).toBeCloseTo(Math.PI / 2);
  expect(player.position).toEqual(start);
  state.header.tick += 24;
  frame();
  expect(player.hp).toBe(4);
  frame({ moveZ: 1 });
  expect(player.group.rotation.x).toBe(0);
  expect(player.group.position).toEqual(start);
  expect(player.householdPose).toBeUndefined();
});

it('wakes once after 100 real settlement ticks without advancing the factory clock', () => {
  const { frame, player, state, fields } = play(item('bed'));
  const morning = (fields.onMorning = vi.fn());
  frame();
  frame(next);
  frame(use);
  const start = state.header.tick;
  state.header.tick += 99;
  expect(frame()).toContain('安睡');
  expect(morning).not.toHaveBeenCalled();
  state.header.tick++;
  frame();
  frame();
  expect(morning).toHaveBeenCalledTimes(1);
  expect(player.seated).toBe(false);
  expect(state.header.tick - start).toBe(100);
});

it('seats a diner, consumes the cooked ration once, and refuses another meal during the buff', () => {
  const { state, frame, player } = play(item('chair', 0, -0.5), item('table', 0, -1.75));
  state.homestead!.studios![0].items[0].turn = 2;
  for (const action of ['tapMaple', 'plant', 'water', 'compost'] as const) applyEcologyAction(state, action);
  advanceRecovery(state, 130);
  applyEcologyAction(state, 'water');
  advanceRecovery(state, 20);
  for (const action of ['harvest', 'collectHoney', 'collectSap', 'cook'] as const)
    expect(applyEcologyAction(state, action).ok).toBe(true);
  frame();
  expect(frame(next)).toContain('入座用餐');
  frame(use);
  frame();
  expect(player.householdPose).toBe('meal');
  expect(player.group.getObjectByName('meal-bowl')).toBeDefined();
  expect(state.ecology!.buffTicks).toBe(900);
  expect(state.ecology!.stock.ration).toBe(0);
  advanceRecovery(state, 50);
  frame();
  expect(player.seated).toBe(false);
  frame(next);
  frame(use);
  frame();
  expect(player.householdPose).toBeUndefined();
  expect(state.ecology!.ledger.rationsUsed).toBe(1);
  expect(player.group.getObjectByName('meal-bowl')).toBeUndefined();
  expect(verifyConservation(state).ok).toBe(true);
});
