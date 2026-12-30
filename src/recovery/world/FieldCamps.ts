import { projectPoint, siteRegion, type RegionId } from '../../world/WorldRegistry';
import { localSites } from './RegionalSites';
import {passing} from './StreetWalk';
import { nearbyResident, shift, StreetNeighbors } from './Neighbors';
import { requests, remaining } from '../sim/neighborhood';
import { breakfast, sleepThrough } from '../sim/neighborhood';
import { wellbeing as roomHealth } from '../sim/living';
import { zones as lifeZones } from '../sim/roomAir';
import { lampReward, windowName } from '../sim/oldTown';
import { trialHome } from './StormContract';
import { RoomPulse } from './RoomPulse';
import { FieldOverlay } from './FieldOverlay';
import type { StudioHouse } from '../sim/studio';
import {toggleDraw} from '../sim/flow';
import {toggleHeat} from '../sim/domestic';
import { studioFloor, upperFloor } from '../sim/studioStairs';
import { RainPanel } from './RainPanel';
import { roomNameAt } from '../sim/roomStyles';
import { doorName, doorSetting, wetFooting } from './HomePassage';
import { HomeRecord, toggleAppliance } from './HomeFurniture';
import { lockedBy, recipes as meals, dishes, portions, recipeInfo, serve, simmer } from '../sim/kitchen';
import { HomeActions, homeOptions } from './HomeActions';
import { HomeRest, interruptsRest, mayRest } from './HomeRest';
import { furnishLiveKitRoom } from '../sim/kitRoom';
import { DoorWalk, StairWalk, stairAction, homeLevel, inHome, localFeet, nearEntrance } from './HomePassage';
import type { InputSnapshot } from '../../core/InputManager';
import { enclosed, templates } from '../sim/studio';
import { FlightWatch } from '../view/FlightWatch';
import { NetworkTraffic } from './NetworkTraffic';
import type { Object3D } from 'three';
import { FreightFlight } from './FreightFlight';
import { SuccessionField } from './SuccessionField';
import { campPorts } from '../sim/architecture';
import { nearestSuccession, successionPollinates } from '../sim/succession';
import { onSilt } from '../sim/lakeChannel';
import type { PlayerController } from '../../player/PlayerController';
import type { CompassLandmark } from '../../sandbox/SandboxArena';
import { routeReading } from '../../ui/FieldRoute';
import {
  describe,
  goods,
  transferLocker,
  supplies,
  lockerCapacity,
  lockerUsed,
  encourage,
  coverage,
  fedByLake,
  flat,
  harvestTicks,
  pruneTicks,
  recipes,
  shortages,
  stage,
  stations,
  tend,
  tendRange,
  useStation,
  within,
  type Piece,
  type HomesteadState,
} from '../sim/homestead';
import type { Vec3Like } from '../sim/types';
import { FieldDesk } from '../view/FieldDesk';
import { HomesteadScene } from './HomesteadScene';
import type { RecoveryController } from './RecoveryController';

function fieldHint(p: Piece, h: HomesteadState) {
  const label = recipes[p.kind].name;
  const growth = stage(p);
  switch (p.kind) {
    case 'plot': {
      const at = p.at!;
      const irrigated = fedByLake(h, p);
      const pollinating =
        successionPollinates(h, at) ||
        h.pieces.some((f) => f.kind === 'flowers' && f.at && within(f.at, at, coverage.flowers));
      const source = p.waterMl
        ? '土壤储水 ' + p.waterMl + ' mL'
        : irrigated
          ? onSilt(at)
            ? '桥下引渠供水'
            : '寒湖供水'
          : '可手浇、集水或等雨';
      return growth === 2
        ? ['F　收割谷物', p.pollinated >= harvestTicks / 2 ? '授粉丰收 · 谷物 ×4' : '谷物 ×2 · 留根再生']
        : [
            (irrigated ? '高畦农田' : 'F　浇水') +
              '　·　生长 ' +
              Math.floor((100 * p.growth) / harvestTicks) +
              '%',
            source + (pollinating ? '　·　授粉中' : '　·　五米内种花') + (p.boost ? '　催长中' : ''),
          ];
    }
    case 'maple':
      return growth === 2
        ? ['F　修剪糖枫', '获得木料和种子，树根保留']
        : [
            `糖枫　·　生长 ${Math.floor((100 * p.growth) / pruneTicks)}%`,
            p.boost ? '生息催长中' : '用 4 生息加快生长',
          ];
    case 'cistern':
      return ['F　装水　·　' + p.waterMl + ' mL', '六米内自动供水，雨天收集更快'];
    case 'warehouse':
      return ['F　打开中转仓 ' + p.id, '存入物资或按 Shift + L 规划线路'];
    case 'lantern':
      return [p.lit ? 'F　熄灭风灯' : 'F　点亮风灯', 'O 查看地图'];
    case 'shelter':
      return ['F　营地路网', 'Shift + L 营地仓储　·　消耗 2 谷物前往另一座营地'];
    default:
      return [label, ''];
  }
}
const write = (el: Element, s: string) => {
  if (el.textContent !== s) el.textContent = s;
};

