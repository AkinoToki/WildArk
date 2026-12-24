import { WeatherCycle, validFront, type FrontState } from '../../core/Weather';
import { TICK_MS } from './types';

export const phases = ['day', 'dusk', 'night'] as const;
export const phaseNames = ['晴昼', '黄昏', '星夜'];
export type Phase = (typeof phases)[number];
const start = [0, 1800, 2400, 3600];
export type Pace = 0 | 1 | 6;
export interface Climate {
  solar: number;
  pace: Pace;
  front: FrontState;
}
export function newClimate(): Climate {
  return { solar: 0, pace: 1, front: new WeatherCycle().snapshot() };
}
export function validClimate(raw: unknown) {
  const v = raw as Climate;
  return (
    !!v &&
    Number.isInteger(v.solar) &&
    v.solar >= 0 &&
    v.solar < start[3] &&
    [0, 1, 6].includes(v.pace) &&
    validFront(v.front)
  );
}
export function phaseIndex(c: Climate) {
  return c.solar < start[1] ? 0 : c.solar < start[2] ? 1 : 2;
}
export function selectPhase(c: Climate, phase: Phase, manual = true) {
  c.solar = start[phases.indexOf(phase)];
  if (manual) c.pace = 0;
}
export function sunReport(c: Climate) {
  const i = phaseIndex(c);
  return (
    phaseNames[i] +
    '　' +
    (c.pace
      ? Math.ceil(((start[i + 1] - c.solar) * TICK_MS) / (1000 * c.pace)) +
        ' 秒后 · ' +
        phaseNames[(i + 1) % 3]
      : '已固定 · T 切换')
  );
}
// Weather advances at its own pace, even when the sky is pinned.
// The only persistent data lives in the active save, never a wall-clock timestamp.
export function advanceClimate(c: Climate) {
  c.solar = (c.solar + c.pace) % start[3];
  const weather = new WeatherCycle();
  weather.restore(c.front);
  weather.update(TICK_MS / 1000);
  c.front = weather.snapshot();
}
