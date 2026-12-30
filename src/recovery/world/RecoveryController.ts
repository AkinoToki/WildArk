import { inRegion } from '../../world/WorldFrame';
import { createHomeTrial, RainOrder, type YardMode } from './StormContract';
import { pollPlates,vent } from '../sim/ember';
import { MineNavigator } from './MineRoute';
import { mineCount,minePowered,resetMinePower } from '../sim/mineCircuit';
import { mineStop,nextMineGoal,excerpts,ending,bridgeStatus } from './MineGuide';
import { readyIn, freightLeft } from '../sim/roster';
import { bottleCapacity } from '../sim/homestead';
import { ShoreChannel } from './ShoreChannel';
import chemistry from '../../../data/chemistry_rules.json';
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
  ECOLOGY_CONFIG,
  applyEcologyAction,
  isEcologyActive,
  type EcologyAction,
  type EcologyResult,
} from '../sim/ecology';
import {
  applyBlueprint,
  availableLoanIds,
  createFactoryState,
  deployTwinLines,
  factoryLines,
  isCellInBounds,
  machineAt,
  toggleFactoryLine,
  deployStarterLine,
  dismantleMachine,
  exportBlueprint,
  FACTORY_CONFIG,
  placeMachine,
} from '../sim/factory';
import { traceFactory } from '../sim/factoryNetwork';
import { countInInventory } from '../sim/inventory';
import {
  ITEM_BY_ID,
  TICK_MS,
  WORLD_CONFIG,
  type ItemId,
  type RecipeId,
  type RecoverySnapshot,
  type StepResult,
} from '../sim/types';
import { createDeliveryTrial, createLineTrial, createRescueTrial } from '../storage/deliveryTrial';
import { createIrrigatedTrial, RecoveryStore, type StorageBackend } from '../storage/store';
import { FACTORY_TERMINAL, FactoryYard } from './FactoryYard';
import { GARDEN_POINTS, GardenYard } from './GardenYard';
import { FractureBridge } from './FractureBridge';
import { ServiceYard } from './ServiceYard';

export type RecoveryTab = 'service' | 'garden' | 'factory' | 'save';
type GardenStation = keyof typeof GARDEN_POINTS;
const STATION_NAMES: Record<GardenStation, string> = {
  field: '复种田', maple: '糖枫林', hive: '授粉花带', kitchen: '野外厨房',
};

export type InteractableKind =
  | 'drop'
  | 'recovery_box'
  | 'bench'
  | 'battery'
  | 'pump'
  | 'pipe'
  | 'seedbed'
  | 'garden'
  | 'deep_mine'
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
  onOpenBench?: (tab?: RecoveryTab, station?: string) => void;
}

const MAX_CATCHUP_STEPS_PER_FRAME = 5;

/**
 * Runtime coordinator uniting the pure deterministic recovery simulation,
 * 100ms fixed-step accumulator (driven by scaledDt), Rapier FractureBridge,
 * 3D yard visuals, and versioned dual-slot RecoveryStore.
 */
export class RecoveryController {
  public state: RecoverySnapshot;
  public readonly store: RecoveryStore;
  public readonly bridge: FractureBridge;
  public readonly channel: ShoreChannel;
  public readonly yard: ServiceYard;
  public readonly factoryYard: FactoryYard;
  public readonly garden: GardenYard;
  public onStateChange?: () => void;

  // Keep the original state and partial tick untouched while the player experiments.
  private parked?: { state: RecoverySnapshot; accumulatorMs: number; delivery: boolean | 'lines' | 'rescue' | YardMode };
  public order?: RainOrder;

