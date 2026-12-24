import type {RecoverySnapshot} from '../sim/types';
import {createHomeTrial, stormStatus} from '../world/StormContract';
import type {StorageBackend} from './store';

export const checkpointKey = 'wildark.trial.storm.v1';

/** Ignore the paired 100 ms revision and tick increments. Revisions from
 * user actions and actual order milestones do require a decision. */
export function trialMark(state:RecoverySnapshot, storm:boolean) {
  const {revision,tick} = state.header;
  const mark = String(revision - tick);
  if (!storm) return mark;
  const status = stormStatus(state);
  return [mark,status.fixed,status.supplied,status.brick,status.batches > 0,
    state.factory!.machines.some(m => m.kind === 'waterPump' && m.enabled)].join('/');
}

export function writeCheckpoint(storage:StorageBackend, previous:string|undefined, raw:string):string|undefined {
  try {
    // Confirm the isolated world can be resumed, not merely serialized.
    createHomeTrial('storm',raw);
    if ((storage.getItem(checkpointKey) ?? undefined) !== previous)
      return '另一个窗口已更新暂存，未覆盖。当前试玩仍在。';
    storage.setItem(checkpointKey,raw);
    if (storage.getItem(checkpointKey) !== raw) return '暂存未能确认，当前试玩仍在。';
  } catch {
    return '暂存失败，请检查可用空间与存储权限。当前试玩仍在。';
  }
}
