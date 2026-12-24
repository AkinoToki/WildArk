import { fittings, layPipe, links, pathToStack, switchPipes, type Fitting } from '../sim/pipePlan';
import { grates, flow, type DrainSite } from '../sim/plumbing';
import { readCell } from '../sim/floorWater';
import { areas, zones, syncAreas } from '../sim/roomAir';
import { freshAir, ventilation } from '../sim/indoorClimate';
import { wellbeing } from '../sim/living';
import { purposes } from '../sim/roomStyles';
import { breaker, lines, meter, energized } from '../sim/homePower';
import { controls } from '../sim/homeWater';
import { crankBattery } from '../sim/engine';
import type { RecoverySnapshot } from '../sim/types';
import type { StudioHouse } from '../sim/studio';

const tools = ['pipe', 'stack', 'inlet', 'valve', 'filter', 'erase'] as const;
const labels = { ...fittings, erase: '拆除' };
export const row = (selected: boolean, title: string, detail: string, status: string) =>
  '<div' +
  (selected ? ' data-focus' : '') +
  '><span>' +
  title +
  '</span><span>' +
  detail +
  '</span><span>' +
  status +
  '</span></div>';

export class HouseUtilities {
  index = 0;
  level = 0;
  drawing = false;
  x = 0;
  z = 0;
  private cached?: {
    plan: unknown;
    level: number;
    home: StudioHouse;
    outlets: unknown;
    design: unknown;
    map: string;
  };
  enter(s: StudioHouse, site?: DrainSite) {
    this.index = 0;
    this.level = site?.level ?? 0;
    this.drawing = false;
    this.x = Math.round((site?.x ?? 0) * 2);
    this.z = Math.round((site?.z ?? 0) * 2);
  }
  private map(s: StudioHouse) {
    const net = s.rain?.pipes,
      l = this.level,
      d = s.design;
    const old = this.cached;
    if (
      old &&
      old.plan === net &&
      old.home === s &&
      old.level === l &&
      old.design === d &&
      old.outlets === s.rain?.outlets
    )
      return old.map;
    const ports = new Set(
      grates(s)
        .filter((g) => g.level === l)
        .map((g) => g.cells[0]),
    );
    let map =
      '<svg class="wa-pipes" viewBox="' +
      [-d.width * 10, -d.depth * 10, d.width * 20, d.depth * 20].join(' ') +
      '">';
    for (let x = 1 - d.width; x < d.width; x++)
      for (let z = 1 - d.depth; z < d.depth; z++) {
        const key = l + ':' + x + ':' + z;
        if (!readCell(d, key)) continue;
        const v = net?.tiles[key];
        map +=
          '<g transform="translate(' +
          10 * x +
          ' ' +
          10 * z +
          ')"><rect x="-4.6" y="-4.6" width="9.2" height="9.2" fill="#354b50"/>';
        if (net && v) {
          const color = pathToStack(d, net, key) ? '#65f1d2' : '#ffa865';
          for (const n of links(d, net, key))
            map +=
              '<path stroke="' +
              color +
              '" stroke-width="2.6" d="M0 0L' +
              (n.x * 2 - x) * 5 +
              ' ' +
              (n.z * 2 - z) * 5 +
              '"/>';
          map += '<circle r="2.1" fill="' + color + '"/>';
          if (v !== 'pipe')
            map +=
              '<text y="2.7" text-anchor="middle" font-size="8" stroke="#13252a" stroke-width="1.7" paint-order="stroke" fill="#fff">' +
              { inlet: '井', stack: '立', valve: '开', closed: '关', filter: '滤' }[v] +
              '</text>';
        }
        if (ports.has(key))
          map += '<rect x="-3.8" y="-3.8" width="7.6" height="7.6" stroke="#9edcff" fill="none"/>';
        map += '</g>';
      }
    this.cached = { plan: net, home: s, level: l, design: d, outlets: s.rain?.outlets, map };
    return map;
  }
  pipes(s: StudioHouse, dx: number, dz: number, press: boolean) {
    const d = s.design,
      count = tools.length + 2;
    let message = '';
    if (this.drawing) {
      this.x = Math.max(1 - d.width, Math.min(d.width - 1, this.x + dx));
      this.z = Math.max(1 - d.depth, Math.min(d.depth - 1, this.z + dz));
    } else this.index = (this.index + dx + count) % count;
    const tool = tools[this.index - 2];
    if (press) {
      if (!this.index) this.level = (this.level + 1) % d.floors;
      else if (this.index === 1) message = switchPipes(s, this.level);
      else if (!this.drawing) this.drawing = true;
      else message = layPipe(s, this.level + ':' + this.x + ':' + this.z, tool);
    }
    const l = this.level,
      net = s.rain?.pipes,
      manual = net?.manual[l],
      key = l + ':' + this.x + ':' + this.z;
    const cursor =
      '<rect x="' +
      (10 * this.x - 4.6) +
      '" y="' +
      (10 * this.z - 4.6) +
      '" width="9.2" height="9.2" stroke-width="1.4" fill="#ffe05a42" stroke="#ffe67e"/></svg>';
    const fixed = grates(s).filter((g) => g.level === l);
    const linked = manual && net ? fixed.filter((g) => pathToStack(d, net, g.cells[0])).length : fixed.length;
    const route = s.rain?.branches?.[l];
    const header =
      '<header>' +
      (l + 1) +
      'F · ' +
      (manual ? '手铺' : '自动') +
      '　通 ' +
      linked +
      '/' +
      fixed.length +
      '<span>' +
      (route === 'tank' ? '回收' : route === 'out' ? '外排' : '关阀') +
      ' ' +
      (flow(s)?.pipe[l] ?? 0) * 10 +
      ' mL/s</span></header>';
    const label = !this.index ? '切换楼层' : this.index === 1 ? '切换管网' : labels[tool];
    const current = net?.tiles[key];
    const detail = this.drawing
      ? current
        ? labels[current]
        : readCell(d, key)
          ? '空格'
          : '不可用'
      : 'F 选择';
    const info = !this.index
      ? '蓝框地漏 · 青色连通 · 橙色断管'
      : this.index === 1
        ? '手铺需将地漏连到立管 · 第 3 页开阀'
        : tool === 'valve'
          ? '同格再按 F 开关阀门'
          : tool === 'filter'
            ? '过滤支路限流 40 mL/s'
            : tool === 'stack'
              ? '立管接入本层回收或外排阀'
              : '相邻自动连管 · 蓝框为地漏';
    return {
      message,
      html:
        header +
        this.map(s) +
        cursor +
        row(
          true,
          label,
          this.drawing ? this.x / 2 + ' , ' + this.z / 2 + ' m' : this.index + 1 + ' / ' + count,
          detail,
        ) +
        '<footer>' +
        info +
        '</footer>',
    };
  }
  power(s: StudioHouse, dx: number, press: boolean, state?: RecoverySnapshot) {
    this.index = (this.index + dx + 6) % 6;
    const i = this.index;
    const message = !press
      ? ''
      : i === 5
        ? state
          ? '手摇充电 +' + crankBattery(state) + ' J'
          : '未连接电池'
        : breaker(s, i - 1);
    const t = s.rain?.board,
      m = meter(s),
      b = state?.battery;
    let html = '<header>住宅 ' + (m?.draw ?? 0) + ' W<span>电池 ' + (b?.energyJ ?? 0) + ' J</span></header>';
    html += row(
      !i,
      '住宅总闸',
      (t?.spentJ ?? 0) + ' J 补电',
      !t ? '接入' : s.rain?.plant?.trip ? '复位' : t.main ? '合闸' : '断开',
    );
    lines.forEach((label, n) => {
      const request = m?.demand[n] ?? 0;
      html += row(
        i === n + 1,
        label,
        request + ' W 需求',
        !t ? '独立' : !(t.mask & (1 << n)) ? '关闭' : !request ? '待机' : energized(s, n) ? '供电' : '断电',
      );
    });
    html += row(i === 5, '手摇充电', '电池总闸', b?.switchOn ? '接通' : '断开');
    return {
      message,
      html:
        html +
        '<footer>' +
        (!t
          ? 'F 接入后由电池供电 · 保留设备开关'
          : s.rain?.plant?.trip
            ? '已跳闸 · 第 9 页调整过载保护'
            : s.rain?.plant
              ? '水热与空调需求 ' +
                ((m?.demand[4] ?? 0) +
                  (m?.demand[5] ?? 0) +
                  (m?.demand[6] ?? 0) +
                  (m?.demand[7] ?? 0) +
                  (m?.demand[8] ?? 0)) +
                ' W · 第 9 页查发电'
              : !b?.switchOn
                ? '在检修台开启电池总闸'
                : '检修优先 · 缺电时可手摇充电') +
        '</footer>',
    };
  }
  climate(s: StudioHouse, dx: number, press: boolean, site?: DrainSite) {
    const list = Array.from({ length: s.design.floors }, (_, l) =>
      zones(s.design, l).rooms.map((z, i) => ({ l, i, z })),
    ).flat();
    this.index = (this.index + dx + list.length) % list.length;
    const { l, i } = list[this.index];
    let message = '';
    if (press) {
      const r = controls(s);
      r.air ??= Array.from({ length: s.design.floors }, freshAir);
      if (!r.areas) syncAreas(s);
      const a = areas(s, l)[i];
      a.fan = a.fan === 'off' ? 'auto' : a.fan === 'auto' ? 'on' : 'off';
      message = '房间风机 · ' + (a.fan === 'off' ? '关闭' : a.fan === 'auto' ? '自动' : '常开');
    }
    const v = wellbeing(s, l, i),
      wind = ventilation(s, l, i),
      from = Math.max(0, Math.min(this.index - 2, list.length - 5));
    let html = '<header>舒适度 ' + v.score + ' / 100<span>' + v.advice + '</span></header>';
    for (let k = from; k < Math.min(list.length, from + 5); k++) {
      const { l, i } = list[k],
        a = areas(s, l)[i] ?? freshAir(),
        purpose = s.design.roomStyles?.find((v) => v.room === i && v.level === l)?.purpose;
      const here = site?.level === l && zones(s.design, l).index(site) === i;
      html += row(
        k === this.index,
        (here ? '◆ ' : '') + (l + 1) + 'F ' + (purpose ? purposes[purpose].name : '房间' + (i + 1)),
        (a.temp / 10).toFixed(1) + '°C · ' + Math.round(a.rh / 10) + '%',
        a.fan === 'auto' ? '自动' : a.fan === 'on' ? '常开' : '关闭',
      );
    }
    html +=
      '<section class="wa-branch">温湿 ' +
      (v.warmth + v.dryness) +
      '　光照 ' +
      v.light +
      '　清洁 ' +
      v.order +
      '　布置 ' +
      v.fit +
      '</section><section>' +
      v.wet +
      ' mL 积水 · ' +
      (wind.heat ? '供暖' : '未供暖') +
      ' · ' +
      (wind.fan ? '换气中' : wind.vents ? '自然通风' : '静风') +
      '</section>';
    return { message, html: html + '<footer>F 调整本室风机 · ◆ 所在房间</footer>' };
  }
}