  private accumulatorMs = 0;
  get stepDebtMs() { return this.accumulatorMs; }
  private lastPumpedMl = 0;
  private dirtyTicks = 0;
  private dirty = false;
  private clockTime = 0;
  public raining = false;
  public sheltered = false;
  readonly navigator=new MineNavigator();
  private liftClock=-1;
  get ridingLift(){return this.liftClock>=0;}
  get liftProgress(){return this.ridingLift ? Math.min(1,this.liftClock/3.8):0;}
  // The cab and player rise together until the upper transfer tunnel. Returning
  // to 07 changes only location. It must not heal, start a trial or reset SP.
  advanceLift(dt:number){
    if(!this.ridingLift || !minePowered(this.state))return;
    this.liftClock+=Math.min(.05,Math.max(0,dt));
    const t=Math.min(1,this.liftProgress*1.12),rise=11.68*t*t*(3-2*t);
    const arrived=this.liftProgress>=1;
    this.bridge.deep?.annex.show(this.state,arrived?0:rise);
    if(arrived)this.liftClock=-1;
    return {rise,arrived};
  }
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
    this.channel = new ShoreChannel(physics);
    this.bridge = new FractureBridge(physics, this.channel);
    this.yard = new ServiceYard(physics);
    this.factoryYard = new FactoryYard(physics);
    this.garden = new GardenYard(physics);
  }

  public mount(isReset = false): void {
    this.liftClock=-1;
    this.navigator.reset();
    this.state.factory ??= createFactoryState(this.state.rewards.firstIrrigation);
    inRegion(this.physics,'outpost07',()=>this.bridge.mount(this.state,isReset));
    inRegion(this.physics,'frostlake',()=>this.channel.mount(this.state.homestead));
    this.physics.frame?.bind('frostlake',this.channel.view.bed);
    inRegion(this.physics,'outpost07',()=>{
      this.yard.mount();
      this.factoryYard.mount(this.state.factory!);
    });
    inRegion(this.physics,'maplevale',()=>this.garden.mount());
    this.physics.frame?.bind('maplevale',this.garden.root);
    this.syncGarden(0);
    this.yard.update(this.state, 0, this.clockTime, 0);
    if (isReset) {
      this.saveNow();
    }
  }

  /**
   * Advances simulation ONLY on active gameplay frames using `scaledDt` (honors slow-motion,
   * never advances during title, codex, graphics settings, viewing, or document hidden).
   */
  public update(scaledDt: number, rawDt: number, activeGameplay: boolean, physicsAdvanced = false): StepResult[] {
    const region = this.physics.frame?.region;
    const highland = !region || region==='highlands';
    if(physicsAdvanced)this.physics.meadow.chimney=highland&&!this.inTrial&&this.state.expedition?.beacon?vent:undefined;
    this.clockTime += Math.max(0, rawDt);

    // 1. Always drain real physics fracture receipts on active frames
    const deep=!region || region==='quarry04' ? this.bridge.deep : undefined;
    if(activeGameplay && physicsAdvanced && deep){
      const before=mineCount(this.state);
      const sample=deep.scale.step(this.state,scaledDt);
      const receipt=deep.annex.circuit.tick(this.state,scaledDt);
      if(sample || receipt){
        const n=mineCount(this.state);
        const msg=sample?'A 样本柜已解锁':receipt==='brake'?'C 双卷筒制动锁定':receipt==='both'?'C、E 两站确认':'E 集水井已排空';
        const next=n===3?'事故记录已补全，按 5 查阅':before<2 && n>=2?'检修桥正在展开，等待止步栏降下':'再完成一站即可开桥';
        this.sink.onSound?.('ready');
        this.sink.onLog?.(msg+'　·　'+next,'bio');
        this.saveNow();
      }
      deep.annex.show(this.state);
    }
    deep?.update(rawDt);
    const newDrops = activeGameplay ? this.bridge.flushFractures(this.state) : [];
    if (activeGameplay && this.channel.flush(this.state)) {
      this.sink.onLog?.(this.state.homestead!.stops[0].restored
        ? '冰岩破开，湖水正流向桥下的田地' : '引渠已清 · 修好湖边种子库，打开进水口', 'cryo');
      this.saveNow();
    }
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
        // Sample before the tick so the last frame of a harvest or buff is persisted.
        if (this.state.ecology && isEcologyActive(this.state.ecology)) this.dirty = true;
        const rota=this.state.roster;
        if(rota&&(readyIn(rota,this.state.header.tick)||freightLeft(rota,this.state.header.tick)))this.dirty=true;
        const home = this.state.homestead;
        if (
          home &&
          ((home.neighbors && (home.neighbors.fed || home.neighbors.rested || home.neighbors.ticket)) ||
            (this.raining && !this.sheltered && home.flaskMl < bottleCapacity) ||
            home.pieces.some((p) => !!p.at) ||
            home.freight?.orders.some((order) => order.elapsed < order.duration) ||
            home.succession?.sites.length ||
            home.stops.some((stop) => stop.cooldown))
        ) {
          this.dirty = true;
        }
        const res = stepRecovery(this.state, { raining: this.raining, sheltered:this.sheltered });
        if(highland&&physicsAdvanced&&!this.inTrial){
          const signal=pollPlates(this.state,this.physics.meadow,false);
          if(signal){
            this.sink.onLog?.(signal,'thermal');
            this.saveNow();
          }
        }
        if(this.order?.tick()) this.sink.onLog?.('雨夜抢修完成 · 已解锁松风小屋图纸','bio');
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
        if (res.distributionChanged || res.pumpedMl > 0 || res.energySpentJ > 0 || this.state.grid?.pumpRunning || this.state.factory?.machines.length) {
          this.dirty = true;
        }
        if (res.firstIrrigationTriggered) {
          this.dirty = true;
          this.sink.onSound?.('shatter');
          this.sink.onLog?.(
            '首泵通水 · 南侧花田可以播种了，西北角的洗矿线也已开放',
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

    // An otherwise idle yard only needs a checkpoint every ten seconds.
    if ((this.state.climate && this.dirtyTicks >= 100) ||
        (this.dirty && (newDrops.length > 0 || this.dirtyTicks >= 20))) {
      this.saveNow();
    }

    // 3. Refresh 3D visuals strictly from real sim state
    this.syncGarden(Math.max(0, rawDt));
    this.bridge.updateVisuals(this.clockTime);
    this.channel.view.update(this.state.homestead,
      (this.channel.gate?.state.temperature ?? 0) <= chemistry.thermal.chillThreshold,
      activeGameplay ? Math.max(0,scaledDt) : 0);
    this.yard.update(this.state, Math.max(0, rawDt), this.clockTime, this.lastPumpedMl);
    if (this.state.factory) {
      this.factoryYard.update(this.state.factory, Math.max(0, rawDt), this.clockTime);
    }

    return results;
  }

  private syncGarden(dt: number): void {
    const eco = this.state.ecology;
    const { maple, field } = ECOLOGY_CONFIG;
    this.garden.update({
      unlocked: !!eco && this.state.rewards.firstIrrigation,
      tree: eco?.maple.stage === 'felled' ? -1
        : eco?.maple.stage === 'growing' ? eco.maple.growthTicks / maple.growthTicks : 1,
      crop: (eco?.field.growthTicks ?? 0) / field.growthTicks,
      water: (eco?.field.moistureMl ?? 0) / field.moistureCapMl,
      hive: !!eco?.apiary.built,
      pollinating: eco?.field.stage === 'bloom' && eco.field.moistureMl > 0,
      tapped: !!eco?.maple.tapped,
      meals: eco?.ledger.cooked ?? 0,
    }, dt);
  }

  public uiEcology(action: EcologyAction): EcologyResult {
    const result = applyEcologyAction(this.state, action);
    if (result.ok) {
      this.syncGarden(0);
      this.saveNow();
      this.sink.onSound?.('ready');
    }
    return result;
  }

  public gardenGuidance() {
    const guide = (id: GardenStation, tip: string, done = false) => ({
      point: GARDEN_POINTS[id], tip, done,
    });
    const eco = this.state.ecology;
    if (!eco) return guide('field', '给苗床通水 10 L，复苏花田');
    const { stock, field, maple, apiary, ledger } = eco;
    const meal = ECOLOGY_CONFIG.kitchen;
    if (ledger.cooked) return guide('kitchen', '枫蜜行粮已做成，食用后出发吧', true);
    const needsGrain = stock.grain < meal.grain;
    const needsHoney = stock.honey < meal.honey;
    if (field.stage === 'empty' && (needsGrain || (needsHoney && !apiary.honey))) {
      return guide('field', '沿水渠向南，在花田播种。开花会引来野蜂');
    }
    if ((field.stage === 'growing' || field.stage === 'bloom') && !field.moistureMl) {
      return guide('field', '作物缺水 · 从苗床引水，一季需 1.2 L');
    }
    if (stock.sapMl < meal.sapMl) {
      if (maple.stage === 'felled') return guide('maple', '枫树已伐，种下留下的枫种');
      if (maple.stage === 'growing') return guide('maple', '枫苗长大后可以采汁');
      if (!maple.tapped) return guide('maple', '趁花田生长，去枫树上装取汁管');
      if (maple.sapMl + stock.sapMl >= meal.sapMl) return guide('maple', '收集枫汁，带回厨房');
    }
    if (needsHoney && apiary.honey) return guide('hive', '野蜂已酿蜜，去花带收蜜');
    if (needsGrain || needsHoney) {
      return guide('field', field.stage === 'mature' ? '收割谷物，留下下一季的种子' : '花期过后即可收割，趁现在看看蜂巢');
    }
    if (stock.sapMl < meal.sapMl) return guide('maple', '等枫汁积满 200 mL 再收取');
    return guide('kitchen', '在野外厨房烹制第一份枫蜜行粮');
  }

  public flushSave(): void {
    if (this.dirty || (this.state.climate && this.dirtyTicks > 0)) this.saveNow();
  }

  public saveNow(): void {
    this.dirty = false;
    this.dirtyTicks = 0;
    if (this.inTrial) return;
    const saved = this.store.save(this.state);
    if (!saved.ok) this.loadWarning = saved.warning ?? this.store.lastWarning;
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
    const region = this.physics.frame?.region;
    if (region && region!=='outpost07' && region!=='quarry04' && region!=='maplevale') return null;

    // 1. Ground ore drop has highest local priority inside the cave
    const drop = this.bridge.nearestDrop(this.state, feet, 2.65);
    if (drop && (!region || region==='outpost07')) {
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
    const scale=this.bridge.deep?.scale;
    if(scale && (!region || region==='quarry04') && feet.y < -4) {
      if(feet.x>=98){
        const station=mineStop(this.state,this.bridge.deep!.annex.circuit,feet);
        if(station)return station;
      }
      const stops:[string,number,number,number,number,string,string][]=[
        ['reset',80,-12,-38.62,2.35,'召回配重','将导轨上的配重送回起点'],
        ['ticket',88.6,-22,10.51,3.2,'车底的发车单 · 04','旧运矿线　下行空车'],
        ['sample',88,-12,-40.8,2.5,'04 号样本柜',scale.unlocked?'查阅封存记录':'请先在称重台稳定加载'],
        ['scale',88,-12,-35,4.55,'实验室称重台',scale.unlocked?'已解锁　·　查看北墙样本柜':
          '载荷 '+scale.load.toFixed(1)+' / 5　·　保持 1 秒'],
        ['cart',81.8,-12,-35,3.1,'轨道配重','从配重背后向秤台推动'],
        ['gallery',82,-12,-14,4.15,'采掘场初见台','左侧 04 号实验室　·　右侧旧矿轨'],
        ['entrance',59.4,-7.2,-35,3.1,'04 号检修廊','沿琥珀灯向下，通往采掘场']
      ];
      for(const [id,x,y,z,range,label,detail] of stops){
        const distance=Math.hypot(feet.x-x,feet.z-z);
        if(distance<=range && Math.abs(feet.y-y)<1.8)
          return {kind:'deep_mine',id,label,prompt:'F · '+label,detail,distance,position:{x,y,z}};
      }
    }
    if (region==='quarry04') return null;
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
          ? `F　打开林田 (${liters}/10.0 L)`
          : `F　查看苗床水尺 (${liters}/10.0 L)`,
        detail: this.state.rewards.firstIrrigation
          ? '引水至南侧的复种田'
          : '累计净收水达到 10.0 L 后完成首泵复苏',
        position: yCfg.seedbed,
        distance: dBed,
      });
    }

    // 8. S2 Factory Control Terminal (at SE corner of 12x12 pad)
    const termPos = FACTORY_TERMINAL;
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

    for (const [id, point] of Object.entries(GARDEN_POINTS)) {
      const distance = dist2d(point);
      if (distance > 2.45 || Math.abs(feet.y - point.y) > 2) continue;
      const label = STATION_NAMES[id as GardenStation];
      candidates.push({
        kind: 'garden', id, label, position: point, distance,
        prompt: 'F　查看' + label, detail: this.gardenGuidance().tip,
      });
    }

    return candidates.sort((a,b)=>a.distance-b.distance)
      .find(c=>!region || region===(c.kind==='garden'?'maplevale':'outpost07')) ?? null;
  }

  /**
   * Executes the exact contextual candidate on F press. Returns true if consumed.
   */
  public performInteract(candidate: RecoveryInteractable | null): boolean {
    if (!candidate) return false;

    switch (candidate.kind) {
      case 'deep_mine': {
        const scale=this.bridge.deep?.scale;
        if(!scale)return false;
        const s=this.state, c=this.bridge.deep!.annex.circuit;
        if(candidate.id==='restore'){
          if(mineCount(s)>=2 && !c.open){
            this.sink.onLog?.(bridgeStatus(c),'kinetic');
          } else if(resetMinePower(s)){
            this.saveNow();this.bridge.deep!.annex.show(s);
            this.sink.onSound?.('ready');
            this.sink.onLog?.(s.expedition?.shore?'冰岸回电 · 北岸航灯已亮，D 货梯已通电':'D 货梯已通电 · 井图按 F 追踪「冰岸回电」','bio');
          } else if(minePowered(s)){
            this.sink.onLog?.(mineCount(s)===3?ending:'复位已锁定　·　完成余下一站可补齐记录','cryo');
          } else {
            this.sink.onLog?.('联锁拒绝　·　A 称重、C 制动、E 排水中需完成任意两站','thermal');
          }
        } else if(candidate.id==='lift'){
          if(!minePowered(s))this.sink.onLog?.('货梯无电　·　完成任意两站，再到 H 手动复位','thermal');
          else if(!this.ridingLift){
            this.saveNow();this.liftClock=0;this.sink.onSound?.('ready');
          }
        } else if(candidate.id==='reset'){
          scale.recall();
          this.physics.world.updateSceneQueries();
          this.sink.onLog?.('配重已回到西侧导轨。站在黄端板外向秤台推。','kinetic');
        } else {
          const notes:Record<string,string>={
            brake:s.brake04?excerpts[1]:'右键瞄准两只卷筒，分别用 4 生息或 2 凝霜点射，让两只同时停稳。',
            pump:s.drain04?excerpts[2]:c.thawed && !c.outlet.isJammed?'用 2 凝霜封住蓝色进水阀，等水位下降。':'1 熔燃融开 E2 冰封，再用 2 凝霜或 4 生息封住 E1 进水。',
            north:c.open?'从 H 牌向南下到井心':c.bridge>0?bridgeStatus(c):'栈道西端通往 A 实验室，东端通往 C 卷扬站。',
            south:c.open?'从 H 牌向北直达井心':c.bridge>0?bridgeStatus(c):'西行去 G 旧轨，向东沿蓝管去 E 泵房。',
            shore:'封签 04 · 河滩原种　背面写着「水涨了，先送它上去。」',
            junction:minePowered(s)?'走进东边的货梯，按 F 返回 07。':'北坡到卷扬站，南坡去沉没泵房。H 复位后货梯才有电。',
            ticket:'末班车 04　空车下行，样本逆运至上层实验室。随车配重 6。',
            sample:scale.unlocked?'记录 04　停机前最后送上来的，是一粒在黑暗里发芽的种子。':'04 号柜联锁 · 秤台达到 5 并保持 1 秒',
            scale:'推入一块轨道配重，或用凝霜蓄力在秤面并排造两块冰。载荷 '+scale.load.toFixed(1)+' / 5',
            cart:'沿导轨朝东推到黄色框内。丢失时在西北侧黄台召回。',
            gallery:'从称重、制动、排水任选两站，井心复位后乘货梯回井口。按 5 查阅井图。',
            entrance:'穿过东廊后右转下坡，再向左走到临井平台。'
          };
          this.sink.onLog?.(notes[candidate.id] ?? candidate.detail,'cryo');
        }
        return true;
      }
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
          this.sink.onOpenBench?.('garden', 'field');
        } else {
          this.sink.onLog?.(
            `第一畦苗床当前受水 ${liters}/10.0 L · 水泵状态：${this.state.pump.lastDetail}`
          );
        }
        return true;
      }

      case 'garden':
        this.sink.onSound?.('ui');
        this.sink.onOpenBench?.('garden', candidate.id);
        return true;

      case 'factory_terminal': {
        this.sink.onSound?.('ui');
        this.sink.onOpenBench?.('factory');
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

  public commitFactoryEdit(): void {
    if (!this.state.factory) return;
    this.factoryYard.update(this.state.factory, 0, this.clockTime);
    this.saveNow();
  }

  public uiDeployStarterLine(twin = false): number {
    const fac = this.state.factory;
    if (!fac?.unlocked || (!twin && fac.machines.length)) return 0;
    const added = twin ? deployTwinLines(fac) : deployStarterLine(fac, false);
    if (added) {
      this.commitFactoryEdit();
      this.sink.onSound?.('ready');
    }
    return added;
  }

  public uiToggleLine(lineId: string): boolean {
    const fac = this.state.factory;
    if (!fac?.unlocked) return false;
    const paused = toggleFactoryLine(fac, lineId);
    this.commitFactoryEdit();
    return paused;
  }

  public uiToggleBrickPress(): boolean {
    const change = this.uiLineBrickPress();
    return change.ok ? !!change.added : !!this.state.factory?.machines.some((m) => m.kind === 'brickPress');
  }

  /** Attach to the selected line's own tailings bin. Never remove a different line's press. */
  public uiLineBrickPress(lineId?: string): { ok: boolean; error?: string; added?: boolean } {
    const fac = this.state.factory;
    if (!fac?.unlocked) return { ok: false, error: '先完成首泵通水' };
    const lines = factoryLines(fac);
    const line = lineId ? lines.find((entry) => entry.id === lineId) : lines[0];
    if (!line) return { ok: false, error: '先用逐格建造连接洗矿机与尾料箱' };
    const devices = fac.machines.filter((machine) => line.machineIds.includes(machine.id));
    const press = devices.find((m) => m.kind === 'brickPress');
    if (press) {
      const result = dismantleMachine(fac, press.id, this.state.bag);
      if (result.ok) this.commitFactoryEdit();
      return { ...result, added: false };
    }
    const bin = devices.find((m) => m.kind === 'tailBin');
    if (!bin) return { ok: false, error: '请先在洗矿机旁接入尾料箱' };
    const id = availableLoanIds(fac, 'brickPress')[0];
    if (!id) return { ok: false, error: '借用名额已用完，可在逐格建造中自制压砖机' };
    // Preview the same exclusive service connections as the simulation. A nearer
    // bin on a neighbouring line must not capture a quick-installed press.
    const offsets = [[2, 0], [1, 0], [-1, 0], [-2, 0], [0, 1], [0, -1], [0, 2], [0, -2]];
    for (const [dx, dz] of offsets) {
      const x = bin.gx + dx;
      const z = bin.gz + dz;
      if (!isCellInBounds(x, z) || machineAt(fac, x, z)) continue;
      const preview = structuredClone(fac);
      const options = { loaned: true, id };
      const proposed = placeMachine(preview, 'brickPress', x, z, 90, options).machine;
      if (!proposed || traceFactory(preview).presses.get(proposed)?.id !== bin.id) continue;
      const result = placeMachine(fac, 'brickPress', x, z, 90, options);
      if (result.ok) this.commitFactoryEdit();
      return { ok: result.ok, error: result.error, added: result.ok };
    }
    return { ok: false, error: '尾料箱旁没有合适的空位，请进入逐格建造另选位置' };
  }

  public uiPasteBlueprint(raw: string, gx: number, gz: number) {
    const fac = this.state.factory;
    if (!fac?.unlocked) return { ok: false, placed: 0, error: '先完成首泵通水' };
    if (!isCellInBounds(gx, gz)) {
      return { ok: false, placed: 0, error: '行和列都要填 1 至 12 的整数' };
    }
    let blueprint: unknown;
    try {
      if (raw.length > 32768) throw new Error();
      blueprint = JSON.parse(raw);
    } catch {
      return { ok: false, placed: 0, error: '需要有效的产线蓝图 JSON（不超过 32K 字符）' };
    }
    const result = applyBlueprint(fac, blueprint, gx, gz, this.state.bag, true);
    if (result.ok) this.commitFactoryEdit();
    return result;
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

  public uiCollectFactoryOutputs(lineId?: string): { fe: number; roadBrick: number } {
    const moved = collectFactoryToBag(this.state, lineId);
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

  public importSaveJson(raw: string): { ok: boolean; persisted?: boolean; error?: string } {
    if (this.inTrial) return { ok: false, error: '请先返回自己的检修院' };
    const res = this.store.importJson(raw, this.state);
    if (!res.ok || !res.snapshot) return { ok: false, error: res.error };
    this.resume(res.snapshot, 0);
    return { ok: true, persisted: res.persisted };
  }

  public get inTrial(): boolean {
    return this.parked !== undefined;
  }

  public get inDeliveryTrial() {
    return !!this.parked?.delivery && !this.inHomeTrial;
  }

  public get inLineTrial() {
    return this.parked?.delivery === 'lines' || this.inRescueTrial;
  }

  public get inRescueTrial() {
    return this.parked?.delivery === 'rescue';
  }

  public get inHomeTrial() {return this.parked?.delivery==='home'||this.parked?.delivery==='storm';}
  public toggleTrial(delivery: boolean | 'lines' | 'rescue' | YardMode = false, checkpoint?:string): boolean {
    if (this.parked) {
      const { state, accumulatorMs } = this.parked;
      this.parked = undefined;
      this.order=undefined;
      this.resume(state, accumulatorMs);
    } else {
      let trial: RecoverySnapshot;
      try {
        trial = delivery==='home'||delivery==='storm'?createHomeTrial(delivery,checkpoint):delivery === 'rescue' ? createRescueTrial() : delivery === 'lines' ? createLineTrial() : delivery ? createDeliveryTrial() : createIrrigatedTrial();
      } catch {
        return false;
      }
      this.flushSave();
      this.parked = { state: this.state, accumulatorMs: this.accumulatorMs, delivery };
      if(delivery==='storm')this.order=new RainOrder(trial);
      this.resume(trial, 0);
    }
    return true;
  }

  private resume(state: RecoverySnapshot, accumulatorMs: number): void {
    this.state = state;
    state.factory ??= createFactoryState(state.rewards.firstIrrigation);
    this.accumulatorMs = accumulatorMs;
    this.dirtyTicks = 0;
    this.dirty = false;
    this.lastPumpedMl = 0;
    this.liftClock=-1;
    inRegion(this.physics,'outpost07',()=>this.bridge.mount(state,false));
    inRegion(this.physics,'frostlake',()=>this.channel.mount(state.homestead));
    this.syncGarden(0);
    this.yard.update(state, 0, this.clockTime, 0);
    this.factoryYard.update(state.factory, 0, this.clockTime);
    this.onStateChange?.();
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
    if(feet && feet.x>60 && feet.y< -3 && this.bridge.deep){
      const c=this.bridge.deep.annex.circuit;
      return nextMineGoal(s,feet,c,this.navigator.route(s,c.open,feet));
    }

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
        point: GARDEN_POINTS.field,
        tip: '第一畦苗床已通水 10.0 L · 沿水渠前往复种田',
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
