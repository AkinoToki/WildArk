import { furnishSongfeng } from './Songfeng';
import network from '../../../data/recovery/network-sample.json?raw';
import storm from '../../../data/recovery/storm-sample.json?raw';
import { RecoveryStore, validateSnapshot } from '../storage/store';
import { selectPhase } from '../sim/climate';
import { branchAction, flowing, outlets } from '../sim/branchService';
import { branchKey } from '../sim/supplyPlan';
import { isolated } from '../sim/pipeGuard';
import type { RecoverySnapshot } from '../sim/types';

export type YardMode = 'home' | 'storm';
const seed = JSON.parse(storm).snapshot as RecoverySnapshot;
const baseline = seed.factory!,
  target = seed.homestead!.studios![0];
const leak = outlets(target)[0];
furnishSongfeng(target);
export function trialHome(state: RecoverySnapshot) {
  return state.homestead?.studios?.find((s) => s.id === target.id);
}
export function createHomeTrial(mode: YardMode, checkpoint?: string) {
  const result = new RecoveryStore(null).importJson(checkpoint ?? (mode === 'storm' ? storm : network));
  if (!result.snapshot) throw Error(result.error);
  const state = result.snapshot;
  if (!checkpoint) furnishSongfeng(trialHome(state)!);
  if (mode === 'storm') {
    const s = trialHome(state);
    if (!s || !state.factory || !state.climate) throw Error('样板缺失');
    if (checkpoint) {
      if (!s.rain?.service?.sites[leak]) throw Error('抢修记录不完整');
    } else {
      selectPhase(state.climate, 'night');
      // Keep water in reach of the dry wash buffers rather than the neighbour.
      state.homestead!.studios![1].rain!.link!.water = 0;
      branchAction(s, leak, 'leak');
      if (!s.rain?.service?.sites[leak]?.fault || !validateSnapshot(state).valid) throw Error('未接入支路');
    }
  }
  return state;
}
export function stormStatus(state: RecoverySnapshot) {
  const s = trialHome(state),
    v = s?.rain?.service,
    q = v?.sites[leak],
    f = state.factory!;
  const connected =
    !!s &&
    !!q &&
    flowing(s, leak) &&
    s.items.some((i) => i.kind === 'shower' && i.level === 1 && branchKey(s, i) === leak);
  const fixed = !!s && !!q && !q.fault && !q.closed && !!v?.fixed && !isolated(s) && connected;
  const rain = f.intertie?.inMl ?? 0,
    pump = Math.max(0, (f.storage?.pumpedMl ?? 0) - baseline.storage!.pumpedMl);
  const batches = f.stats.washedTailings - baseline.stats.washedTailings;
  const brick = f.stats.pressedBricks > baseline.stats.pressedBricks;
  const supplied = rain + pump >= 1000;
  const complete = fixed && supplied && batches >= 1 && brick;
  const source = rain && pump ? '混合供水' : rain ? '屋檐雨水' : pump ? '工业泵站' : '等待来水';
  const repair = v?.energy ? '自动检修' : '手动检修';
  const tip = !connected
    ? '恢复二层原淋浴接口，或退出后重接委托'
    : !fixed
      ? q?.closed && !q.fault
        ? '手动阀已关闭 · 回车定位后按 F 开阀'
        : isolated(s)
          ? '主管已隔离 · 先修复主管'
          : v?.auto
            ? '支路自检中 · 如停滞请查配电，或改用手动检修'
            : '上楼按 / 现场检修，或 Shift F → 回车定位，按 F 三次'
      : !supplied
        ? '查看供水，设屋檐原水送出并接入工业区，或重启泵站'
        : !complete
          ? '等待水洗和尾料压砖 · ' + f.diagnosis.message
          : '产线复工 · ' + repair + ' / ' + source;
  return { fixed, complete, brick, batches, supplied, rain, pump, tip, source, repair };
}
export class RainOrder {
  complete = false;
  constructor(public state: RecoverySnapshot) {
    this.complete = stormStatus(state).complete;
  }
  tick() {
    if (this.complete) return false;
    // Only settle after real production. Manual water/power switches do not grant completion.
    if (
      this.state.factory!.stats.pressedBricks <= baseline.stats.pressedBricks ||
      !stormStatus(this.state).complete
    )
      return false;
    this.complete = true;
    selectPhase(this.state.climate!, 'day');
    this.state.climate!.pace = 1;
    return true;
  }
  restorePumps() {
    for (const m of this.state.factory!.machines) if (m.kind === 'waterPump') m.enabled = true;
  }
  blueprint() {
    if (!this.complete) return;
    return JSON.stringify({ format: 'wildark.home.1', design: target.design, items: target.items });
  }
}
