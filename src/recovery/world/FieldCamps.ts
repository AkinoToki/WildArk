import type { PlayerController } from '../../player/PlayerController';
import type { CompassLandmark } from '../../sandbox/SandboxArena';
import { routeReading } from '../../ui/FieldRoute';
import {
  describe,
  encourage,
  flat,
  harvestTicks,
  pruneTicks,
  recipes,
  shortages,
  stage,
  stations,
  tend,
  useStation,
  within,
  type Piece,
} from '../sim/homestead';
import type { Vec3Like } from '../sim/types';
import { FieldDesk } from '../view/FieldDesk';
import { HomesteadScene } from './HomesteadScene';
import type { RecoveryController } from './RecoveryController';

function fieldHint(p: Piece) {
  const label = recipes[p.kind].name;
  const growth = stage(p);
  switch (p.kind) {
    case 'plot':
      return growth === 2
        ? ['F　收割谷物', p.pollinated >= 120 ? '花带授粉 · 双倍收成' : '收割后留根再生']
        : [
            `F　浇水　·　生长 ${Math.floor((100 * p.growth) / harvestTicks)}%`,
            (p.waterMl ? '土壤储水 ' + p.waterMl + ' mL' : '可用集水桶或雨水') +
              (p.boost ? '　生息催长中' : '　4 生息催长'),
          ];
    case 'maple':
      return growth === 2
        ? ['F　修剪糖枫', '获得木料和种子，树根保留']
        : [
            `糖枫　·　生长 ${Math.floor((100 * p.growth) / pruneTicks)}%`,
            p.boost ? '生息催长中' : '用 4 生息加快生长',
          ];
    case 'cistern':
      return ['F　装水　·　' + p.waterMl + ' mL', '六米内自动供水，雨天收集更快'];
    case 'lantern':
      return [p.lit ? 'F　熄灭风灯' : 'F　点亮风灯', 'O 查看地图'];
    case 'shelter':
      return ['F　营地路网', '花 2 份谷物，前往另一间自建木屋'];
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

  constructor(
    app: HTMLElement,
    private controller: RecoveryController,
    private player: PlayerController,
    private log: (message: string) => void,
  ) {
    this.scene = new HomesteadScene(player.physics);
    this.desk = new FieldDesk(app, controller, player, this.scene);
    this.desk.onTravel = log;
    controller.onStateChange = () => {
      this.desk.reset();
      this.tick = -1;
      this.sync();
    };
    this.cue.className = 'wa-rec-cue wa-field-cue';
    this.cue.innerHTML = '<b></b><small></small>';
    this.status.className = 'wa-field-shortcut';
    this.status.innerHTML = '<b>I</b>　野外建造　　<b>O</b>　踏勘地图';
    this.pin.className = 'wa-field-pin';
    this.hide();
    app.querySelector('#wa-hud')!.append(this.pin, this.status, this.cue);
  }
  hide() {
    this.cue.hidden = this.status.hidden = this.pin.hidden = true;
  }
  sync(force = false) {
    if (force || this.tick !== this.controller.state.header.tick) {
      this.scene.sync(this.desk.h);
      this.tick = this.controller.state.header.tick;
    }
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
    const h = this.desk.h,
      feet = this.player.position;
    const goal = this.desk.goal;
    this.pin.hidden = !goal || !canGuide;
    if (goal && canGuide) {
      const guide = routeReading(feet, goal, yaw);
      write(this.pin, `◇　${goal.name}　${guide.direction} ${guide.distance} m　·　O 地图`);
    }
    if (eligible) {
      const index = stations.findIndex((s) => within(s, feet, 3));
      if (index !== -1) {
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
          dist = 2.75;
        for (const p of h.pieces) {
          if (!p.at || p.kind === 'flowers' || p.kind === 'path' || !within(p.at, feet, dist)) continue;
          candidate = p;
          dist = flat(p.at, feet);
        }
        if (candidate) {
          const [title, detail] = fieldHint(candidate);
          this.prompt(title, detail);
          if (pressed) {
            if (candidate.kind === 'shelter') this.desk.open('atlas');
            else this.changed(tend(h, candidate, feet));
          }
        }
      }
    }
    if (goal && canGuide)
      return { id: 'homestead', label: goal.name, position: goal, shortCode: '◆', color: '#ffe94d' };
  }
}
