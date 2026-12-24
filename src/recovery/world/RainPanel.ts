import { HomeNavigator, homePages } from './HomeNavigator';
import { NetworkPages } from './NetworkPages';
import { ControlPages } from './ControlPages';
import { InstallationPages } from './InstallationPages';
import type { RecoverySnapshot } from '../sim/types';
import { flow, grates, levelWater, fitOutlet, outletAt, type DrainSite } from '../sim/plumbing';
import { freshAir, ventilation } from '../sim/indoorClimate';
import { sealFurniture } from '../sim/furnitureCare';
import { harvestTicks, type HomesteadState } from '../sim/homestead';
import { floorTotal, wetSpots } from '../sim/floorWater';
import { service, soaking, spare } from '../sim/furnitureCare';
import { furniture, type StudioHouse } from '../sim/studio';
import { apertures, controls, opened, pipeLength, pipeReach, tankLimit, windAt } from '../sim/homeWater';

export function operate(s: StudioHouse, index: number) {
  const list = apertures(s.design),
    a = list[index],
    r = controls(s);
  if (index === list.length) {
    r.gutter = !r.gutter;
    return r.gutter ? '已接通屋檐集水' : '已停止集水 · 保留存水';
  }
  if (index === list.length + 1) {
    r.auto = !r.auto;
    return r.auto ? '已接通自动灌溉' : '已关闭灌溉';
  }
  const mode = r.modes[a.key];
  if (a.door && mode === 'closed') delete r.modes[a.key];
  else r.modes[a.key] = mode === 'open' ? 'closed' : 'open';
  return a.door
    ? mode === 'closed'
      ? '恢复感应开门'
      : mode === 'open'
        ? '门已设为关闭 · F 可通行'
        : '门已设为常开'
    : mode === 'open'
      ? '已关窗'
      : '已开窗';
}

