import { sampleStore } from '../../core/Playtest';
import { fieldPins } from '../sim/journey';
import { validClockout } from '../../story/Clockout';
import { validSecondRun } from '../../story/SecondRun';
import { validLastRun } from '../../story/LastRun';
import { validOverworld } from '../sim/overworld';
import { fitLegacyStairs } from '../sim/studio';
import { hasStairs } from '../sim/studioStairs';
import { connected, validOuting } from '../sim/expedition';
import { canResetMine } from '../sim/mineCircuit';
import trialData from '../../../data/recovery/irrigated-trial.json';
import { computeSeedbedStage, createEcologyState } from '../sim/ecology';
import { isValidEcology } from '../sim/ecologyAudit';
import { isValidFactory } from '../sim/factory';
import { validClimate } from '../sim/climate';
import { validateHomestead } from '../sim/homestead';
import { cloneSnapshot, createRecoveryWorld, verifyConservation } from '../sim/engine';
import { fnv1a32 } from '../sim/seed';
import {
  ITEM_BY_ID,
  RECIPE_BY_ID,
  SCHEMA_VERSION,
  WORLD_CONFIG,
  type ItemId,
  type RecoverySnapshot,
} from '../sim/types';

export interface StorageBackend {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const META_KEY = 'wildark.recovery.v1.meta';
const SLOT_KEYS = ['wildark.recovery.v1.slot0', 'wildark.recovery.v1.slot1'] as const;
const BACKUP_KEY = 'wildark.recovery.v1.import_backup';

interface StoreMeta {
  savedAt?: number;
  activeSlot: 0 | 1;
  revision: number;
  schemaVersion: number;
  tabId: string;
}

interface SlotEnvelope {
  checksum: number;
  snapshot: RecoverySnapshot;
}

export type LoadStatus =
  | 'fresh'
  | 'loaded'
  | 'recovered_backup'
  | 'corrupt_reset'
  | 'future_version'
  | 'temporary_storage';

export interface LoadResult {
  snapshot: RecoverySnapshot;
  status: LoadStatus;
  warning?: string;
}

export interface SaveResult {
  ok: boolean;
  reason?: 'saved' | 'read_only_conflict' | 'future_version' | 'storage_error';
  warning?: string;
}

export interface ImportResult {
  persisted?: boolean;
  ok: boolean;
  snapshot?: RecoverySnapshot;
  error?: string;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Validates a RecoverySnapshot structure, schema version, bounds, IDs, and conservation.
 * Rejects future schema versions, duplicate IDs, negative quantities, and rigid-body handles.
 */
export function validateSnapshot(raw: unknown): {
  valid: boolean;
  futureVersion?: boolean;
  error?: string;
} {
  if (!isPlainObject(raw)) return { valid: false, error: '存档格式不是对象' };
  if (!isPlainObject(raw.header)) return { valid: false, error: '缺少世界头信息' };

  if (raw.sample04 !== undefined && typeof raw.sample04 !== 'boolean') {
    return { valid:false, error:'04 号样本柜状态无效' };
  }
  for (const k of ['brake04','drain04','power04']) {
    if (raw[k] !== undefined && typeof raw[k] !== 'boolean') return {valid:false,error:'深井机关状态无效'};
  }
  if (raw.fieldPin!==undefined&&!fieldPins.some(pin=>pin===raw.fieldPin)) return {valid:false,error:'未知的外勤路线'};
  if (!validOuting(raw.expedition)) return {valid:false,error:'外勤记录无效'};
  if (!validOverworld(raw.overworld)) return {valid:false,error:'野外机关记录无效'};
  if (raw.power04 && !canResetMine(raw)) return {valid:false,error:'深井联锁缺少两个独立的确认信号'};
  const header = raw.header;
  if (typeof header.schemaVersion !== 'number' || !Number.isSafeInteger(header.schemaVersion)) {
    return { valid: false, error: '无效的 schemaVersion' };
  }
  if (header.schemaVersion > SCHEMA_VERSION) {
    return {
      valid: false,
      futureVersion: true,
      error: `存档版本 v${header.schemaVersion} 高于当前客户端 v${SCHEMA_VERSION}，禁止覆盖`,
    };
  }
  if (header.schemaVersion < 1) {
    return { valid: false, error: '不支持的过旧 schemaVersion' };
  }

  // Reject any accidental Rapier/Three handle fields
  const serialized = JSON.stringify(raw);
  if (/"collider"|"rigidBody"|"mesh"|"bodyHandle"/.test(serialized)) {
    return { valid: false, error: '存档包含非法的物理刚体句柄字段' };
  }

  if (
    typeof header.worldId !== 'string' ||
    !Number.isSafeInteger(header.seed) ||
    !Number.isSafeInteger(header.tick) ||
    (header.tick as number) < 0 ||
    !Number.isSafeInteger(header.revision) ||
    (header.revision as number) < 0
  ) {
    return { valid: false, error: '世界头字段无效' };
  }

  if (!Array.isArray(raw.veins) || raw.veins.length === 0 || raw.veins.length > 64) {
    return { valid: false, error: '矿脉数据缺失或超界' };
  }
  const veinIds = new Set<string>();
  for (const vein of raw.veins) {
    if (!isPlainObject(vein)) return { valid: false, error: '矿脉项格式错误' };
    if (typeof vein.veinId !== 'string' || veinIds.has(vein.veinId)) {
      return { valid: false, error: `重复或无效的矿脉 ID: ${String(vein.veinId)}` };
    }
    veinIds.add(vein.veinId);
    if (!ITEM_BY_ID.has(vein.itemId as ItemId)) {
      return { valid: false, error: `未知矿石物品 ID: ${String(vein.itemId)}` };
    }
    if (
      !Number.isSafeInteger(vein.originalUnits) ||
      !Number.isSafeInteger(vein.remainingUnits) ||
      (vein.remainingUnits as number) < 0 ||
      (vein.remainingUnits as number) > (vein.originalUnits as number)
    ) {
      return { valid: false, error: `矿脉储量非法: ${vein.veinId}` };
    }
    if (!isPlainObject(vein.position)) return { valid: false, error: '矿脉坐标缺失' };
    const { x, y, z } = vein.position;
    if (
      typeof x !== 'number' ||
      typeof y !== 'number' ||
      typeof z !== 'number' ||
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(z) ||
      Math.abs(x) > 500 ||
      Math.abs(y) > 200 ||
      Math.abs(z) > 500
    ) {
      return { valid: false, error: `矿脉坐标越界: ${vein.veinId}` };
    }
  }

  if (!Array.isArray(raw.pendingDrops) || raw.pendingDrops.length > 128) {
    return { valid: false, error: '待领堆列表非法' };
  }
  const dropIds = new Set<string>();
  for (const drop of raw.pendingDrops) {
    if (!isPlainObject(drop)) return { valid: false, error: '待领堆项非法' };
    if (typeof drop.dropId !== 'string' || dropIds.has(drop.dropId)) {
      return { valid: false, error: `重复或无效的待领堆 ID: ${String(drop.dropId)}` };
    }
    dropIds.add(drop.dropId);
    if (!ITEM_BY_ID.has(drop.itemId as ItemId) || !Number.isSafeInteger(drop.qty) || (drop.qty as number) <= 0) {
      return { valid: false, error: `待领堆数量非法: ${drop.dropId}` };
    }
  }

  if (!isPlainObject(raw.bag) || !Array.isArray(raw.bag.slots)) {
    return { valid: false, error: '背包结构损坏' };
  }
  for (const slot of raw.bag.slots) {
    if (slot === null) continue;
    if (
      !isPlainObject(slot) ||
      !ITEM_BY_ID.has(slot.itemId as ItemId) ||
      !Number.isSafeInteger(slot.qty) ||
      (slot.qty as number) <= 0 ||
      (slot.qty as number) > (raw.bag.stackMax as number)
    ) {
      return { valid: false, error: '背包格数据非法' };
    }
  }

  if (!isPlainObject(raw.bench) || !Array.isArray(raw.bench.queue)) {
    return { valid: false, error: '检修台数据损坏' };
  }
  for (const rid of raw.bench.queue) {
    if (typeof rid !== 'string' || !RECIPE_BY_ID.has(rid as never)) {
      return { valid: false, error: `检修台队列包含未知配方: ${String(rid)}` };
    }
  }

  if (!isPlainObject(raw.battery) || !isPlainObject(raw.pump) || !isPlainObject(raw.tank) || !isPlainObject(raw.seedbed) || !isPlainObject(raw.rewards) || !isPlainObject(raw.ledger)) {
    return { valid: false, error: '设备或账本字段缺失' };
  }

  const { rateMlPerTick, sourceInitialMl, sourceCapMl, targetMl } = WORLD_CONFIG.pump;
  const { firstIrrigation, firstIrrigationTick } = raw.rewards;
  const validTick = firstIrrigation
    ? typeof firstIrrigationTick === 'number' && Number.isSafeInteger(firstIrrigationTick) &&
      firstIrrigationTick > 0 && firstIrrigationTick <= (header.tick as number)
    : firstIrrigationTick === null;
  if (
    raw.tank.initialMl !== sourceInitialMl || raw.tank.capacityMl !== sourceCapMl ||
    raw.seedbed.capacityMl !== targetMl || raw.pump.rateMlPerTick !== rateMlPerTick ||
    typeof raw.tank.waterMl !== 'number' || raw.tank.waterMl % rateMlPerTick !== 0 ||
    typeof raw.seedbed.waterMl !== 'number' || raw.seedbed.waterMl % rateMlPerTick !== 0 ||
    raw.seedbed.stage !== computeSeedbedStage(raw.seedbed.waterMl, targetMl) ||
    typeof firstIrrigation !== 'boolean' || !validTick ||
    !Array.isArray(raw.rewards.grantedReceipts) || !Array.isArray(raw.rewards.unlocks)
  ) {
    return { valid: false, error: '供水规格或首泵奖励状态非法' };
  }

  for (const counts of [raw.ledger.mined, raw.ledger.granted, raw.ledger.produced, raw.ledger.consumed]) {
    if (!isPlainObject(counts) || Object.entries(counts).some(([item, count]) =>
      !ITEM_BY_ID.has(item) || typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0
    )) {
      return { valid: false, error: '复苏物料账本非法' };
    }
  }
  if (raw.factory !== undefined && !isValidFactory(raw.factory, firstIrrigation)) {
    return { valid: false, error: '工业地块、在制品或矿带账目无效' };
  }
  if (raw.climate !== undefined && !validClimate(raw.climate)) return { valid:false,error:'昼夜或天气进度无效' };
  if (raw.ecology !== undefined && !isValidEcology(raw.ecology)) {
    return { valid: false, error: '林田数据损坏或版本不兼容' };
  }

  try {
    const snapshot = raw as unknown as RecoverySnapshot;
    if (snapshot.expedition?.beacon==='guide'&&!connected(snapshot)) return {valid:false,error:'风塔缺少深井联络'};
    if (!validateHomestead(snapshot)) return { valid: false, error: '野外建造位置或物资校验失败' };
    if (!validLastRun(snapshot)) return {valid:false,error:'末班车票根或暖窗进度无效'};
    if (!validClockout(snapshot)) return {valid:false,error:'收工站票根与班次记录不符'};
    if (!validSecondRun(snapshot)) return {valid:false,error:'次班交接或后厨记录无效'};
    const audit = verifyConservation(snapshot);
    if (!audit.ok) {
      return { valid: false, error: `守恒校验失败: ${audit.errors[0]}` };
    }
  } catch {
    return { valid: false, error: '存档结构损坏，无法校验守恒' };
  }

  return { valid: true };
}

// Verify the original payload and its checksum before filling in optional v1 extensions.
// Migration must never issue seed bags or replay the first irrigation reward.
function migrateSnapshot(snapshot: RecoverySnapshot): RecoverySnapshot {
  for (const house of snapshot.homestead?.studios ?? []) {
    if (hasStairs(house.design) && house.stairs === undefined) {
      house.items = fitLegacyStairs(house.design,house.items);
      house.stairs = 1;
    }
  }
  if (snapshot.rewards.firstIrrigation) snapshot.ecology ??= createEcologyState();
  return snapshot;
}

/** Returns an independent snapshot without reading or writing the player's save slots. */
export function createIrrigatedTrial(): RecoverySnapshot {
  const trial = structuredClone(trialData);
  const check = validateSnapshot(trial);
  if (!check.valid) throw new Error(check.error);
  return migrateSnapshot(trial as RecoverySnapshot);
}

function defaultBackend(): StorageBackend | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    // A full quota can still contain a perfectly readable world.
    localStorage.getItem(META_KEY);
    return localStorage;
  } catch {
    return null;
  }
}

