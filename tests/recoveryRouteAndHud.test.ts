import { describe, expect, it } from 'vitest';
import { advanceTracking, chooseRoute, waypoint, type RouteState } from '../src/ui/FieldRoute';
import { HighlandTrials } from '../src/sandbox/HighlandTrials';
import { LakeTrial } from '../src/sandbox/LakeTrial';

function baseRouteState(): RouteState {
  const trials = new HighlandTrials();
  trials.guardsLeft = 2;
  return {
    trials,
    lake: new LakeTrial(),
    core: null,
    slope: { x: 24, y: 4.4, z: -24.8 },
    bowling: { hits: 0, peakSpeed: 0 },
    anchor: { x: -20, y: 0, z: 30 },
    sky: { x: 0, y: 15.2, z: -6 },
    wall: { x: 0, y: 1.9, z: -27 },
    rotor: { x: 22.5, y: 5.2, z: -29.8 },
    guard: { x: 5.1, y: 0.6, z: -33 },
    flight: true,
    bossWon: false,
    bossActive: false,
  };
}

describe('R04 / A09: voluntary R-01 route integration without disturbing legacy objectives', () => {
  it('continues a pinned R-01 to R-02 only after irrigation, and releases it after cooking', () => {
    const feet = { x: 53.48, y: 0, z: 1.32 };
    const pump = { x: 52.5, y: 0, z: 5.8 };
    const field = { x: 52.5, y: 0, z: 15 };
    const state = {
      ...baseRouteState(),
      recovery: { point: pump, tip: '打开水泵', done: false, stageLabel: '供水', waterMl: 0, targetMl: 10000 },
      garden: { point: field, tip: '播种', done: false },
    };
    expect(advanceTracking('recovery', state, feet)).toBe('recovery');
    expect(waypoint('garden', state, feet).point).toBe(pump);
    state.recovery.done = true;
    expect(advanceTracking('recovery', state, feet)).toBe('garden');
    expect(advanceTracking('free', state, feet)).toBe('free');
    expect(chooseRoute('auto', null, state, feet)?.stop).toBe('lake');
    expect(chooseRoute('garden', null, state, feet)).toMatchObject({ code: 'R-02', tip: '播种', point: field });
    state.garden.done = true;
    expect(advanceTracking('garden', state, feet)).toBe('auto');
    expect(advanceTracking('recovery', state, feet)).toBe('auto');
  });

  it('keeps legacy auto-route order intact while allowing explicit R-01 tracking', () => {
    const state: RouteState = {
      ...baseRouteState(),
      recovery: {
        point: { x: 50.6, y: 1.0, z: -7.6 },
        tip: '在短矿硐破开 赤铁矿脉 A',
        done: false,
        stageLabel: '探索破矿',
        waterMl: 0,
        targetMl: 10000,
      },
    };
    const spawn = { x: 0, y: 0, z: 22 };

    // Auto mode still prioritizes legacy lake trial first
    expect(chooseRoute('auto', null, state, spawn)?.stop).toBe('lake');

    // Pinning recovery routes cleanly to the live ore node
    const pinned = chooseRoute('recovery', null, state, spawn)!;
    expect(pinned.stop).toBe('recovery');
    expect(pinned.code).toBe('R-01');
    expect(pinned.done).toBe(false);
    expect(pinned.point).toEqual({ x: 50.6, y: 1.0, z: -7.6 });

    // Once firstIrrigation completes, waypoint marks done and returns to auto
    state.recovery = {
      point: { x: 52.5, y: 0, z: 15 },
      tip: '第一畦苗床已通水 10.0 L · 沿水渠前往复种田',
      done: true,
      stageLabel: '已通水',
      waterMl: 10000,
      targetMl: 10000,
    };
    expect(waypoint('recovery', state, spawn).done).toBe(true);
    expect(chooseRoute('recovery', null, state, spawn)?.stop).toBe('lake');
  });
});