export class FieldCamps {
  readonly desk: FieldDesk;
  private overlay?: FieldOverlay;
  private readonly pulse=new RoomPulse();
  private readonly readout = document.createElement('section');
  private inspectPressed = false;
  private frameTime = 0;
  private readonly scene: HomesteadScene;
  private readonly cue = document.createElement('div');
  private readonly status = document.createElement('div');
  private readonly pin = document.createElement('div');
  private tick = -1;
  private region?: RegionId;
  escortingRivet=false;
  private readonly neighbors:StreetNeighbors;
  private readonly traffic: NetworkTraffic;
  private readonly watch = new FlightWatch();
  private manifest = new Map<number, number>();
  private readonly drones: FreightFlight;
  private readonly ecosystem: SuccessionField;
  private readonly routeStatus = document.createElement('span');

  constructor(
    app: HTMLElement,
    private controller: RecoveryController,
    private player: PlayerController,
    private log: (message: string) => void,
    shade: (root: Object3D) => void,
  ) {
    this.overlay = new FieldOverlay(player.physics.scene);
    this.scene = new HomesteadScene(player.physics, shade);
    shade(controller.channel.view.bed);
    this.neighbors=new StreetNeighbors(player.physics.scene);
    this.traffic = new NetworkTraffic(player.physics);
    this.drones = new FreightFlight(player.physics);
    this.ecosystem = new SuccessionField(player.physics);
    this.desk = new FieldDesk(app, controller, player, this.scene);
    this.desk.onTravel = log;
    this.desk.onEdit = () => this.sync(true);
    controller.onStateChange = () => {
      this.overlay?.hide();
      this.walk = undefined;
      this.leaveFurniture();
      this.desk.reset();
      this.tick = -1;
      this.sync();
    };
    this.cue.className = 'wa-rec-cue wa-field-cue';
    this.cue.innerHTML = '<b></b><small></small>';
    this.stockList = document.createElement('div');
    this.stockList.className = 'wa-cupboard';
    this.cookbook = document.createElement('div');
    this.cookbook.className = 'wa-recipe-list';
    this.water = new RainPanel();
    this.water.nav.bind();
    this.readout.className='wa-inspection';
    this.readout.innerHTML='<strong></strong><div></div><div></div><small></small>';
    this.readout.hidden=true;
    this.cue.append(this.readout,this.pulse.node);
    this.cue.append(this.stockList, this.cookbook, this.water.nav.node,this.water.node);
    this.status.className = 'wa-field-shortcut';
    this.status.innerHTML = '<b>I</b> 建造　<b>O</b> 地图　<b>K</b> 背包　<b>L</b> 货运　<b>⇧ L</b> 物流';
    this.status.appendChild(this.routeStatus);
    this.pin.className = 'wa-field-pin';
    this.hide();
    app.querySelector('#wa-hud')!.append(this.pin, this.status, this.cue, this.watch.node);
  }
  hide() {
    this.overlay?.hide();
    this.watch.update(this.controller.state);
    this.cue.hidden = this.status.hidden = this.pin.hidden = true;
  }
  sync(force = false, dt = 0) {
    const h = this.desk.h;
    const region = this.player.physics?.frame?.region;
    this.neighbors?.update(this.controller.state,this.player.position,this.controller.inTrial || (!!region && region !== 'whitecove'),this.escortingRivet);
    this.traffic.update(this.controller.state, dt, this.player.position, this.desk.followed);
    this.drones.update(h, dt, this.player.position);
    this.ecosystem.update(h, dt, this.player.position);
    if (force || this.tick !== this.controller.state.header.tick || this.region !== region) {
      this.region = region;
      this.scene.sync(h);
      const orders = h.freight?.orders ?? [];
      const pending = orders.reduce((n, o) => n + o.deliveries, 0);
      const active = orders.filter((o) => o.elapsed < o.duration);
      const parts: string[] = [];
      if(h.neighbors?.ticket&&!this.controller.inTrial){
        const left=remaining(h.neighbors,this.controller.state.header.tick);
        parts.push(left?'邻里配送 '+Math.ceil(left/10)+'秒':'O 邻里 · 待签收');
      }
      if (pending) parts.push('待取货 ×' + pending);
      if (active.length)
        parts.push(
          '返航还需 ' + Math.ceil(Math.min(...active.map((o) => o.duration - o.elapsed)) / 10) + 's',
        );
      const routes = h.distribution?.routes ?? [];
      if (routes.length) {
        const next = new Map<number, number>();
        let activeRoutes = 0;
        for (const r of routes) {
          if (!force && this.tick >= 0 && r.delivered > 0 && this.manifest.get(r.id) === 0) {
            this.log('线路 ' + r.id + ' 首次送达 · ' + goods[r.item] + ' ×' + r.delivered);
          }
          if (r.flight) activeRoutes++;
          next.set(r.id, r.delivered);
        }
        this.manifest = next;
        parts.push('配送 ' + activeRoutes + ' / ' + routes.length);
      } else this.manifest.clear();
      const habitat = nearestSuccession(localSites(h, region), this.player.position, 9);
      if (habitat) parts.push(habitat.label + ' ' + Math.round(habitat.progress * 100) + '%');
      write(this.routeStatus, parts.join('　/　'));
      this.tick = this.controller.state.header.tick;
    }
  }
  private walk?: DoorWalk | StairWalk;
  private actions?: HomeActions;
  private rest?: HomeRest;
  onMorning?: () => void;
  private step = 0;
  private withdraw = false;
  private quantityStep = 0;
  private stockList?: HTMLElement;
  private cookbook?: HTMLElement;
  private water?: RainPanel;
  locateOrder(page:'leak'|'water') {
    if (!this.controller.order || !this.water) return;
    const home = trialHome(this.controller.state);
    if (!home) return this.log('松风小屋已拆除，退出后可以重新接取委托。');
    if (home!==this.currentHome && !nearEntrance(home,this.player.position)) {
      this.desk.mark('studio:'+home.id);
      return this.log('已标记松风小屋。在门口或室内按 Insert 查看接口。');
    }
    if (this.walk || this.rest || this.actions?.storing) return this.log('请先站稳并结束家具交互。');
    this.desk.mark('');
    this.overlay?.hide();
    if (this.water.home!==home) this.water.toggle(home);
    this.water.nav.queue(page==='leak'?'locateLeak':'locateWater');
  }
  private waterHint = false;
  private branchAlert = new WeakMap<StudioHouse, string>();
  private pipeAlert = new WeakMap<StudioHouse, number>();
  private footing = 0;
  private mealMessage = '';
  private stood = false;
  leaveFurniture() {
    this.rest?.release();
    this.rest = this.actions = undefined;
  }
  poseAtHome() {
    if (!this.rest) return;
    if (this.rest.mode === 'meal' && this.controller.state.header.tick - this.rest.started >= 50)
      this.leaveFurniture();
    else if (this.rest.valid()) this.rest.pose();
    else this.leaveFurniture();
  }
  private readonly record = new HomeRecord();
  private here(at: Vec3Like) {
    const region = this.player.physics?.frame?.region;
    return !region || region === siteRegion(at);
  }
  // The player should never see a doorway or furniture prompt while F
  // silently advances the guide's conversation on the other side of a wall.
  get residentialFocus(){
    const feet=this.player.position;
    const owns=(p:StudioHouse)=>this.here(p.at)&&enclosed(p.design)&&(inHome(p,feet)||nearEntrance(p,feet));
    return !!this.walk || !!this.desk.h.studios?.some(owns) || this.scene.liveKitHomes.some(owns);
  }
  get currentHome() {
    return (
      this.desk.h.studios?.find((s) => this.here(s.at) && enclosed(s.design) && inHome(s, this.player.position)) ??
      this.scene.liveKitHomes.find((s) => inHome(s, this.player.position))
    );
  }
  guideWalk(input: InputSnapshot, dt: number, locked: boolean) {
    this.frameTime=dt;
    this.inspectPressed=!locked && !!input.inspectPressed;
    this.footing = 0;
    this.step = input.mineMapStep ?? 0;
    this.withdraw = !!input.withdrawPressed;
    this.quantityStep = input.lockerStep ?? 0;
    this.stood = !!this.rest && input.interactPressed;
    if (
      locked ||
      interruptsRest(input) ||
      this.stood ||
      (this.rest && (!this.rest.valid() || this.currentHome !== this.rest.home))
    )
      this.leaveFurniture();
    if (
      locked ||
      (this.walk &&
        !this.desk.h.studios?.includes(this.walk.home) &&
        !this.scene.liveKitHomes.includes(this.walk.home))
    )
      this.walk = undefined;
    if (this.walk) {
      const guided = this.walk.steer(this.player, input, dt);
      if (guided) return guided;
      this.walk = undefined;
    }
    const home = !locked && this.currentHome;
    if (home) {
      this.footing = wetFooting(home, this.player.position);
      if (!input.sprint || this.footing)
        return { ...input, walkSpeed: input.sprint ? input.walkSpeed : 3.25, floorSlip: this.footing };
    }
    return input;
  }
  get cutawayFloor() {
    const home = this.currentHome;
    return home && home.at.y + 3 * homeLevel(home,this.player.position);
  }
  homeView(dt: number, sky?: import('./WindowLight').SkySample) {
    const home = this.currentHome;
    this.record.update(home, home ? homeLevel(home, this.player.position) : 0, dt, this.player.sound);
    return this.scene.homeFrame(
      this.player,
      dt,
      this.walk instanceof DoorWalk ? this.walk.home.id : undefined,
      sky && this.overlay?.active ? {...sky,inspection:true} : sky,
      this.rest ? this.player.group.position : this.player.position,
    );
  }
  grow(point: Vec3Like, r: number) {
    if (encourage(localSites(this.desk.h, this.player.physics?.frame?.region), point, r)) this.log('生息 · 枝芽和幼穗加速生长');
  }
  private changed(msg: string) {
    if (!msg) return;
    this.controller.state.header.revision++;
    this.sync(true);
    this.controller.saveNow();
    this.log(msg);
  }
  private prompt(title: string, text: string) {
    write(this.cue.children[0], title + (this.footing > .25 && !this.rest ? '　·　地滑，蹲行更稳' : ''));
    write(this.cue.children[1], text + (this.waterHint ? '　·　Shift F 门窗养护' + (this.overlay && this.currentHome ? '　/ 现场检修' : '') : ''));
    this.cue.hidden = false;
  }
  update(eligible: boolean, canGuide: boolean, pressed: boolean, yaw: number): CompassLandmark | undefined {
    this.cue.hidden = true;
    this.status.hidden = !canGuide || this.controller.inHomeTrial;
    if (this.stockList) this.stockList.hidden = true;
    if (this.cookbook) this.cookbook.hidden = true;
    this.waterHint = false;
    if(this.readout) this.readout.hidden=true;
    if(this.pulse) this.pulse.node.hidden=true;
    if (this.water) {
      this.water.node.hidden = true;
      this.water.nav.node.hidden=true;
      if (!eligible) this.water.home = undefined;
    }
    this.watch.update(this.controller.state, canGuide ? this.desk.followed : undefined);
    const h = this.desk.h,
      feet = this.player.position;
    const goal = this.desk.goal;
    this.pin.hidden = !goal || !canGuide;
    if (goal && canGuide) {
      const owner = goal.regionId ?? siteRegion(goal);
      const guide = routeReading(feet, projectPoint(goal, owner, this.player.physics?.frame?.region), yaw);
      write(this.pin, `◇　${goal.name}　${guide.direction} ${guide.distance} m　·　O 地图`);
    }
    if (this.stood) pressed = false;
    if (this.rest && (!eligible || !this.rest.valid())) this.leaveFurniture();
    if (!eligible) this.overlay?.hide();
    if (eligible) {
      const interior = this.currentHome;
      this.cue.toggleAttribute('data-home', !!interior);
      const home =
        interior ??
        h.studios?.find((s) => this.here(s.at) && enclosed(s.design) && nearEntrance(s, feet)) ??
        this.scene.liveKitHomes.find((s) => nearEntrance(s, feet));
      const index = stations.findIndex((s) => this.here(s) && within(s, feet, 3));
      const panel = this.water;
      const available = home && !home.design.kitPlan && !this.walk && !this.rest &&
        (!this.actions?.storing || !interior || nearEntrance(home, feet));
      if (panel && (!available || panel.home !== home)) panel.home = undefined;
      if (!interior || !available || panel?.home) this.overlay?.hide();
      if (home?.rain?.service) {
        const damaged=Object.entries(home.rain.service.sites).filter(([,q])=>q.fault).map(([key])=>key);
        const key=damaged.join('/');
        if(key!==(this.branchAlert.get(home)??'')){
          this.branchAlert.set(home,key);
          this.log(key?'支路异常 · '+(Number(key[0])+1)+'F · Shift F 后按回车定位':'支路检修完成');
        }
      }
      if (home?.rain?.guard) {
        const g = home.rain.guard;
        const state = g.delay === 3 ? 3 : g.fault;
        const last = this.pipeAlert.get(home) ?? 0;
        if (state !== last) {
          this.pipeAlert.set(home, state);
          this.log(['主管已修复' + (g.closed ? ' · 手动阀仍关闭' : ''), '主管漏水 · 保护阀动作中',
            '滤网堵塞 · 第 19 页检修', '漏水已隔离 · 第 19 页检修'][state]);
        }
      }
      if (panel && home && available) {
        if (pressed && this.withdraw) {
          this.overlay?.hide();
          panel.toggle(home);
          pressed = false;
        }
        if (panel.home) {
          this.cue.toggleAttribute('data-home', true);
          const level = homeLevel(home, feet), local = localFeet(home, feet);
          const site = interior && Math.abs(local.y - (level ? upperFloor : studioFloor)) <= .23 ? { ...local, level } : undefined;
          this.changed(panel.update(h, home, this.step, pressed, -this.quantityStep, site, this.controller.state));
          if(!panel.home){panel.nav.node.hidden=true;return;}
          this.prompt(panel.heading,
            panel.drawing ? '方向键移格　 F 铺设　 Shift F 换工具' : '← → 选择　 F 操作　 Shift F 收起');
          return;
        }
        this.waterHint = true;
      }
      if (home) {
        const name = home.design.kitPlan
          ? (home.design.kitPlan.cut ? 'L 形居室' : '拼装房') + (home.id >= 1100 ? ' · 二层' : '')
          : templates[home.design.kind];
        const stairs = interior && stairAction(home, feet);
        if (interior && available && this.overlay) {
          const report=this.overlay.update(h,home,homeLevel(home,feet),localFeet(home,feet),
            this.frameTime,this.inspectPressed,this.step,-this.quantityStep);
          if (report) {
            const target=report.selected;
            const hud=this.readout;
            const at=localFeet(home,feet);
            hud.hidden=false;
            hud.style.setProperty('--trace','#'+report.color.toString(16).padStart(6,'0'));
            write(hud.children[0],report.label);
            write(hud.children[1],'X '+at.x.toFixed(1)+'   Z '+at.z.toFixed(1)+' m　 ·　'+report.status);
            write(hud.children[2],report.hint);
            write(hud.children[3],'↑ ↓ 切换管线　 ·　橙虚线断开　 ·　/ 退出');
            this.waterHint=false;
            if(target || (!stairs && !nearEntrance(home,feet))) {
              const title=target?'F　'+target.action.title+'　·　'+target.site.name:'现场检修';
              this.prompt(title, target?'浅黄圈标记当前操作点':'靠近阀门、设备或故障标记');
              if(pressed && target) this.changed(target.action.run());
              return;
            }
          }
        }
        if (interior && !home.design.kitPlan && !this.actions?.storing && !this.walk && !this.overlay?.active)
          this.pulse?.show(home,homeLevel(home,feet),localFeet(home,feet),this.controller.state,this.rest);
        if (this.walk instanceof StairWalk) {
          this.prompt(this.walk.descending ? '下楼 · 前往一层' : '上楼 · 前往二层', 'WASD 接管移动');
        } else if (this.walk) {
          this.prompt(this.walk.leaving ? '走出' + name : '进入' + name, 'WASD 接管移动');
        } else if (stairs) {
          this.prompt(stairs === 'up' ? 'F　上楼 · 一层' : 'F　下楼 · 二层', '沿扶手行走　·　I 布置家具');
          if (pressed) {
            this.walk = new StairWalk(home, stairs === 'down');
            this.player.sound.playUiSwitch();
          }
        } else if (nearEntrance(home, feet)) {
          const setting = doorSetting(home, feet);
          this.prompt(
            (interior ? 'F　出门 · ' + name : 'F　进入' + name) + doorName(home, feet),
            setting === 'closed' ? '门已关闭　·　按 F 通行后自动合拢' : interior
              ? home.design.floors === 2
                ? home.design.entryWall || home.design.exits?.length
                  ? '穿过门厅，沿扶手上楼　·　I 布置'
                  : (home.design.stairMirror ? '向门内左手边走到楼梯' : '向门内右手边走到楼梯') +
                    '　·　I 布置'
                : 'I　布置家具　·　也可直接走出'
              : home.design.kitPlan
                ? '门框　·　也可直接走入'
                : setting === 'open' ? '常开　·　可直接走入' : '自动门　·　也可直接走入',
          );
          if (pressed) {
            this.walk = new DoorWalk(home, !!interior);
            this.player.sound.playUiSwitch();
          }
        } else if (
          interior?.design.kitPlan &&
          interior.id < 1100 &&
          campPorts(h).some((p) => p.id > 100 && (!this.player.physics?.frame || this.scene.campHere(p)) && within(feet, p.at, 2.75))
        ) {
          this.prompt('F　营地路网 · ' + name, 'I　布置家具　·　Shift + L 营地仓储');
          if (pressed) this.desk.open('atlas');
        } else if (interior) {
          const level = homeLevel(home, feet);
          const area = roomNameAt(home.design, level, localFeet(home, feet));
          const state = this.controller.state;
          const menu = (this.actions ??= new HomeActions());
          const options = homeOptions(home, localFeet(home, feet), level, state);
          const slot = menu.locker(h, options, this.step, this.quantityStep);
          const choice = !slot && menu.select(options, this.step);
          if (this.rest) {
            const bed = this.rest.seat.kind === 'bed';
            this.rest.recover(state.header.tick);
            const elapsed = state.header.tick - this.rest.started;
            if (this.rest.mode === 'sleep') {
              if (elapsed >= 100) {
                const room=lifeZones(home.design,level).index(this.rest.seat);
                sleepThrough(h,roomHealth(home,level,room).score);
                this.leaveFurniture();
                this.onMorning?.();
                this.changed('睡足了 · 疾跑 +10% · '+h.neighbors!.rested/10+' 秒');
                this.log('一觉醒来 · 晴昼');
                this.player.sound.playUiSwitch();
              } else
                this.prompt(
                  'F　醒来 · 安睡中　' + Math.ceil((100 - elapsed) / 10) + ' 秒',
                  '醒来后转至晴昼　·　移动可提前起身',
                );
            } else if (this.rest.mode === 'meal' && elapsed < 50) {
              this.prompt('F　起身 · 用餐中', this.mealMessage);
            } else
              this.prompt(
                'F　起身 · ' + (bed ? '床边休息' : '坐下歇脚'),
                this.rest.rate.sp
                  ? (this.rest.rate.bonus ? '舒适休息 · ' : '') +
                      '每秒' +
                      (bed ? this.rest.rate.hp + ' 生命 / ' : '') +
                      '四相各 ' +
                      this.rest.rate.sp +
                      ' 技力 · 移动起身'
                  : '移动起身　·　转动视角欣赏房间',
              );
          } else if (slot) {
            if (pressed) {
              const count = transferLocker(h, slot.key, this.withdraw, slot.limit);
              if (count) {
                this.changed((this.withdraw ? '取回' : '存入') + goods[slot.key] + ' ×' + count);
                this.player.sound.playUiSwitch();
              } else this.log(this.withdraw ? '柜中没有这件物资' : '随身物资不足或柜子已满');
            }
            this.prompt(menu.locker(h, options, 0)!.title, slot.hint);
            if (this.stockList) {
              const list = this.stockList;
              list.hidden = false;
              const signature = [slot.key, ...supplies.flatMap((k) => [h.cargo[k], h.locker?.[k] ?? 0])].join(
                '/',
              );
              if (list.dataset.stock !== signature) {
                list.dataset.stock = signature;
                list.innerHTML =
                  '<div>共用储物柜<span>随身</span><span>柜内</span></div>' +
                  supplies
                    .map(
                      (k) =>
                        `<div class="${k === slot.key ? 'current' : ''}">${goods[k]}<span>${h.cargo[k]}</span><span>${h.locker?.[k] ?? 0}</span></div>`,
                    )
                    .join('') +
                  `<div class="wa-stock-fill"><i style="width:${(100 * lockerUsed(h)) / lockerCapacity}%"></i></div>`;
              }
            }
          } else if (choice) {
            const { target, action, title, hint } = choice;
            const condition = home.rain?.care?.[home.items.indexOf(target)];
            if (condition?.wear === 100 && action !== 'locker' && action !== 'toggle') {
              this.prompt('家具损坏 · 需要维修', '打开门窗面板，按 ↑ ↓ 进入养护');
              return;
            }
            this.prompt('F　' + title, area ? area + ' · ' + hint : hint);
            if (this.cookbook && (action === 'cook' || action === 'simmer' || action === 'eat')) {
              const list = this.cookbook,
                eco = state.ecology;
              list.hidden = false;
              const key = choice.dish ?? 'ration';
              const signature = [
                key,
                eco?.stock.grain, h.locker?.grain,
                ...dishes.map(k=>eco?.pantry?.[k]?.made),
                eco?.stock.sapMl,
                eco?.stock.honey,
                eco?.stock.ration,
                ...dishes.map((k) => portions(eco, k)),
              ].join('/');
              if (list.dataset.recipe !== signature) {
                list.dataset.recipe = signature;
                const selected = recipeInfo(eco, key,h);
                list.innerHTML =
                  '<header>炉边食谱 <span>用料　/　成品</span></header>' +
                  (['ration', ...dishes] as const)
                    .map((k) => {
                      const prior=lockedBy(eco,k);
                      if(prior)return `<div class="wa-dish-locked"><b>${meals[k as keyof typeof meals].name}</b><span>先做${meals[prior].name}</span></div>`;
                      const r = recipeInfo(eco, k,h);
                      return `<div class="${k === key ? 'chosen' : ''}"><b>${r.name}</b><span>${r.missing.length ? '缺料' : '可做'}</span><strong>× ${portions(eco, k)}</strong></div>`;
                    })
                    .join('') +
                  `<footer>${selected.quantities}<br>${selected.effect}　·　餐桌可用</footer>`;
              }
            }
            if(pressed&&action==='guests')this.desk.openNeighborhood();
            else if(pressed && action==='heatWater') this.changed(toggleHeat(home));
            else if(pressed && action==='wash') this.changed(toggleDraw(home,target));
            else if (pressed && action === 'simmer' && choice.dish) {
              const result = simmer(state, choice.dish);
              if (result.ok) {
                this.controller.saveNow();
                this.player.sound.playUiSwitch();
              }
              this.log(result.message);
            } else if (pressed && action==='breakfast') {
              if (mayRest(this.player)&&breakfast(h)) {
                this.player.hp=Math.min(this.player.maxHp,this.player.hp+1);
                this.player.energy.refillAll(10);
                this.mealMessage='热麦粥 · 生命 +1，四相 +10 · 疾跑 +15% 持续 60 秒';
                if(target.kind==='chair'||target.kind==='bench')
                  this.rest=new HomeRest(home,target,this.player,state.header.tick,'meal');
                this.changed(this.mealMessage);
              }
            } else if (pressed && (action === 'meal' || action === 'serve')) {
              if (mayRest(this.player)) {
                const result = choice.dish
                  ? serve(state, choice.dish, this.player)
                  : this.controller.uiEcology('eat');
                if (choice.dish && result.ok) this.controller.saveNow();
                this.mealMessage = choice.dish
                  ? meals[choice.dish].name + ' · 已用餐'
                  : '枫蜜行粮 ×1　·　行进增益已生效';
                this.log(result.message);
                if (result.ok && (target.kind === 'chair' || target.kind === 'bench'))
                  this.rest = new HomeRest(home, target, this.player, state.header.tick, 'meal');
              } else this.log('请先站稳并停止施术');
            } else if (pressed && (action === 'seat' || action === 'sleep')) {
              if (mayRest(this.player)) {
                this.rest = new HomeRest(home, target, this.player, state.header.tick, action);
                this.player.sound.playUiSwitch();
              } else this.log('请先站稳并停止施术');
            } else if (pressed && action === 'locker') {
              menu.open(target);
              this.player.sound.playUiSwitch();
            } else if (pressed && (action === 'cook' || action === 'eat')) {
              this.log(this.controller.uiEcology(action).message);
            } else if (pressed) {
              const next = toggleAppliance(home.items, target);
              const saved = !home.design.kitPlan || furnishLiveKitRoom(h, home.id, next);
              if (saved) {
                if (!home.design.kitPlan) home.items = next;
                this.changed(title);
                // Restore the cutaway immediately after a lighting edit.
                this.scene.homeFrame(this.player, 0);
                this.player.sound.playUiSwitch();
              } else this.log('请先调整家具，保持通道畅通');
            }
          } else if (home.design.floors === 2) {
            this.prompt(
              (level ? '二层' : '一层') + '　·　' + (area || name),
              'I 布置家具　·　楼梯口按 F 或直接走',
            );
          } else this.prompt('室内　·　' + (area || name), 'I　布置家具　·　走到门边离开');
        }
      } else if (index !== -1) {
        const node = h.stops[index],
          def = stations[index];
        const missing = shortages(h.cargo, def.need);
        if (!node.cooldown)
          this.prompt(
            'F　取用补给 · ' + def.name,
            describe(def.yield) + (def.id!=='street'?'':node.restored?'　× 2 · O 查看回信':'　·　再按 F 交付 4 份谷物'),
          );
        else if (!node.restored)
          this.prompt(
            missing ? '待修复 · ' + def.name : 'F　修复 · ' + def.name,
            missing ? '还需 ' + missing+(index===1?' · O 选择种植或调拨':'') : '交付 ' + describe(def.need),
          );
        else this.prompt(def.name + ' · 已复苏', '补给再生 ' + Math.ceil(node.cooldown / 10) + ' 秒');
        if (pressed) {
          const before=node.restored;
          const result=useStation(h,index,feet);
          const formal=index===1 && !this.controller.inTrial;
          this.changed(formal && !before && node.restored?lampReward:result);
          if(formal && !node.restored && !h.windowRoute) this.log(windowName+' · O 查看街角来信');
        }
      } else {
        let candidate: Piece | undefined,
          dist = Infinity;
        for (const p of h.pieces) {
          if (
            !p.at || !this.here(p.at) ||
            p.kind === 'flowers' ||
            p.kind === 'path' ||
            !within(p.at, feet, Math.min(tendRange(h, p), dist))
          )
            continue;
          candidate = p;
          dist = flat(p.at, feet);
        }
        const camp = campPorts(h).find(
          (p) => p.id > 100 && (!this.player.physics?.frame || this.scene.campHere(p)) && within(feet, p.at, 2.75) && flat(p.at, feet) < dist,
        );
        if (camp) {
          this.prompt('F　' + camp.name + ' · 营地路网', 'Shift + L 营地仓储　·　可前往另一座营地');
          if (pressed) this.desk.open('atlas');
        } else if (candidate) {
          const [title, detail] = fieldHint(candidate, h);
          this.prompt(title, detail);
          if (pressed) {
            if (candidate.kind === 'shelter') this.desk.open('atlas');
            else if (candidate.kind === 'warehouse') this.desk.open('network', 'store:' + candidate.id);
            else this.changed(tend(h, candidate, feet));
          }
        } else if(!this.controller.inTrial && this.here(stations[1])) {
          const k=nearbyResident(this.controller.state,feet);
          if(k&&!(k==='repair'&&this.escortingRivet)){
            const a=shift(this.controller.state,k);
            this.prompt('F　交谈 · '+requests[k].person+'　/　'+a.activity,a.line);
            if(pressed)this.desk.openNeighborhood(k);
          }else{
            const other=passing(this.controller.state,feet);
            if(other){
              this.prompt('F　交谈 · '+other.name+'　/　'+other.activity,other.line);
              if(pressed)this.log(other.name+' · '+other.line);
            }
          }
        }
      }
    }
    if (goal && canGuide)
      return { id: 'homestead', label: goal.name, position: goal, shortCode: '◆', color: '#ffe94d' };
  }
}
