import type { PhysicsWorld } from '../../physics/PhysicsWorld';
import {
  advanceRecovery,
  collectBenchOutput,
  collectDrop,
  collectFactoryToBag,
  collectRecoveryBox,
  crankBattery,
  installPumpKits,
  queueMissingForPump,
  queueRecipe,
  stepRecovery,
  toggleBatterySwitch,
  toggleBenchPause,
  togglePipeConnection,
  togglePumpPower,
  togglePumpValve,
} from '../sim/engine';
import {
  createFactoryState,
  deployStarterLine,
  dismantleMachine,
  exportBlueprint,
  FACTORY_CONFIG,
  placeMachine,
} from '../sim/factory';
import { countInInventory } from '../sim/inventory';
import {
  ITEM_BY_ID,
  TICK_MS,
  WORLD_CONFIG,
  type ItemId,
  type PendingDrop,
  type RecipeId,
  type RecoverySnapshot,
  type StepResult,
} from '../sim/types';
import { RecoveryStore, type StorageBackend } from '../storage/store';
import { FactoryYard } from './FactoryYard';
import { FractureBridge } from './FractureBridge';
import { ServiceYard } from './ServiceYard';

export type InteractableKind =
  | 'drop'
  | 'recovery_box'
  | 'bench'
  | 'battery'
  | 'pump'
  | 'pipe'
  | 'seedbed'
  | 'factory_terminal';

export interface RecoveryInteractable {
  kind: InteractableKind;
  id: string;
  label: string;
  prompt: string;
  detail: string;
  position: { x: number; y: number; z: number };
  distance: number;
}

export interface RecoveryEventSink {
  onLog?: (message: string, phase?: 'thermal' | 'cryo' | 'kinetic' | 'bio') => void;
  onSound?: (kind: 'ui' | 'ready' | 'shatter') => void;
  onOpenBench?: () => void;
}

const MAX_CATCHUP_STEPS_PER_FRAME = 5;

/**
 * Runtime coordinator uniting the pure deterministic S1+S2 recovery simulation,
 * 100ms fixed-step accumulator (driven by scaledDt), Rapier FractureBridge,
 * 3D ServiceYard & FactoryYard visuals, and versioned dual-slot RecoveryStore.
 */
export class RecoveryController {
  public state: RecoverySnapshot;
  public readonly store: RecoveryStore;
  public readonly bridge: FractureBridge;
  public readonly yard: ServiceYard;
  public readonly factoryYard: FactoryYard;

