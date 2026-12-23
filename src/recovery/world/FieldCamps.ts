import { DoorWalk, StairWalk, stairAction, homeLevel, inHome, nearEntrance } from './HomePassage';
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
  private readonly scene: HomesteadScene;
  private readonly cue = document.createElement('div');
  private readonly status = document.createElement('div');
  private readonly pin = document.createElement('div');
  private tick = -1;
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
    this.scene = new HomesteadScene(player.physics, shade);
    shade(controller.channel.view.bed);
    this.traffic = new NetworkTraffic(player.physics);
    this.drones = new FreightFlight(player.physics);
    this.ecosystem = new SuccessionField(player.physics);
    this.desk = new FieldDesk(app, controller, player, this.scene);
    this.desk.onTravel = log;
    this.desk.onEdit = () => this.sync(true);
    controller.onStateChange = () => {
      this.walk = undefined;
      this.desk.reset();
      this.tick = -1;
      this.sync();
    };
    this.cue.className = 'wa-rec-cue wa-field-cue';
    this.cue.innerHTML = '<b></b><small></small>';
    this.status.className = 'wa-field-shortcut';
    this.status.innerHTML = '<b>I</b> 建造　<b>O</b> 地图　<b>K</b> 背包　<b>L</b> 货运　<b>⇧ L</b> 物流';
    this.status.appendChild(this.routeStatus);
    this.pin.className = 'wa-field-pin';
    this.hide();
    app.querySelector('#wa-hud')!.append(this.pin, this.status, this.cue, this.watch.node);
  }
  hide() {
    this.watch.update(this.controller.state);
    this.cue.hidden = this.status.hidden = this.pin.hidden = true;
  }
  sync(force = false, dt = 0) {
    const h = this.desk.h;
    this.traffic.update(this.controller.state, dt, this.player.position, this.desk.followed);
    this.drones.update(h, dt, this.player.position);
    this.ecosystem.update(h, dt, this.player.position);
    if (force || this.tick !== this.controller.state.header.tick) {
      this.scene.sync(h);
      const orders = h.freight?.orders ?? [];
      const pending = orders.reduce((n, o) => n + o.deliveries, 0);
      const active = orders.filter((o) => o.elapsed < o.duration);
      const parts: string[] = [];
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
      const habitat = nearestSuccession(h, this.player.position, 9);
      if (habitat) parts.push(habitat.label + ' ' + Math.round(habitat.progress * 100) + '%');
      write(this.routeStatus, parts.join('　/　'));
      this.tick = this.controller.state.header.tick;
    }
  }
  private walk?: DoorWalk | StairWalk;
  get currentHome() {
    return (
      this.desk.h.studios?.find((s) => enclosed(s.design) && inHome(s, this.player.position)) ??
      this.scene.liveElbows.find((s) => inHome(s, this.player.position))
    );
  }
  guideWalk(input: InputSnapshot, dt: number, locked: boolean) {
    if (
      locked ||
      (this.walk &&
        !this.desk.h.studios?.includes(this.walk.home) &&
        !this.scene.liveElbows.includes(this.walk.home))
    )
      this.walk = undefined;
    if (this.walk) {
      const guided = this.walk.steer(this.player, input, dt);
      if (guided) return guided;
      this.walk = undefined;
    }
    if (!locked && this.currentHome && !input.sprint) return { ...input, walkSpeed: 3.25 };
    return input;
  }
  homeView(dt: number) {
    return this.scene.homeFrame(
      this.player,
      dt,
      this.walk instanceof DoorWalk ? this.walk.home.id : undefined,
    );
  }
  grow(point: Vec3Like, r: number) {
    if (encourage(this.desk.h, point, r)) this.log('生息 · 枝芽和幼穗加速生长');
  }
  private changed(msg: string) {
    if (!msg) return;
    this.controller.state.header.revision++;
    this.sync(true);
    this.controller.saveNow();
    this.log(msg);
  }
  private prompt(title: string, text: string) {
    write(this.cue.children[0], title);
    write(this.cue.children[1], text);
    this.cue.hidden = false;
  }
  update(eligible: boolean, canGuide: boolean, pressed: boolean, yaw: number): CompassLandmark | undefined {
    this.cue.hidden = true;
    this.status.hidden = !canGuide;
    this.watch.update(this.controller.state, canGuide ? this.desk.followed : undefined);
    const h = this.desk.h,
      feet = this.player.position;
    const goal = this.desk.goal;
    this.pin.hidden = !goal || !canGuide;
    if (goal && canGuide) {
      const guide = routeReading(feet, goal, yaw);
      write(this.pin, `◇　${goal.name}　${guide.direction} ${guide.distance} m　·　O 地图`);
    }
    if (eligible) {
      const interior = this.currentHome;
      this.cue.toggleAttribute('data-home', !!interior);
      const home =
        interior ??
        h.studios?.find((s) => enclosed(s.design) && nearEntrance(s, feet)) ??
        this.scene.liveElbows.find((s) => nearEntrance(s, feet));
      const index = stations.findIndex((s) => within(s, feet, 3));
      if (home) {
        const name = home.design.kitPlan
          ? home.id >= 1100
            ? 'L 形居室 · 二层'
            : 'L 形居室'
          : templates[home.design.kind];
        const stairs = interior && stairAction(home, feet);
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
          this.prompt(
            interior ? 'F　出门 · ' + name : 'F　进入' + name,
            interior
              ? home.design.floors === 2
                ? '向门内右手边走到楼梯　·　I 布置'
                : 'I　布置家具　·　也可直接走出'
              : home.design.kitPlan
                ? '主门　·　也可直接走入'
                : '自动门　·　也可直接走入',
          );
          if (pressed) {
            this.walk = new DoorWalk(home, !!interior);
            this.player.sound.playUiSwitch();
          }
        } else if (interior && home.design.floors === 2) {
          this.prompt(
            (homeLevel(home, feet) ? '二层' : '一层') + '　·　' + name,
            'I 布置家具　·　楼梯口按 F 或直接走',
          );
        } else if (interior) {
          this.prompt('室内　·　' + name, 'I　布置家具　·　走到门边离开');
        }
      } else if (index !== -1) {
        const node = h.stops[index],
          def = stations[index];
        const missing = shortages(h.cargo, def.need);
        if (!node.cooldown)
          this.prompt(
            'F　取用补给 · ' + def.name,
            describe(def.yield) + (node.restored && def.id === 'street' ? '　× 2' : ''),
          );
        else if (!node.restored)
          this.prompt(
            missing ? '待修复 · ' + def.name : 'F　修复 · ' + def.name,
            missing ? '还需 ' + missing : '交付 ' + describe(def.need),
          );
        else this.prompt(def.name + ' · 已复苏', '补给再生 ' + Math.ceil(node.cooldown / 10) + ' 秒');
        if (pressed) this.changed(useStation(h, index, feet));
      } else {
        let candidate: Piece | undefined,
          dist = Infinity;
        for (const p of h.pieces) {
          if (
            !p.at ||
            p.kind === 'flowers' ||
            p.kind === 'path' ||
            !within(p.at, feet, Math.min(tendRange(h, p), dist))
          )
            continue;
          candidate = p;
          dist = flat(p.at, feet);
        }
        const camp = campPorts(h).find(
          (p) => p.id > 100 && within(feet, p.at, 2.75) && flat(p.at, feet) < dist,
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
        }
      }
    }
    if (goal && canGuide)
      return { id: 'homestead', label: goal.name, position: goal, shortCode: '◆', color: '#ffe94d' };
  }
}
