import { signal } from '../sim/homeRules';
import { HouseUtilities, row } from './HouseUtilities';
import {
  wire,
  toggleWiring,
  wireNames,
  connect,
  circuits,
  zonePower,
  localCapacity,
} from '../sim/houseWiring';
import { breaker, meter, energized } from '../sim/homePower';
import { neighbours, readCell } from '../sim/floorWater';
import { dumpGrey, toggleFilter, cistern, fixtures } from '../sim/domestic';
import { areas, zones } from '../sim/roomAir';
import { climateReading, configure, conditions, freshAir } from '../sim/indoorClimate';
import { purposes } from '../sim/roomStyles';
import type { StudioHouse } from '../sim/studio';
import type { HomesteadState } from '../sim/homestead';
import type { DrainSite } from '../sim/plumbing';
const tools = ['panel', 'wire', 'socket', 'switch', 'erase'] as const;
const names = { ...wireNames, erase: '拆除' };
function toggle(v?: boolean) {
  return v ? '开启' : '关闭';
}
export function header(title: string, note: string) {
  return '<header>' + title + '<span>' + note + '</span></header>';
}
export function finish(html: string, message: string, tip: string) {
  return { message, html: html + '<footer>' + tip + '</footer>' };
}
export class UtilityPages extends HouseUtilities {
  private selected = 0;
  enter(s: StudioHouse, site?: DrainSite) {
    super.enter(s, site);
    this.diagram = undefined;
    this.selected = site ? zones(s.design, this.level).index(site) : 0;
  }
  private diagram?: { d: unknown; n: unknown; l: number; svg: string };
  private grid(s: StudioHouse) {
    const n = s.rain?.wiring,
      d = s.design,
      l = this.level,
      g = this.diagram;
    if (g && g.n === n && g.d === d && g.l === l) return g.svg;
    let svg =
      '<svg class="wa-pipes" viewBox="' +
      [-10 * d.width, -10 * d.depth, 20 * d.width, 20 * d.depth].join(' ') +
      '">';
    const hot = n && circuits(d, n).hot;
    for (let x = 1 - d.width; x < d.width; x++)
      for (let z = 1 - d.depth; z < d.depth; z++) {
        const key = l + ':' + x + ':' + z,
          p = readCell(d, key);
        if (!p) continue;
        const part = n?.tiles[key],
          color = hot?.has(key) ? '#65f1d2' : '#ffa865';
        svg +=
          '<g transform="translate(' +
          x * 10 +
          ' ' +
          z * 10 +
          ')"><rect x="-4.6" y="-4.6" width="9.2" height="9.2" fill="#354b50"/>';
        if (part && n) {
          for (const q of neighbours(d, p))
            if (n.tiles[q.key])
              svg +=
                '<path stroke="' +
                color +
                '" stroke-width="2.5" d="M0 0L' +
                (q.x * 2 - x) * 5 +
                ' ' +
                (q.z * 2 - z) * 5 +
                '"/>';
          svg += '<circle r="' + (part === 'wire' ? 2 : 4) + '" fill="' + color + '"/>';
          if (part !== 'wire')
            svg +=
              '<text y="2.6" text-anchor="middle" font-size="7" fill="#14212a">' +
              { panel: '箱', socket: '座', switch: '通', open: '断' }[part] +
              '</text>';
        }
        svg += '</g>';
      }
    for (const f of s.items)
      if (f.level === l && (f.kind === 'lamp' || f.kind === 'stove'))
        svg +=
          '<circle cx="' +
          20 * f.x +
          '" cy="' +
          20 * f.z +
          '" r="5.6" fill="none" stroke="#fff" stroke-dasharray="2 1"/>';
    this.diagram = { d, n, l, svg };
    return svg;
  }
  wiring(s: StudioHouse, dx: number, dz: number, press: boolean) {
    const d = s.design,
      count = tools.length + 2;
    let message = '';
    if (this.drawing) {
      this.x = Math.min(d.width - 1, Math.max(1 - d.width, this.x + dx));
      this.z = Math.min(d.depth - 1, Math.max(1 - d.depth, this.z + dz));
    } else this.index = (this.index + dx + count) % count;
    const i = this.index,
      tool = tools[i - 2];
    if (press) {
      if (!i) this.level = (this.level + 1) % d.floors;
      else if (i === 1) message = toggleWiring(s, this.level);
      else if (!this.drawing) this.drawing = true;
      else message = wire(s, this.level + ':' + this.x + ':' + this.z, tool);
    }
    const l = this.level,
      n = s.rain?.wiring,
      manual = n?.manual[l],
      key = l + ':' + this.x + ':' + this.z,
      v = n?.tiles[key];
    const sockets = n ? circuits(d, n).sockets.filter((p) => p.level === l).length : 0;
    const html =
      header(
        l + 1 + 'F · ' + (manual ? '手动' : '自动') + '　接通插座 ' + sockets,
        '布线 ' + Object.keys(n?.tiles ?? {}).length + '/192',
      ) +
      this.grid(s) +
      '<rect x="' +
      (10 * this.x - 4.7) +
      '" y="' +
      (10 * this.z - 4.7) +
      '" width="9.4" height="9.4" fill="#ffe05a42" stroke-width="1.4" stroke="#ffe67e"/></svg>' +
      row(
        true,
        !i ? '切换楼层' : i === 1 ? '切换布线' : names[tool],
        this.drawing ? this.x / 2 + ' , ' + this.z / 2 + ' m' : i + 1 + ' / ' + count,
        this.drawing ? (v ? names[v] : readCell(d, key) ? '空格' : '不可用') : 'F 选择',
      );
    return finish(
      html,
      message,
      !manual
        ? '切到手动生效 · 每层先放配电箱'
        : tool === 'switch'
          ? '同格再按 F 断开或重合'
          : tool === 'socket'
            ? '白圈灯炉 · 插座半径 1.25 m · 空调同室'
            : '配电箱 → 电缆 → 插座 · 青通橙断',
    );
  }
  energy(s: StudioHouse, dx: number, press: boolean) {
    const i = (this.index = (this.index + dx + 5) % 5);
    let message = '';
    if (press) {
      const existing = s.rain?.board;
      const p = connect(s);
      if (i === 4) message = existing ? breaker(s) : '已接入配电箱';
      else if (i === 3) {
        p.limit = p.limit === 300 ? 600 : p.limit === 600 ? 1200 : 300;
        message = '跳闸阈值 ' + p.limit + ' W';
      } else {
        const k = (['solar', 'wind', 'hybrid'] as const)[i];
        p[k] = !p[k];
        message = ['屋顶光伏', '风力发电', '电网补充'][i] + ' · ' + toggle(p[k]);
      }
    }
    const r = s.rain,
      p = r?.plant,
      m = meter(s),
      draw = m?.draw ?? 0;
    const rated = (k: 'wind' | 'solar', w: number) =>
      w * (p?.units?.filter((u) => u.kind === k && u.at).length ?? 1);
    const html =
      header('发电 ' + ((m?.solar ?? 0) + (m?.wind ?? 0)) + ' W', '用电 ' + draw + ' W') +
      row(!i, '屋顶光伏', (m?.solar ?? 0) + ' / ' + rated('solar', 320) + ' W', toggle(p?.solar)) +
      row(i === 1, '微风发电', (m?.wind ?? 0) + ' / ' + rated('wind', 180) + ' W', toggle(p?.wind)) +
      row(
        i === 2,
        '检修院补电',
        draw - (m?.localW ?? 0) + ' W',
        !r?.board ? '未接入' : p?.hybrid === false ? '离网' : '并网',
      ) +
      row(i === 3, '过载保护', (p?.limit ?? 600) + ' W', p?.trip ? '跳闸' : '调档') +
      row(
        i === 4,
        '配电总闸',
        '本宅供电 ' + (m?.localW ?? 0) + ' W',
        p?.trip ? '复位' : !r?.board ? '接入' : r.board.main ? '合闸' : '断开',
      ) +
      '<section class="wa-branch">蓄电 ' +
      (p?.charge ?? 0) +
      ' / ' +
      (p?.capacity ?? localCapacity) +
      ' J　弃电 ' +
      (p?.curtailed ?? 0) +
      ' J</section>';
    return finish(
      html,
      message,
      p?.trip
        ? '减少负载或调高阈值，再选总闸复位'
        : !p
          ? '启用后接入计量 · 优先使用本宅电力'
          : '累计发电 ' + p.produced + ' J　自用 ' + p.used + ' J',
    );
  }
  bath(h: HomesteadState, s: StudioHouse, dx: number, press: boolean) {
    const i = (this.index = (this.index + dx + 2) % 2);
    const message = press ? (i ? dumpGrey(h, s) : toggleFilter(s)) : '';
    const r = s.rain,
      b = r?.bath,
      clean = b?.clean ?? 0;
    let html =
      header('屋檐罐 ' + (r?.tankMl ?? 0) + ' mL', '净水 ' + clean + ' mL') +
      row(
        !i,
        '净水机',
        !(signal(s, 'filter') ?? b?.purify)
          ? '60 W · 250 mL/s'
          : clean === cistern
            ? '净水已满'
            : !r?.tankMl
              ? '等待集水'
              : energized(s, 4)
                ? '过滤中'
                : '供电中断',
        signal(s, 'filter') !== undefined ? '联动' : toggle(b?.purify),
      ) +
      row(i === 1, '灰水箱', (b?.grey ?? 0) + ' / ' + cistern + ' mL', '外排');
    for (const [k, [label, n]] of Object.entries(fixtures)) {
      const count = s.items.filter((f) => f.kind === k).length;
      html += row(
        false,
        label,
        (k === 'wc' ? '灰水 ' : '净水 ') + n + ' mL',
        count ? '× ' + count : '未放置',
      );
    }
    html +=
      '<section class="wa-branch">已过滤 ' +
      (b?.filtered ?? 0) +
      ' mL　清爽 ' +
      Math.ceil((b?.freshTicks ?? 0) / 10) +
      ' 秒</section>';
    return finish(html, message, 'I 布置卫浴 · 靠近按 F · 洗漱灰水可冲厕');
  }
  thermal(s: StudioHouse, dx: number, press: boolean) {
    const i = (this.index = (this.index + dx + 4) % 4);
    let message = '';
    if (press && !i && ++this.selected >= zones(s.design, this.level).rooms.length) {
      this.selected = 0;
      this.level = (this.level + 1) % s.design.floors;
    }
    const l = this.level,
      j = this.selected,
      plan = zones(s.design, l),
      door = plan.doors.some((pair) => pair.includes(j));
    if (press && i)
      message =
        i === 3 && !door
          ? '本室没有隔断门'
          : configure(s, l, j, (['condition', 'insulated', 'sealed'] as const)[i - 1]);
    const a = areas(s, l)[j] ?? freshAir(),
      m = climateReading(a),
      purpose = s.design.roomStyles?.find((v) => v.level === l && v.room === j)?.purpose;
    const html =
      header('室温 ' + (a.temp / 10).toFixed(1) + ' °C', '湿度 ' + (a.rh / 10).toFixed(1) + ' %') +
      row(
        !i,
        '切换房间',
        l + 1 + 'F · ' + (purpose ? purposes[purpose].name : '房间') + ' ' + (j + 1),
        '下一间',
      ) +
      row(
        i === 1,
        '空调',
        conditions[a.condition ?? 'off'],
        !zonePower(s, l, j) ? '缺插座' : !m?.watts ? '待机' : m.paid ? m.watts + ' W' : '断电',
      ) +
      row(i === 2, '外墙保温', '减少热交换', toggle(a.insulated)) +
      row(i === 3, '隔热门', '靠近自动开', door ? toggle(a.sealed) : '无内门');
    return finish(html, message, '恒温 21.5–23.5 °C · 湿度超过 56% 除湿');
  }
}