export class RainPanel {
  readonly node = document.createElement('div');
  home?: StudioHouse;
  private index = 0;
  private page = 0;
  private network = new NetworkPages();
  private center = new ControlPages();
  private util = new InstallationPages();
  get drawing() {
    return this.util.drawing;
  }
  get heading() {
    return (
homePages[this.page] +
      '　 ↑↓ 换页 ' +
      (this.page + 1) +
      '/24'
    );
  }
  readonly nav=new HomeNavigator();
  private html = '';
  constructor() {
    this.node.className = 'wa-runoff';
    this.node.hidden = true;
  }
  toggle(s: StudioHouse) {
    if (this.home === s && this.drawing) {
      this.util.drawing = false;
      return;
    }
    this.nav.reset();
    this.util.enter(s);
    this.home = this.home === s ? undefined : s;
    this.index = 0;
    this.page = 0;
  }
  private care(h: HomesteadState, s: StudioHouse, step: number, pressed: boolean) {
    const total = s.items.length + 1;
    this.index = (this.index + step + total) % total;
    let message = '';
    if (pressed) {
      if (!this.index) {
        const r = controls(s);
        r.drain = !r.drain;
        message = r.drain ? '已开启全屋排水' : '已停止排水';
      } else message = service(h, s, this.index - 1);
    }
    const r = s.rain,
      ml = floorTotal(r),
      spots = wetSpots(s);
    const tank = r?.tankMl ?? 0,
      recover = r?.gutter && tank < tankLimit;
    const start = Math.max(0, Math.min(this.index - 3, total - 7));
    let html =
      '<header>地面积水 ' + ml + ' mL <span>水罐 ' + tank + ' / ' + tankLimit + ' mL</span></header>';
    let tip = recover
      ? '优先回收至水罐，满罐后外排'
      : '直接外排 · ' + (r?.gutter ? '水罐已满' : '屋檐集水未接通');
    for (let n = start; n < Math.min(total, start + 7); n++) {
      const i = n - 1,
        f = s.items[i],
        c = r?.care?.[i];
      let name = '全屋排水',
        detail = (recover ? '回收' : '外排') + ' · 400 mL/s',
        status = r?.drain ? '开启' : '关闭';
      if (f) {
        name = (f.level ? '2F ' : '1F ') + furniture[f.kind].name;
        const wet = soaking(s, f, spots);
        const dirty = c?.damp || c?.stain;
        detail = c ? '潮 ' + c.damp + '% · 损 ' + c.wear + '%' : '干燥';
        status = wet ? '浸水' : dirty ? '清洁' : c?.wear ? '维修' : '完好';
        if (n === this.index) {
          const key = spare(f),
            label = key === 'wood' ? '木料' : '铁件';
          tip = wet
            ? '仍在积水中 · 先排水或移开家具'
            : dirty
              ? 'F 擦干并清除污渍 · 不消耗材料'
              : c?.wear
                ? 'F 维修 · ' + label + ' ×1　随身 ' + h.cargo[key] + ' / 柜中 ' + (h.locker?.[key] ?? 0)
                : '状态良好 · 无需养护';
        }
      }
      html +=
        '<div' +
        (n === this.index ? ' data-focus' : '') +
        (c?.wear ? ' data-worn' : '') +
        '><span>' +
        name +
        '</span><span>' +
        detail +
        '</span><span>' +
        status +
        '</span></div>';
    }
    this.show(html + '<footer>' + tip + '</footer>');
    return message;
  }
  private systems(s: StudioHouse, step: number, pressed: boolean, site?: DrainSite) {
    const floors = s.design.floors;
    const count = floors * 2 + 1;
    this.index = (this.index + step + count) % count;
    const placing = this.index === count - 1;
    const l = placing ? (site?.level ?? 0) : this.index % floors;
    let message = '';
    if (pressed) {
      const r = controls(s);
      if (placing) message = fitOutlet(s, site);
      else if (this.index < floors) {
        const valves = (r.branches ??= Array(floors).fill('off'));
        if (!grates(s).some((g) => g.level === l)) message = '请在本层加装地漏';
        else {
          const route = (valves[l] = valves[l] === 'off' ? 'tank' : valves[l] === 'tank' ? 'out' : 'off');
          message =
            l + 1 + 'F 地漏 · ' + (route === 'tank' ? '接入水罐' : route === 'out' ? '切换外排' : '已关阀');
        }
      } else {
        const a = (r.air ??= Array.from({ length: floors }, freshAir))[l];
        a.fan = a.fan === 'off' ? 'auto' : a.fan === 'auto' ? 'on' : 'off';
        for (const room of r.areas?.[l] ?? []) room.fan = a.fan;
        message =
          l + 1 + 'F 风机 · ' + (a.fan === 'auto' ? '自动换气' : a.fan === 'on' ? '持续通风' : '已关闭');
      }
    }
    const r = s.rain,
      stats = flow(s);
    const leak = (stats?.drops.reduce((v, p) => v + p.ml, 0) ?? 0) * 10;
    const rate = (stats?.pipe.reduce((a, b) => a + b, 0) ?? 0) * 10;
    const tank = r?.tankMl ?? 0;
    let html =
      '<header>' +
      (floors > 1 ? '跨层漏水 ' + leak + ' mL/s' : '排水管网') +
      '<span>水罐 ' +
      tank +
      ' / 6000 mL</span></header>';
    for (let i = 0; i < 2 * floors; i++) {
      const k = i % floors;
      const a = r?.air?.[k] ?? freshAir(),
        v = ventilation(s, k);
      const gr = grates(s).filter((g) => g.level === k).length,
        route = r?.branches?.[k];
      const name = k + 1 + 'F ' + (i < floors ? '地漏 ×' + gr : '风机');
      const detail =
        i < floors
          ? levelWater(s, k) + ' mL · ' + (stats?.pipe[k] ?? 0) * 10 + '/s'
          : (a.temp / 10).toFixed(1) + '°C · ' + Math.round(a.rh / 10) + '%';
      const status =
        i < floors
          ? route === 'tank'
            ? tank === tankLimit
              ? '满排'
              : '回收'
            : route === 'out'
              ? '外排'
              : '关闭'
          : a.fan === 'auto'
            ? v.fan
              ? '自动转'
              : '待机'
            : v.fan
              ? '常开'
              : '关闭';
      html +=
        '<div' +
        (i === this.index ? ' data-focus' : '') +
        '><span>' +
        name +
        '</span><span>' +
        detail +
        '</span><span>' +
        status +
        '</span></div>';
    }
    const port = outletAt(s, site);
    html +=
      '<div' +
      (placing ? ' data-focus' : '') +
      '><span>脚下地漏</span><span>' +
      (port ? l + 1 + 'F · 附加 ' + port.count + '/11' : '请站上地板') +
      '</span><span>' +
      (port?.mode ?? '—') +
      '</span></div>';
    const v = ventilation(s, l),
      a = r?.air?.[l] ?? freshAir();
    html +=
      '<section class="wa-branch">主管 ' +
      rate +
      ' / 240 mL/s　入罐 ' +
      (stats?.returned ?? 0) * 10 +
      ' mL/s</section>';
    const natural = v.cross ? '对流' : v.vents ? '单侧通风' : '门窗紧闭';
    html +=
      '<section>' +
      (l + 1) +
      'F ' +
      natural +
      (v.heat ? ' · 供暖' : '') +
      '　室外湿度 ' +
      Math.round(a.outside / 10) +
      '%</section>';
    this.show(
      html +
        '<footer>' +
        (placing
          ? 'F 加装或拆除 · 沿连通地面收水 1.5 m'
          : this.index < floors
            ? 'F 回收 → 外排 → 关闭 · 满罐后外排'
            : 'F 自动 → 常开 → 关闭 · 自动择干换气') +
        '</footer>',
    );
    return message;
  }
  private upgrade(h: HomesteadState, s: StudioHouse, step: number, pressed: boolean) {
    if (!s.items.length) {
      this.show('<header>防潮改造</header><footer>请先摆放家具</footer>');
      return '';
    }
    this.index = (this.index + step + s.items.length) % s.items.length;
    const message = pressed ? sealFurniture(h, s, this.index) : '';
    const from = Math.max(0, Math.min(this.index - 3, s.items.length - 7)),
      spots = wetSpots(s);
    let html = '<header>防潮改造<span>受潮与损坏速度降至 25%</span></header>';
    for (let i = from; i < Math.min(s.items.length, from + 7); i++) {
      const f = s.items[i],
        c = s.rain?.care?.[i];
      const needs = c?.stain || c?.wear || c?.damp || soaking(s, f, spots);
      html +=
        '<div' +
        (i === this.index ? ' data-focus' : '') +
        '><span>' +
        (f.level + 1) +
        'F ' +
        furniture[f.kind].name +
        '</span><span>' +
        f.x +
        ' , ' +
        f.z +
        ' m</span><span>' +
        (c?.seal !== undefined ? '已防潮' : needs ? '待养护' : '可改造') +
        '</span></div>';
    }
    this.show(
      html +
        '<footer>F 改造 · 木料 1 / ' +
        (h.cargo.wood + (h.locker?.wood ?? 0)) +
        '　铁件 1 / ' +
        (h.cargo.metal + (h.locker?.metal ?? 0)) +
        '　含柜中</footer>',
    );
    return message;
  }
  private show(html: string) {
    if (this.html !== html) this.node.innerHTML = this.html = html;
    this.node.hidden = false;
  }
  update(
    h: HomesteadState,
    s: StudioHouse,
    step: number,
    pressed: boolean,
    page = 0,
    site?: DrainSite,
    state?: RecoverySnapshot,
  ) {
    const cmd=this.nav.take(s, this.page);
    if(cmd==='close'){ this.toggle(s);this.node.hidden=true;return ''; }
    if(cmd==='prev')step=-1;
    if(cmd==='next')step=1;
    if(cmd==='up')page=-1;
    if(cmd==='down')page=1;
    if(cmd==='use')pressed=true;
    if(typeof cmd==='object'){
      this.util.enter(s,site);
      this.page=cmd.page;
      this.index=cmd.row;
      if(cmd.site!==undefined)this.network.site=cmd.site;
      pressed=false;step=page=0;
    }
    if (page && !this.drawing) {
      this.util.enter(s, site);
      this.page = (this.page + page + 24) % 24;
      this.index = 0;
    }
    this.nav.render(s,this.page,this.drawing);
    if (this.page >= 21) {
      const count = [9, 6, 3][this.page - 21];
      this.index = (this.index + step + count) % count;
      const result =
        this.page === 21
          ? this.network.logic(s, this.index, pressed)
          : this.page === 22
            ? this.network.branch(s, this.index, pressed)
            : this.network.grid(h, s, state, this.index, pressed);
      this.show(result.html);
      return result.message;
    }
    if (this.page >= 18) {
      const count = this.page === 20 ? 3 : 5;
      this.index = (this.index + step + count) % count;
      const result = this.center.update(s, this.page, this.index, pressed);
      this.show(result.html);
      return result.message;
    }
    if (this.page >= 11) {
      const z = this.drawing ? page : 0;
      const result =
        this.page === 11
          ? this.util.supply(s, step, z, pressed)
          : this.page === 12
            ? this.util.heat(s, step, pressed)
            : this.page === 13
              ? this.util.roof(s, step, z, pressed)
              : this.page === 14
                ? this.util.workshop(h, s, step, pressed)
                : this.page === 15
                  ? this.util.services(h, s, step, pressed)
                  : this.page === 16
                    ? this.util.draws(s, step, pressed)
                    : this.util.dispatch(s, step, pressed);
      this.show(result.html);
      return result.message;
    }
    if (this.page >= 4) {
      const result =
        this.page === 4
          ? this.util.pipes(s, step, this.drawing ? page : 0, pressed)
          : this.page === 5
            ? this.util.power(s, step, pressed, state)
            : this.page === 6
              ? this.util.climate(s, step, pressed, site)
              : this.page === 7
                ? this.util.wiring(s, step, this.drawing ? page : 0, pressed)
                : this.page === 8
                  ? this.util.energy(s, step, pressed)
                  : this.page === 9
                    ? this.util.bath(h, s, step, pressed)
                    : this.util.thermal(s, step, pressed);
      this.show(result.html);
      return result.message;
    }
    if (this.page === 2) return this.systems(s, step, pressed, site);
    if (this.page === 3) return this.upgrade(h, s, step, pressed);
    if (this.page === 1) return this.care(h, s, step, pressed);
    const list = apertures(s.design),
      total = list.length + 2;
    this.index = (this.index + step + total) % total;
    const message = pressed ? operate(s, this.index) : '';
    const r = s.rain;
    const plots = h.pieces.filter((p) => p.kind === 'plot' && p.at && pipeReach(s, p.at));
    const tank = r?.tankMl ?? 0;
    const rows = list.map((a) => {
      const mode = r?.modes[a.key],
        ml = r?.pools[a.key] ?? 0;
      const wind = windAt(s, a).facing > 0.1;
      const label = a.door
        ? a.key === 'd0'
          ? '主门'
          : '副门 ' + a.key.slice(1)
        : (a.level ? '二层' : '一层') + '窗 ' + String(Number(a.key.slice(1)) + 1).padStart(2, '0');
      const status = a.door
        ? mode === 'open'
          ? '常开'
          : opened(s, a)
            ? '通行中'
            : mode === 'closed'
              ? '关闭'
              : '感应'
        : mode === 'open'
          ? '开启'
          : '关闭';
      return [label, (wind ? '迎风' : '背风') + (ml ? ' · ' + ml + ' mL' : ''), status];
    });
    rows.push(
      ['屋檐集水', tank + ' / ' + tankLimit + ' mL', r?.gutter ? '开启' : '关闭'],
      ['自动灌溉', pipeLength + ' m 内 · ' + plots.length + ' 块田', r?.auto ? '开启' : '关闭'],
    );
    const start = Math.max(0, Math.min(this.index - 3, total - 7));
    let html = '<header>住宅水务 <span>' + (this.index + 1) + ' / ' + total + '</span></header>';
    for (let i = start; i < Math.min(total, start + 7); i++) {
      const [name, detail, status] = rows[i];
      html +=
        '<div' +
        (this.index === i ? ' data-focus' : '') +
        '><span>' +
        name +
        '</span><span>' +
        detail +
        '</span><span>' +
        status +
        '</span></div>';
    }
    const ml = floorTotal(r);
    html +=
      '<footer>积水 ' +
      ml +
      ' mL　·　' +
      (this.index === list.length + 1
        ? !plots.length
          ? '附近没有农田'
          : plots.every((p) => p.growth === harvestTicks)
            ? '已成熟 · 收获后再补灌'
            : r?.auto && tank < 5
              ? '蓄水不足 · 等待集水'
              : '全营累计补灌 ' + (h.ledger.rain?.watered ?? 0) + ' mL'
        : this.index === list.length
          ? '满罐后溢流排出'
          : list[this.index].door
            ? '关闭时仍可按 F 进出'
            : '迎风开窗会飘雨') +
      '</footer>';
    this.show(html);
    return message;
  }
}