export class RecoveryStore {
  private readonly backend: StorageBackend | null;
  private readonly tabId: string;
  public temporaryMode = false;
  public readOnlyConflict = false;
  public futureVersionLocked = false;
  public lastWarning = '';
  private knownRevision = 0;
  // Version 1 snapshots stay deterministic. Wall time belongs to the commit
  // pointer, not to the simulated world or its checksum.
  public hasProgress = false;
  public savedAt?: number;

  get saveLabel() {
    if (!this.hasProgress) return '尚无正式存档';
    if (!this.savedAt) return '已读取存档 · 时间未知';
    const date = new Date(this.savedAt);
    const two = (n:number) => String(n).padStart(2,'0');
    return `上次保存 ${date.getFullYear()}/${two(date.getMonth()+1)}/${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
  }

  describe(trial:boolean, storm:boolean) {
    if(sampleStore&&this.backend===sampleStore)return '阶段试玩 · 进度仅在本页有效，返回标题将清除';
    const note = this.temporaryMode || this.futureVersionLocked || this.readOnlyConflict
      ? '无法自动保存' : '正式档自动保存';
    const scope = trial ? (storm ? '雨夜需手动暂存，刷新不保留改动' : '临时样板不保存，退出恢复正式档')
      : note + ' · 建筑、生产、复苏站点';
    return scope + ' ｜ ' + this.saveLabel + ' · 续玩从 07 出发';
  }

  private activeSlot: 0 | 1 = 0;

  constructor(backend?: StorageBackend | null, tabId?: string) {
    this.backend = backend === undefined ? defaultBackend() : backend;
    this.tabId = tabId ?? `tab_${Math.random().toString(36).slice(2, 10)}`;
    if (!this.backend) {
      this.temporaryMode = true;
      this.lastWarning = '存储不可用，本次仅临时保存（可导出 JSON 备份）';
    }
  }

  private read(key: string): string | null {
    try {
      return this.backend?.getItem(key) ?? null;
    } catch {
      // An unreadable slot is not evidence of a fresh world. Never overwrite it.
      this.temporaryMode = true;
      this.lastWarning = '无法读取本地存档，本次仅临时保存，请导出 JSON 备份';
      return null;
    }
  }

  importBackup(): string | null {
    return this.read(BACKUP_KEY);
  }

  private readMeta(): StoreMeta | null {
    if (!this.backend) return null;
    try {
      const raw = this.read(META_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as StoreMeta;
      if (
        (parsed.activeSlot !== 0 && parsed.activeSlot !== 1) ||
        !Number.isSafeInteger(parsed.revision) || parsed.revision < 0 ||
        !Number.isSafeInteger(parsed.schemaVersion)
      ) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  private readSlot(slotIndex: 0 | 1): {
    snapshot?: RecoverySnapshot;
    futureVersion?: boolean;
    error?: string;
  } {
    if (!this.backend) return { error: 'no backend' };
    try {
      const raw = this.read(SLOT_KEYS[slotIndex]);
      if (!raw) return { error: 'empty slot' };
      const env = JSON.parse(raw) as SlotEnvelope;
      if (!isPlainObject(env) || typeof env.checksum !== 'number' || !env.snapshot) {
        return { error: 'envelope corrupt' };
      }
      const computed = fnv1a32(JSON.stringify(env.snapshot));
      if (computed !== env.checksum) {
        return { error: 'checksum mismatch' };
      }
      const check = validateSnapshot(env.snapshot);
      if (!check.valid) {
        return { futureVersion: check.futureVersion, error: check.error };
      }
      return { snapshot: migrateSnapshot(env.snapshot) };
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'parse error' };
    }
  }

  load(): LoadResult {
    this.hasProgress = false;
    this.savedAt = undefined;
    if (!this.backend) {
      this.temporaryMode = true;
      this.lastWarning = '存储不可用，本次仅临时保存（可导出 JSON 备份）';
      return {
        snapshot: createRecoveryWorld(),
        status: 'temporary_storage',
        warning: this.lastWarning,
      };
    }

    const meta = this.readMeta();
    const slots = [this.readSlot(0), this.readSlot(1)] as const;
    const future = slots.find(slot => slot.futureVersion);
    if ((meta && meta.schemaVersion > SCHEMA_VERSION) || future) {
      this.futureVersionLocked = true;
      this.lastWarning = future?.error ?? `检测到更高版本存档 v${meta?.schemaVersion}，已转只读临时会话以避免覆盖`;
      return { snapshot: createRecoveryWorld(), status: 'future_version', warning: this.lastWarning };
    }

    // Only the pointer commits a write. A newer candidate in the other slot
    // may belong to an interrupted write. Rank both only if the pointer is lost.
    const primary = meta && slots[meta.activeSlot].snapshot;
    const committed = meta && primary?.header.revision === meta.revision;
    const newest = (slots[1].snapshot?.header.revision ?? -1) > (slots[0].snapshot?.header.revision ?? -1) ? 1 : 0;
    this.activeSlot = committed ? meta.activeSlot : newest;
    const snapshot = slots[this.activeSlot].snapshot;
    // A reset after both slots failed must be able to supersede the broken
    // pointer, while a later write from another tab still wins.
    this.knownRevision = Math.max(meta?.revision ?? 0, snapshot?.header.revision ?? 0);
    if (this.temporaryMode) {
      return { snapshot: snapshot ?? createRecoveryWorld(), status: 'temporary_storage', warning: this.lastWarning };
    }
    if (snapshot) {
      this.hasProgress = true;
      if (committed && typeof meta.savedAt === 'number' && Number.isSafeInteger(meta.savedAt) &&
          meta.savedAt > 0 && meta.savedAt <= 8.64e15) this.savedAt = meta.savedAt;
      if (committed) return { snapshot, status: 'loaded' };
      this.lastWarning = meta && !primary
        ? '主存档槽损坏，已回退至上一个有效快照，可能丢失最近数秒进度'
        : '存档索引异常，已从双槽恢复最新有效进度';
      return { snapshot, status: 'recovered_backup', warning: this.lastWarning };
    }

    const hadCorruptData = this.read(META_KEY) !== null || slots.some(slot => slot.error !== 'empty slot');
    if (hadCorruptData) {
      this.lastWarning = '本地复苏存档损坏且无可用备份，已启用新复苏世界';
      return {
        snapshot: createRecoveryWorld(),
        status: 'corrupt_reset',
        warning: this.lastWarning,
      };
    }

    return { snapshot: createRecoveryWorld(), status: 'fresh' };
  }

  save(snapshot: RecoverySnapshot): SaveResult {
    return this.commit(snapshot);
  }

  private commit(snapshot: RecoverySnapshot, beforeImport?: RecoverySnapshot): SaveResult {
    if (this.futureVersionLocked) {
      return {
        ok: false,
        reason: 'future_version',
        warning: this.lastWarning,
      };
    }
    if (this.readOnlyConflict) {
      return {
        ok: false,
        reason: 'read_only_conflict',
        warning: this.lastWarning,
      };
    }
    if (!this.backend || this.temporaryMode) {
      this.temporaryMode = true;
      this.lastWarning = '本次仅临时保存，请导出 JSON 备份';
      return { ok: false, reason: 'storage_error', warning: this.lastWarning };
    }

    // Multi-tab conflict detection
    const remoteMeta = this.readMeta();
    if (this.temporaryMode) return {ok:false, reason:'storage_error', warning:this.lastWarning};
    if (remoteMeta) {
      if (remoteMeta.schemaVersion > SCHEMA_VERSION) {
        this.futureVersionLocked = true;
        this.lastWarning = `其他窗口写入了更高版本存档 v${remoteMeta.schemaVersion}，当前页转只读`;
        return { ok: false, reason: 'future_version', warning: this.lastWarning };
      }
      if (remoteMeta.tabId !== this.tabId && remoteMeta.revision > this.knownRevision) {
        this.readOnlyConflict = true;
        this.lastWarning = '检测到其他标签页已更新存档，当前页转只读，可导出备份';
        return { ok: false, reason: 'read_only_conflict', warning: this.lastWarning };
      }
    }

    const nextSlot: 0 | 1 = this.activeSlot === 0 ? 1 : 0;
    const nextRevision = Math.max(this.knownRevision + 1, snapshot.header.revision);
    const toPersist = cloneSnapshot(snapshot);
    toPersist.header.revision = nextRevision;

    const payloadStr = JSON.stringify(toPersist);
    const envelope: SlotEnvelope = {
      checksum: fnv1a32(payloadStr),
      snapshot: toPersist,
    };

    const slotKey = SLOT_KEYS[nextSlot];
    const candidate = JSON.stringify(envelope);
    let previous: string | null = null;
    let staged = false;
    try {
      previous = this.backend.getItem(slotKey);
      // Never let a stale tab replace the user’s import backup.
      if (beforeImport) this.backend.setItem(BACKUP_KEY, this.exportJson(beforeImport));
      // 1. Write candidate slot
      this.backend.setItem(slotKey, candidate);
      staged = true;
      // 2. Read back and verify before flipping pointer
      const verify = this.readSlot(nextSlot);
      if (!verify.snapshot || verify.snapshot.header.revision !== nextRevision) {
        throw new Error(`Read-back verification failed: ${verify.error}`);
      }
      // 3. Flip active pointer
      const nextMeta: StoreMeta = {
        savedAt: Date.now(),
        activeSlot: nextSlot,
        revision: nextRevision,
        schemaVersion: toPersist.header.schemaVersion,
        tabId: this.tabId,
      };
      const encoded = JSON.stringify(nextMeta);
      this.backend.setItem(META_KEY, encoded);
      staged = false;
      if (this.backend.getItem(META_KEY) !== encoded) throw new Error('Pointer verification failed');
      this.savedAt = nextMeta.savedAt;
      this.hasProgress = true;
      this.activeSlot = nextSlot;
      this.knownRevision = nextRevision;
      snapshot.header.revision = nextRevision;
      return { ok: true, reason: 'saved' };
    } catch {
      // In particular, a failed first import must not become a valid orphan
      // that wins recovery on the next launch. Never undo another tab's write.
      try {
        if (staged && this.backend.getItem(slotKey) === candidate) {
          if (previous === null) this.backend.removeItem(slotKey);
          else this.backend.setItem(slotKey, previous);
        }
      } catch { /* Storage is no longer accessible. Leave both slots untouched. */ }
      this.temporaryMode = true;
      this.lastWarning = '存储空间不足或被拒绝，本次仅临时保存（可导出 JSON）';
      return { ok: false, reason: 'storage_error', warning: this.lastWarning };
    }
  }

  exportJson(snapshot: RecoverySnapshot): string {
    const clean = cloneSnapshot(snapshot);
    return JSON.stringify(
      {
        format: 'wildark.recovery.export',
        schemaVersion: clean.header.schemaVersion,
        checksum: fnv1a32(JSON.stringify(clean)),
        snapshot: clean,
      },
      null,
      2
    );
  }

  previewJson(rawJson:string) {
    // Validate and migrate the same way as import, with no persistent backend.
    const result = new RecoveryStore(null).importJson(rawJson);
    const s = result.snapshot;
    if(!s)return {error:result.error ?? '存档校验失败'};
    const stage = s.rewards.firstIrrigation ? '已通水' : '检修中';
    const summary = [stage, '住宅 '+(s.homestead?.studios?.length??0)+' 栋','产线设备 '+(s.factory?.machines.length??0)+' 台',
      '电池 '+s.battery.energyJ+' J','木料 '+(s.homestead?.cargo.wood??0),'铁件 '+(s.homestead?.cargo.metal??0)].join('　');
    return {summary};
  }

  importJson(rawJson: string, currentSnapshot?: RecoverySnapshot): ImportResult {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      return { ok: false, error: 'JSON 解析失败，请检查文件内容' };
    }

    let candidate: unknown = parsed;
    if (isPlainObject(parsed) && parsed.format === 'wildark.recovery.export' && parsed.snapshot) {
      if (typeof parsed.checksum === 'number') {
        const expected = fnv1a32(JSON.stringify(parsed.snapshot));
        if (expected !== parsed.checksum) {
          return { ok: false, error: '导出文件校验和不匹配，可能已被篡改或截断' };
        }
      }
      candidate = parsed.snapshot;
    }

    const check = validateSnapshot(candidate);
    if (!check.valid) {
      return { ok: false, error: check.error ?? '存档校验未通过' };
    }

    const imported = migrateSnapshot(cloneSnapshot(candidate as RecoverySnapshot));
    // Bump revision & reset runtime physics epochs so imported world binds cleanly
    imported.header.revision = Math.max(this.knownRevision + 1, imported.header.revision + 1);
    for (const v of imported.veins) {
      v.epoch += 1;
    }

    // Explicitly memory-only sessions still support migration previews. A
    // failed persistent import must never swap the live scene to an unsaved world.
    if (!this.backend) return { ok: true, persisted: false, snapshot: imported };
    const saved = this.commit(imported, currentSnapshot);
    if (!saved.ok) return { ok: false, persisted: false, error: '当前世界未替换。' + saved.warning };
    return { ok: true, persisted: true, snapshot: imported };
  }
}