  private accumulatorMs = 0;
  private lastPumpedMl = 0;
  private dirtyTicks = 0;
  private dirty = false;
  private clockTime = 0;
  public loadWarning = '';

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly sink: RecoveryEventSink = {},
    backend?: StorageBackend | null
  ) {
    this.store = new RecoveryStore(backend);
    const loaded = this.store.load();
    this.state = loaded.snapshot;
    this.state.factory ??= createFactoryState(this.state.rewards.firstIrrigation);
    if (this.state.rewards.firstIrrigation) this.state.factory.unlocked = true;
    this.loadWarning = loaded.warning ?? '';
    this.bridge = new FractureBridge(physics);
    this.yard = new ServiceYard(physics);
    this.factoryYard = new FactoryYard(physics);
  }

  public mount(isReset = false): void {
    this.state.factory ??= createFactoryState(this.state.rewards.firstIrrigation);
    this.bridge.mount(this.state, isReset);
    this.yard.mount();
    this.factoryYard.mount(this.state.factory);
    this.yard.update(this.state, 0, this.clockTime, 0);
    if (isReset) {
      this.saveNow();
    }
  }

  /**
   * Advances simulation ONLY on active gameplay frames using `scaledDt` (honors slow-motion,
   * never advances during title, codex, graphics settings, viewing, or document hidden).
   */
  public update(scaledDt: number, rawDt: number, activeGameplay: boolean): StepResult[] {
    this.clockTime += Math.max(0, rawDt);

    // 1. Always drain real physics fracture receipts on active frames
    const newDrops = activeGameplay ? this.bridge.flushFractures(this.state) : [];
    for (const drop of newDrops) {
      const def = ITEM_BY_ID.get(drop.itemId);
      this.sink.onLog?.(`矿脉破裂！掉落 ${def?.name ?? drop.itemId} ×${drop.qty}（靠近按 F 拾取）`, 'kinetic');
      this.sink.onSound?.('shatter');
      this.dirty = true;
    }

    // 2. Fixed 100ms step accumulator from scaledDt
    const results: StepResult[] = [];
    if (activeGameplay && scaledDt > 0) {
      this.accumulatorMs += scaledDt * 1000;
      let steps = 0;
      let pumpedThisFrame = 0;

      while (this.accumulatorMs >= TICK_MS && steps < MAX_CATCHUP_STEPS_PER_FRAME) {
        this.accumulatorMs -= TICK_MS;
        const res = stepRecovery(this.state);
        results.push(res);
        steps++;
        pumpedThisFrame += res.pumpedMl;

        if (Object.keys(res.benchProduced).length > 0) {
          this.dirty = true;
          for (const [id, qty] of Object.entries(res.benchProduced)) {
            const name = ITEM_BY_ID.get(id as ItemId)?.name ?? id;
            this.sink.onLog?.(`检修台完工：${name} ×${qty}`, 'cryo');
          }
          this.sink.onSound?.('ready');
        }
        if (res.pumpedMl > 0) {
          this.dirty = true;
        }
        if (res.firstIrrigationTriggered) {
          this.dirty = true;
          this.sink.onSound?.('shatter');
          this.sink.onLog?.(
            '第一畦苗床已通水 10.0 L！解锁复种图纸与起始花种袋，可前往树庭屋顶试种',
            'bio'
          );
          this.bridge.syncDropMeshes(this.state);
          this.saveNow();
        }
      }

      // Prevent unbounded backlog after tab hide or frame hitch
      if (this.accumulatorMs > TICK_MS * MAX_CATCHUP_STEPS_PER_FRAME) {
        this.accumulatorMs = 0;
      }

      this.lastPumpedMl = pumpedThisFrame;
      if (steps > 0) {
        this.dirtyTicks += steps;
      }
    } else {
      this.lastPumpedMl = 0;
    }

    if (this.dirty && (newDrops.length > 0 || this.dirtyTicks >= 20)) {
      this.saveNow();
    }

    // 3. Refresh 3D visuals strictly from real sim state
    this.bridge.updateVisuals(this.clockTime);
    this.yard.update(this.state, Math.max(0, rawDt), this.clockTime, this.lastPumpedMl);
    if (this.state.factory) {
      this.factoryYard.update(this.state.factory, Math.max(0, rawDt), this.clockTime);
    }

    return results;
  }

  public saveNow(): void {
    this.dirty = false;
    this.dirtyTicks = 0;
    this.store.save(this.state);
  }

  /**
   * Computes the single active contextual interactable within reach of the player.
   * Prompt and execution always use this exact candidate.
   */
  public findInteractable(
    feet: { x: number; y: number; z: number },
    eligible: boolean
  ): RecoveryInteractable | null {
    if (!eligible) return null;

    // 1. Ground ore drop has highest local priority inside the cave
    const drop = this.bridge.nearestDrop(this.state, feet, 2.65);
    if (drop) {
      const name = ITEM_BY_ID.get(drop.itemId)?.name ?? drop.itemId;
      return {
        kind: 'drop',
        id: drop.dropId,
        label: name,
        prompt: `F　拾取 ${name} ×${drop.qty}`,
        detail: '转入检修背包',
        position: drop.position,
        distance: Math.hypot(feet.x - drop.position.x, feet.z - drop.position.z),
      };
    }

    const yCfg = WORLD_CONFIG.yard;
    const candidates: RecoveryInteractable[] = [];
    const dist2d = (p: { x: number; y: number; z: number }) =>
      Math.hypot(feet.x - p.x, feet.z - p.z);

    // 2. Recovery box (only prominent when holding items)
    const boxItems = this.state.pendingDrops.filter((d) => d.inRecoveryBox && d.qty > 0);
    if (boxItems.length > 0) {
      const d = dist2d(yCfg.recoveryBox);
      if (d <= 2.5 && Math.abs(feet.y - yCfg.recoveryBox.y) <= 2.0) {
        const count = boxItems.reduce((sum, x) => sum + x.qty, 0);
        candidates.push({
          kind: 'recovery_box',
          id: 'recovery_box',
          label: '找回箱',
          prompt: `F　领取找回物资 (${count} 件)`,
          detail: '归还已登记的遗失物资',
          position: yCfg.recoveryBox,
          distance: d,
        });
      }
    }

    // 3. Composite Service Bench
    const dBench = dist2d(yCfg.bench);
    if (dBench <= 2.8 && Math.abs(feet.y - yCfg.bench.y) <= 2.0) {
      candidates.push({
        kind: 'bench',
        id: 'service_bench',
        label: '复合检修台',
        prompt: 'F　打开复合检修台',
        detail: this.state.bench.lastDetail,
        position: yCfg.bench,
        distance: dBench,
      });
    }

    // 4. Battery Box & Hand Crank
    const dBat = dist2d(yCfg.battery);
    if (dBat <= 2.5 && Math.abs(feet.y - yCfg.battery.y) <= 2.0) {
      const kj = (this.state.battery.energyJ / 1000).toFixed(1);
      const capKj = (this.state.battery.capJ / 1000).toFixed(0);
      const full = this.state.battery.energyJ >= this.state.battery.capJ;
      candidates.push({
        kind: 'battery',
        id: 'battery_box',
        label: '检修电池箱',
        prompt: full ? `电池已满 (${kj}/${capKj} kJ)` : `F　手摇充电 +3 kJ (${kj}/${capKj} kJ)`,
        detail: `最大输出 6 kW · 当前负载 ${(this.state.battery.lastDrawW / 1000).toFixed(1)} kW`,
        position: yCfg.battery,
        distance: dBat,
      });
    }

    // 5. Electric Water Pump
    const dPump = dist2d(yCfg.pump);
    if (dPump <= 2.65 && Math.abs(feet.y - yCfg.pump.y) <= 2.0) {
      const p = this.state.pump;
      const carriedKits = countInInventory(this.state.bag, 'kit');
      let prompt: string;
      if (p.installedKits < p.requiredKits) {
        prompt =
          carriedKits > 0
            ? `F　安装水泵检修件 (${p.installedKits}/${p.requiredKits})`
            : `F　检查水泵（缺泵件 ${p.installedKits}/${p.requiredKits}）`;
      } else if (!p.valveOpen) {
        prompt = 'F　拧开水泵引水阀';
      } else if (!p.powerOn) {
        prompt = 'F　合闸启动水泵 (2 kW)';
      } else {
        prompt = 'F　关闭水泵电源';
      }
      candidates.push({
        kind: 'pump',
        id: 'water_pump',
        label: '检修水泵',
        prompt,
        detail: p.lastDetail,
        position: yCfg.pump,
        distance: dPump,
      });
    }

    // 6. Disconnectable Pipe Union
    const dPipe = dist2d(yCfg.pipeUnion);
    if (dPipe <= 2.35 && Math.abs(feet.y - yCfg.pipeUnion.y) <= 2.0) {
      candidates.push({
        kind: 'pipe',
        id: 'pipe_union',
        label: '引水管接头',
        prompt: this.state.pump.pipeConnected ? 'F　断开引水管接头' : 'F　接通引水管接头',
        detail: this.state.pump.pipeConnected ? '管路已接通' : '管路已断开，水泵停机保护',
        position: yCfg.pipeUnion,
        distance: dPipe,
      });
    }

    // 7. Graduated Seedbed
    const dBed = dist2d(yCfg.seedbed);
    if (dBed <= 2.85 && Math.abs(feet.y - yCfg.seedbed.y) <= 2.0) {
      const liters = (this.state.seedbed.waterMl / 1000).toFixed(1);
      candidates.push({
        kind: 'seedbed',
        id: 'seedbed',
        label: '第一畦苗床',
        prompt: this.state.rewards.firstIrrigation
          ? `F　查看已通水苗床 (${liters}/10.0 L)`
          : `F　查看苗床水尺 (${liters}/10.0 L)`,
        detail: this.state.rewards.firstIrrigation
          ? '已解锁复种图纸与起始花种袋，可去树庭屋顶试种'
          : '累计净收水达到 10.0 L 后完成首泵复苏',
        position: yCfg.seedbed,
        distance: dBed,
      });
    }

    // 8. S2 Factory Control Terminal (at SE corner of 12x12 pad)
    const termPos = {
      x: yCfg.factoryOrigin.x + 10.8,
      y: 0,
      z: yCfg.factoryOrigin.z + 10.8,
    };
    const dTerm = dist2d(termPos);
    if (dTerm <= 2.65 && Math.abs(feet.y - termPos.y) <= 2.0) {
      const fac = this.state.factory;
      candidates.push({
        kind: 'factory_terminal',
        id: 'factory_terminal',
        label: 'S2 自动化调度终端',
        prompt: 'F　打开 S2 自动化洗矿产线终端',
        detail: fac?.unlocked
          ? fac.diagnosis.message
          : '完成首泵 10.0 L 通水后解锁 S2 自动化产线',
        position: termPos,
        distance: dTerm,
      });
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.distance - b.distance);
    return candidates[0];
  }

  /**
   * Executes the exact contextual candidate on F press. Returns true if consumed.
   */
  public performInteract(candidate: RecoveryInteractable | null): boolean {
    if (!candidate) return false;

    switch (candidate.kind) {
      case 'drop': {
        const res = collectDrop(this.state, candidate.id);
        this.bridge.syncDropMeshes(this.state);
        const name = (res.itemId && ITEM_BY_ID.get(res.itemId)?.name) ?? '矿石';
        if (res.collected > 0) {
          this.sink.onSound?.('ui');
          this.sink.onLog?.(
            res.remaining > 0
              ? `已拾取 ${name} ×${res.collected}，背包已满（现场仍余 ×${res.remaining} 待领）`
              : `已拾取 ${name} ×${res.collected}`,
            'kinetic'
          );
          this.saveNow();
        } else {
          this.sink.onLog?.('背包已满，矿堆已留在现场待领');
        }
        return true;
      }

      case 'recovery_box': {
        const count = collectRecoveryBox(this.state);
        this.bridge.syncDropMeshes(this.state);
        this.sink.onSound?.('ui');
        this.sink.onLog?.(
          count > 0 ? `已从找回箱领取 ${count} 件物资` : '背包已满，物资仍保留在找回箱'
        );
        if (count > 0) this.saveNow();
        return true;
      }

      case 'bench': {
        this.sink.onSound?.('ui');
        this.sink.onOpenBench?.();
        return true;
      }

      case 'battery': {
        const added = crankBattery(this.state, WORLD_CONFIG.battery.crankPressTicks);
        this.yard.pulseCrank();
        this.sink.onSound?.('ui');
        if (added > 0) {
          this.sink.onLog?.(
            `手摇发电 +${(added / 1000).toFixed(1)} kJ（当前 ${(this.state.battery.energyJ / 1000).toFixed(1)}/${(this.state.battery.capJ / 1000).toFixed(0)} kJ）`,
            'cryo'
          );
          this.saveNow();
        } else {
          this.sink.onLog?.('电池已满电，无需继续手摇');
        }
        return true;
      }

      case 'pump': {
        const p = this.state.pump;
        if (p.installedKits < p.requiredKits) {
          const installed = installPumpKits(this.state);
          if (installed > 0) {
            this.sink.onSound?.('ready');
            this.sink.onLog?.(
              `已安装 ${installed} 套水泵检修件（${p.installedKits}/${p.requiredKits}）`,
              'cryo'
            );
            this.saveNow();
          } else {
            const trayKits = this.state.bench.output.kit ?? 0;
            this.sink.onLog?.(
              trayKits > 0
                ? `缺泵件 ${p.installedKits}/${p.requiredKits}：检修台出料口有 ${trayKits} 套成品待领取`
                : `缺泵件 ${p.installedKits}/${p.requiredKits}：需在检修台用 4 铁锭 + 2 铜锭压装`
            );
          }
          return true;
        }
        if (!p.valveOpen) {
          togglePumpValve(this.state, true);
          this.sink.onSound?.('ui');
          this.sink.onLog?.('已拧开引水阀（再按 F 合闸启动水泵）', 'cryo');
          this.saveNow();
          return true;
        }
        const nowOn = togglePumpPower(this.state);
        this.sink.onSound?.('ui');
        this.sink.onLog?.(nowOn ? '水泵已合闸通电' : '水泵电源已断开', 'cryo');
        this.saveNow();
        return true;
      }

      case 'pipe': {
        const connected = togglePipeConnection(this.state);
        this.sink.onSound?.('ui');
        this.sink.onLog?.(
          connected ? '引水管已重新接通' : '引水管已断开（水泵停机不空耗）',
          'cryo'
        );
        this.saveNow();
        return true;
      }

      case 'seedbed': {
        const liters = (this.state.seedbed.waterMl / 1000).toFixed(1);
        this.sink.onSound?.('ui');
        if (this.state.rewards.firstIrrigation) {
          this.sink.onLog?.(
            `苗床已完成首轮通水 (${liters}/10.0 L)，复种图纸、花种与 S2 自动化产线已解锁`,
            'bio'
          );
        } else {
          this.sink.onLog?.(
            `第一畦苗床当前受水 ${liters}/10.0 L · 水泵状态：${this.state.pump.lastDetail}`
          );
        }
        return true;
      }

      case 'factory_terminal': {
        this.sink.onSound?.('ui');
        this.sink.onOpenBench?.();
        return true;
      }
    }
  }

  // Convenience UI action wrappers that always persist cleanly
  public uiQueueRecipe(recipeId: RecipeId, count = 1): number {
    const n = queueRecipe(this.state, recipeId, count);
    if (n > 0) this.saveNow();
    return n;
  }

  public uiQueueMissing(): number {
    const n = queueMissingForPump(this.state);
    if (n > 0) this.saveNow();
    return n;
  }

  public uiCollectOutput(): Partial<Record<ItemId, number>> {
    const moved = collectBenchOutput(this.state);
    if (Object.keys(moved).length > 0) this.saveNow();
    return moved;
  }

  public uiCollectRecoveryBox(): number {
    const n = collectRecoveryBox(this.state);
    if (n > 0) {
      this.bridge.syncDropMeshes(this.state);
      this.saveNow();
    }
    return n;
  }

  public uiToggleBenchPause(): boolean {
    const paused = toggleBenchPause(this.state);
    this.saveNow();
    return paused;
  }

  public uiToggleBatterySwitch(): boolean {
    const on = toggleBatterySwitch(this.state);
    this.saveNow();
    return on;
  }

  public uiCrankBattery(): number {
    const added = crankBattery(this.state, WORLD_CONFIG.battery.crankPressTicks);
    this.yard.pulseCrank();
    if (added > 0) this.saveNow();
    return added;
  }

  public uiInstallPumpKits(): number {
    const n = installPumpKits(this.state);
    if (n > 0) this.saveNow();
    return n;
  }

  public uiDeployStarterLine(): number {
    this.state.factory ??= createFactoryState(this.state.rewards.firstIrrigation);
    if (!this.state.factory.unlocked) return 0;
    const count = deployStarterLine(this.state.factory, false);
    this.factoryYard.update(this.state.factory, 0, this.clockTime);
    this.sink.onLog?.('S2 借出洗矿产线已部署至 12×12 工业地块（24 kW 调试供电，尾料箱上限 10）', 'cryo');
    this.saveNow();
    return count;
  }

  public uiToggleBrickPress(): boolean {
    const fac = this.state.factory;
    if (!fac || !fac.unlocked) return false;
    const existing = fac.machines.find((m) => m.kind === 'brickPress');
    if (existing) {
      dismantleMachine(fac, existing.id);
      this.factoryYard.update(fac, 0, this.clockTime);
      this.saveNow();
      return false;
    }
    const res = placeMachine(fac, 'brickPress', 7, 7, 90, { loaned: true, id: 'loan:brickPress' });
    if (res.ok) {
      this.factoryYard.update(fac, 0, this.clockTime);
      this.sink.onLog?.('已接入尾料压砖机 (3 kW)：2 尾料 → 1 路基砖，解除洗矿堵塞', 'cryo');
      this.saveNow();
    }
    return res.ok;
  }

  public uiToggleFactoryPowerMode(): number {
    const fac = this.state.factory;
    if (!fac) return 0;
    fac.sourceW =
      fac.sourceW === FACTORY_CONFIG.debugSourceW
        ? FACTORY_CONFIG.brownoutTestW
        : FACTORY_CONFIG.debugSourceW;
    this.saveNow();
    return fac.sourceW;
  }

  public uiToggleFactorySeam(): 'sample' | 'branch' {
    const fac = this.state.factory;
    if (!fac) return 'sample';
    fac.seamMode = fac.seamMode === 'sample' ? 'branch' : 'sample';
    this.saveNow();
    return fac.seamMode;
  }

  public uiCollectFactoryOutputs(): { fe: number; roadBrick: number } {
    const moved = collectFactoryToBag(this.state);
    if (moved.fe > 0 || moved.roadBrick > 0) this.saveNow();
    return moved;
  }

  public uiExportBlueprint(): string {
    const fac = this.state.factory ?? createFactoryState(false);
    return JSON.stringify(exportBlueprint(fac, 'S2 洗矿线蓝图'), null, 2);
  }

  public uiTogglePumpPower(): boolean {
    const on = togglePumpPower(this.state);
    this.saveNow();
    return on;
  }

  public uiTogglePumpValve(): boolean {
    const open = togglePumpValve(this.state);
    this.saveNow();
    return open;
  }

  public uiTogglePipe(): boolean {
    const conn = togglePipeConnection(this.state);
    this.saveNow();
    return conn;
  }

  public exportSaveJson(): string {
    return this.store.exportJson(this.state);
  }

  public importSaveJson(raw: string): { ok: boolean; error?: string } {
    const res = this.store.importJson(raw, this.state);
    if (!res.ok || !res.snapshot) return { ok: false, error: res.error };
    this.state = res.snapshot;
    this.state.factory ??= createFactoryState(this.state.rewards.firstIrrigation);
    this.accumulatorMs = 0;
    this.bridge.mount(this.state, false);
    this.yard.update(this.state, 0, this.clockTime, 0);
    this.factoryYard.update(this.state.factory, 0, this.clockTime);
    return { ok: true };
  }

  /**
   * Read-only dynamic route step for PRTS J-menu & compass tracking.
   * Derived strictly from verified physical, inventory, and water flow state.
   */
  public routeGuidance(feet?: { x: number; y: number; z: number }): {
    point: { x: number; y: number; z: number };
    tip: string;
    done: boolean;
    stageLabel: string;
  } {
    const s = this.state;
    const yCfg = WORLD_CONFIG.yard;
    const underground = (feet?.y ?? 0) < -1.5;

    const toSurface = (
      target: { x: number; y: number; z: number },
      tip: string,
      stageLabel: string
    ) => {
      if (underground) {
        return {
          point: feet && feet.z < -25 ? yCfg.caveExit : yCfg.cavePortal,
          tip: '沿地下隧道斜坡返回地上检修院',
          done: false,
          stageLabel,
        };
      }
      return { point: target, tip, done: false, stageLabel };
    };

    const toUnderground = (
      target: { x: number; y: number; z: number },
      tip: string,
      stageLabel: string
    ) => {
      if (feet && feet.y > -1.0 && (feet.z > -4.5 || Math.abs(feet.x - 53) > 4.5)) {
        return {
          point: yCfg.cavePortal,
          tip: '从矿井入口沿隧道斜坡下探地下巨晶矿洞',
          done: false,
          stageLabel,
        };
      }
      return { point: target, tip, done: false, stageLabel };
    };

    if (s.rewards.firstIrrigation) {
      return {
        point: { x: 83, y: 13.5, z: 12 },
        tip: '第一畦苗床已通水 10.0 L · 去树庭屋顶试种',
        done: true,
        stageLabel: '已通水',
      };
    }

    const groundDrop = s.pendingDrops.find((d) => !d.inRecoveryBox && d.qty > 0);
    if (groundDrop) {
      const name = ITEM_BY_ID.get(groundDrop.itemId)?.name ?? groundDrop.itemId;
      return toUnderground(
        groundDrop.position,
        `按 F 拾取掉落的 ${name} ×${groundDrop.qty}`,
        '拾取矿石'
      );
    }

    const boxDrop = s.pendingDrops.find((d) => d.inRecoveryBox && d.qty > 0);
    if (boxDrop) {
      return toSurface(yCfg.recoveryBox, '到找回箱按 F 领取遗失物资', '找回物资');
    }

    const kitsMissing = s.pump.requiredKits - s.pump.installedKits;
    if (kitsMissing > 0) {
      const carriedKits = countInInventory(s.bag, 'kit');
      if (carriedKits > 0) {
        return toSurface(
          yCfg.pump,
          `携带泵件到水泵按 F 安装 (${s.pump.installedKits}/${s.pump.requiredKits})`,
          '安装泵件'
        );
      }

      const trayKits = s.bench.output.kit ?? 0;
      if (trayKits > 0) {
        return toSurface(
          yCfg.bench,
          `到复合检修台领取已压装的水泵检修件 ×${trayKits}`,
          '领取泵件'
        );
      }

      const unmined = s.veins.find((v) => v.remainingUnits > 0);
      if (unmined) {
        return toUnderground(
          unmined.position,
          `在地下巨晶矿洞破开 ${unmined.label}（凝霜+动能、重岩撞击或爆破）`,
          '探索破矿'
        );
      }

      if (s.battery.energyJ < 400) {
        return toSurface(yCfg.battery, '电池余量不足，到电池箱按 F 手摇充能', '手摇充能');
      }

      return toSurface(
        yCfg.bench,
        s.bench.activeJob
          ? `检修台加工中：${s.bench.lastDetail}`
          : '到复合检修台按 F 熔炼铁铜并压装 2 套泵件',
        '冶炼压装'
      );
    }

    if (!s.pump.pipeConnected) {
      return toSurface(yCfg.pipeUnion, '引水管已断开，靠近接头按 F 接通管路', '接通管路');
    }
    if (!s.pump.valveOpen) {
      return toSurface(yCfg.pump, '靠近水泵按 F 拧开引水阀', '开启水阀');
    }
    if (!s.battery.switchOn || s.battery.energyJ < 200) {
      return toSurface(
        yCfg.battery,
        !s.battery.switchOn ? '打开电池箱总闸' : '电池电量不足，按 F 手摇充能',
        '接通电力'
      );
    }
    if (!s.pump.powerOn) {
      return toSurface(yCfg.pump, '靠近水泵按 F 合闸通电开始供水', '通电供水');
    }

    return toSurface(
      yCfg.seedbed,
      `供水中 · 苗床水尺 ${(s.seedbed.waterMl / 1000).toFixed(1)} / 10.0 L`,
      '农田供水'
    );
  }

  public advanceTicksForTest(ticks: number): StepResult[] {
    return advanceRecovery(this.state, ticks);
  }
}
