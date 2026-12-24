import { signal } from '../sim/homeRules';
import { isolated } from '../sim/pipeGuard';
import { pairReturn } from '../sim/supplyPlan';
import { cyclePump, toggleDraw } from '../sim/flow';
import { running } from '../sim/hydraulics';
import { loops, cycleReturn, returnModes } from '../sim/recirculation';
import { profiles, loads, cycleDispatch } from '../sim/homePower';
import { setDelivery, boosting, tempText } from '../sim/hydraulics';
import { toggleCollector } from '../sim/domestic';
import { expandStorage } from '../sim/roofPlan';
import { localCapacity, maxCells } from '../sim/houseWiring';
import { UtilityPages, header, finish } from './UtilityPages';
import { row } from './HouseUtilities';
import type { StudioHouse, StudioDesign } from '../sim/studio';
import type { HomesteadState } from '../sim/homestead';
import { neighbours, readCell } from '../sim/floorWater';
import {
  pipeMedia as channels,
  network,
  media,
  parts,
  piped,
  switchSupply,
  laySupply,
  type Medium,
} from '../sim/supplyPlan';
import { heaterStatus, mixNeeds, toggleHeat, cycleMix, mixes, hotCapacity, fixture } from '../sim/domestic';
import { meter, energized } from '../sim/homePower';
import {
  frame,
  price,
  place,
  obstacles,
  starters,
  craftRoof,
  machineName,
  repairRoof,
  health,
  roofIssue,
  type RoofUnit,
  type Machine,
} from '../sim/roofPlan';
import { rectangle } from '../sim/floorPlan';
import type { DrainSite } from '../sim/plumbing';
const tools = ['stack', 'pipe', 'tap', 'valve', 'erase'] as const;
const labels = { ...parts, erase: '拆除' };
const badges = { heater: '热', shower: '淋', sink: '洗', wc: '厕' };
const ink = { cold: '#6ad9ff', hot: '#ff9165', grey: '#89e5bf', loop: '#d09cff' };
const clamp = (x: number, n: number) => Math.max(1 - n, Math.min(n - 1, x));
const svg = (d: StudioDesign) =>
  '<svg class="wa-pipes" viewBox="' +
  [-d.width * 10, -d.depth * 10, d.width * 20, d.depth * 20].join(' ') +
  '">';
function box(x: number, z: number, w: number, h: number, color: string, border = 'none') {
  return (
    '<rect x="' +
    (x - w / 2) +
    '" y="' +
    (z - h / 2) +
    '" width="' +
    w +
    '" height="' +
    h +
    '" fill="' +
    color +
    '" stroke="' +
    border +
    '"/>'
  );
}
function mark(x: number, z: number, text: string) {
  return (
    '<text x="' +
    x +
    '" y="' +
    (z + 3) +
    '" font-size="8" text-anchor="middle" fill="#fff" paint-order="stroke" stroke="#112029" stroke-width="1.8">' +
    text +
    '</text>'
  );
}
export function supplyMap(s: StudioHouse, l: number, c: Medium) {
  const d = s.design,
    t = s.rain?.supply?.[c],
    live = t && network(d, t, s.rain?.supply?.manual[0]).live;
  let html = svg(d);
  for (let x = 1 - d.width; x < d.width; x++)
    for (let z = 1 - d.depth; z < d.depth; z++) {
      const k = l + ':' + x + ':' + z,
        p = readCell(d, k);
      if (!p) continue;
      html += box(x * 10, z * 10, 9.25, 9.25, '#30484e');
      const part = t?.[k];
      if (!part || !t) continue;
      const color = live?.has(k) ? ink[c] : '#a39092';
      for (const q of neighbours(d, p))
        if (t[q.key])
          html +=
            '<path d="M' +
            x * 10 +
            ' ' +
            z * 10 +
            'l' +
            (q.x * 2 - x) * 5 +
            ' ' +
            (q.z * 2 - z) * 5 +
            '" stroke-width="2.6" stroke="' +
            color +
            '"/>';
      html += box(x * 10, z * 10, part === 'pipe' ? 4 : 8, part === 'pipe' ? 4 : 8, color);
      if (part !== 'pipe')
        html += mark(x * 10, z * 10, { tap: '接', stack: '立', valve: '开', closed: '关' }[part]);
    }
  for (const f of s.items) {
    if (
      f.level !== l ||
      !Object.hasOwn(badges, f.kind) ||
      (f.kind === 'heater' && c !== 'cold') ||
      (f.kind === 'wc' && c !== 'grey')
    )
      continue;
    html +=
      '<circle cx="' +
      20 * f.x +
      '" cy="' +
      20 * f.z +
      '" r="6.5" fill="none" stroke="' +
      (piped(s, f, c) ? ink[c] : '#ff7373') +
      '" stroke-dasharray="2 1"/>';
    html += mark(20 * f.x + 5, 20 * f.z - 5, badges[f.kind as keyof typeof badges]);
  }
  return html;
}
function roofMap(d: StudioDesign, list: RoofUnit[], i: number, ghost?: RoofUnit, bad = false) {
  const shape = d.upperOutline ?? d.outline ?? rectangle(d);
  let html =
    svg(d) +
    '<polygon points="' +
    shape.map((p) => [20 * p.x, 20 * p.z].join(',')).join(' ') +
    '" fill="#23454b" stroke="#7a9b9c"/>';
  if (d.roof === 'gable') html += box(0, 0, 1.3, 20 * d.depth, '#9ab8be');
  for (const o of obstacles(d)) html += box(20 * o.x, 20 * o.z, 20 * o.w, 20 * o.d, '#814f36', '#ffae67');
  for (const [j, u] of list.entries()) {
    if (!u.at) continue;
    const { x, z, hx, hz } = frame(d, u, u.at);
    html += box(
      20 * x,
      20 * z,
      hx * 40,
      hz * 40,
      !health(u)
        ? '#af4531'
        : u.kind === 'solar'
          ? '#376da5'
          : u.kind === 'collector'
            ? '#be6128'
            : '#348775',
      i === j ? '#ffde70' : '#a7e5df',
    );
    html += mark(
      x * 20,
      z * 20,
      (u.kind === 'solar' ? '光' : u.kind === 'collector' ? '热' : '风') + (j + 1),
    );
  }
  if (ghost?.at) {
    const { x, z, hx, hz } = frame(d, ghost, ghost.at);
    html += box(
      20 * x,
      20 * z,
      hx * 40,
      hz * 40,
      bad ? '#eb4e4577' : '#ffee7144',
      bad ? '#ff8a88' : '#ffed7a',
    );
  }
  return html + '</svg>';
}
export class InstallationPages extends UtilityPages {
  private medium = 0;
  private fixtureNo = 0;
  private unit = 0;
  private owner?: StudioHouse;
  private fallback?: RoofUnit[];
  private mapHtml = '';
  enter(s: StudioHouse, site?: DrainSite) {
    super.enter(s, site);
    if (this.owner !== s) {
      this.owner = s;
      this.unit = 0;
      this.fixtureNo = 0;
      this.fallback = undefined;
    }
    this.medium = 0;
    this.mapHtml = '';
  }
  supply(s: StudioHouse, dx: number, dz: number, press: boolean) {
    const count = tools.length + 3,
      d = s.design;
    let message = '';
    if (this.drawing) {
      this.x = clamp(this.x + dx, d.width);
      this.z = clamp(this.z + dz, d.depth);
    } else this.index = (this.index + count + dx) % count;
    const i = this.index,
      tool = tools[i - 3];
    if (press) {
      this.mapHtml = '';
      if (!i) this.level = (this.level + 1) % d.floors;
      else if (i === 1) message = switchSupply(s, this.level);
      else if (i === 2) this.medium = (this.medium + 1) % channels.length;
      else if (!this.drawing) this.drawing = true;
      else message = laySupply(s, channels[this.medium], this.level + ':' + this.x + ':' + this.z, tool);
    }
    const l = this.level,
      c = channels[this.medium],
      n = s.rain?.supply,
      k = l + ':' + this.x + ':' + this.z,
      part = n?.[c]?.[k],
      manual = n?.manual[l];
    const total = s.items.filter((f) => f.level === l && !!fixture(f.kind));
    const relevant = c === 'loop' ? total.filter((f) => f.kind !== 'wc') : total;
    const ok = relevant.filter((f) =>
      c === 'loop' ? piped(s, f, 'hot') && piped(s, f, 'loop') : !mixNeeds(s, f).missing,
    ).length;
    this.mapHtml ||= supplyMap(s, l, c);
    const html =
      header(
        l + 1 + 'F · ' + (manual ? '手铺' : '自动') + ' · ' + media[c],
        '可接通 ' + ok + '/' + relevant.length,
      ) +
      this.mapHtml +
      box(10 * this.x, 10 * this.z, 9.5, 9.5, '#ffe36933', '#ffdf47') +
      '</svg>' +
      row(
        true,
        i < 3 ? ['切换楼层', '切换接管', '切换管路'][i] : labels[tool],
        this.drawing ? this.x / 2 + ' , ' + this.z / 2 + ' m' : i + 1 + ' / ' + count,
        this.drawing
          ? part
            ? labels[part]
            : readCell(d, k)
              ? '空格'
              : '禁铺'
          : i === 2
            ? media[c]
            : 'F 选择',
      );
    return finish(
      html,
      message,
      tool === 'valve'
        ? '同格再按 F 关阀 · 红圈缺连接'
        : i === 2
          ? '冷热、灰水与热回水可重叠'
          : l
            ? '楼下手铺时，立管对齐楼下通水管段'
            : '立管 → 管段 → 接口 · 家具距接口 ≤0.8 m',
    );
  }
  heat(s: StudioHouse, dx: number, press: boolean) {
    const i = (this.index = (this.index + dx + 2) % 2);
    const message = press ? (i ? cycleMix(s) : toggleHeat(s)) : '';
    const b = s.rain?.bath,
      t = b?.boiler;
    const run = heaterStatus(s);
    let html =
      header('冷水 ' + (b?.clean ?? 0) + ' mL', '热水 ' + (t?.hot ?? 0) + ' / ' + hotCapacity + ' mL') +
      row(
        !i,
        '热水器',
        run === '加热'
          ? energized(s, 6)
            ? '加热 ' + (((meter(s)?.deferred ?? 0) & 64) ? 120 : meter(s)?.demand[6]) + ' W'
            : (meter(s)?.deferred ?? 0) & 64
              ? '调度暂缓'
              : '供电中断'
          : run,
        signal(s, 'heat') !== undefined ? '联动' : t?.on ? '开启' : '关闭',
      ) +
      row(i === 1, '洗浴混水', mixes[t?.mix ?? 0], '切换');
    for (const k of ['sink', 'shower', 'wc'] as const) {
      const items = s.items.filter((f) => f.kind === k),
        f = items[0];
      const linked = items.filter((v) => !mixNeeds(s, v).missing).length;
      const need = f && mixNeeds(s, f);
      html += row(
        false,
        fixture(k)![0],
        !need ? '未放置' : k === 'wc' ? '灰水 200 mL' : '冷 ' + need.cold + ' / 热 ' + need.hot,
        linked + '/' + items.length,
      );
    }
    html +=
      '<section class="wa-branch">累计加热 ' +
      (t?.heated ?? 0) +
      ' mL　消耗 ' +
      (t?.joules ?? 0) +
      ' J</section>';
    return finish(html, message, '第 12 页接管 · 手铺需接灰水 · 热罐保温');
  }
  private list(s: StudioHouse) {
    const list = s.rain?.plant?.units ?? (this.fallback ??= starters(s.design));
    if (this.unit >= list.length) this.unit = 0;
    return list;
  }
  roof(s: StudioHouse, dx: number, dz: number, press: boolean) {
    const d = s.design;
    let message = '';
    if (this.drawing) {
      this.x = clamp(this.x + dx, d.width * 2);
      this.z = clamp(this.z + dz, d.depth * 2);
    } else this.index = (this.index + dx + 4) % 4;
    const i = this.index,
      old = this.list(s),
      before = old[this.unit];
    if (press) {
      if (!i) this.unit = (this.unit + 1) % old.length;
      else if (i === 1) {
        if (!this.drawing) {
          this.x = 4 * (before.at?.x ?? 0);
          this.z = 4 * (before.at?.z ?? 0);
          this.drawing = true;
        } else message = place(s, this.unit, { x: this.x / 4, z: this.z / 4 });
      } else if (i === 2) message = place(s, this.unit, before.at, (before.turn + 1) % 4);
      else message = place(s, this.unit);
    }
    const list = this.list(s),
      u = list[this.unit],
      ghost = this.drawing ? { ...u, at: { x: this.x / 4, z: this.z / 4 } } : undefined;
    const issue = ghost
      ? roofIssue(
          d,
          list.filter((v) => v !== u),
          ghost,
          ghost.at,
        )
      : '';
    const html =
      header(
        machineName[u.kind] + ' ' + (this.unit + 1) + ' / ' + list.length,
        health(u) + '% · ' + u.turn * 90 + '°',
      ) +
      roofMap(d, list, this.unit, ghost, !!issue) +
      row(
        true,
        ['切换设备', '摆放移动', '旋转 90°', '收起设备'][i],
        this.drawing ? this.x / 4 + ' , ' + this.z / 4 + ' m' : u.at ? '已安装' : '待安装',
        this.drawing ? (issue ? '冲突' : '可放置') : 'F 操作',
      );
    return finish(
      html,
      message,
      issue ||
        (this.drawing
          ? '每格 0.25 m · F 确定 · Shift F 换工具'
          : '橙色为屋顶构件 · 第 9 页开机 · 第 15 页制作'),
    );
  }
  draws(s: StudioHouse, dx: number, press: boolean) {
    const i = (this.index = (this.index + dx + 4) % 4);
    const items = s.items.filter((f) => fixture(f.kind));
    if (press && !i) this.fixtureNo++;
    this.fixtureNo %= Math.max(1, items.length);
    const f = items[this.fixtureNo];
    let message = '';
    if (press) {
      if (i === 1) message = f ? toggleDraw(s, f) : '请先布置卫浴';
      if (i === 2) message = cyclePump(s);
      if (i === 3) message = cycleMix(s);
    }
    const d = s.rain?.delivery,
      v = d?.flow,
      jobs = v?.runs ?? [],
      j = f && running(s, f);
    const m = meter(s),
      pump = boosting(s) ? (m?.demand[7] ?? 0) : 0;
    const n = f && mixNeeds(s, f);
    const total = jobs.reduce((x, k) => x + k.rate, 0);
    const tips = [
      'F 切换设备 · 各层可同时用水',
      '再次按 F 停水 · 按实际出水量结算',
      '关闭 → 变频 → 定频 · 变频按需启停',
      '只影响下一次开启的设备',
    ];
    const label = (a: typeof f) => a.level + 1 + 'F ' + fixture(a.kind)![0];
    const strip = (x: number, max: number) =>
      '<i style="width:' + Math.min(100, Math.round((100 * x) / max)) + '%"></i>';
    let html =
      header('同时用水 ' + jobs.length + ' / 6', total + ' / 48 mL/s') +
      row(i === 0, '选择末端', f ? label(f) : '未布置', f ? this.fixtureNo + 1 + '/' + items.length : '—') +
      row(
        i === 1,
        j ? '停止用水' : '开始用水',
        j
          ? '剩 ' + j.left + ' mL'
          : !f
            ? '按 I 布置'
            : n.missing
              ? '断管'
              : n.ok
                ? '可用'
                : isolated(s) ? '主管隔离' : v?.variable
                  ? '按需增压'
                  : '低压',
        j ? j.rate + ' mL/s' : 'F 操作',
      ) +
      row(
        i === 2,
        '增压泵',
        v?.variable ? '变频 ' + v.speed + '/12' : d?.boost ? '定频' : '关闭',
        pump + ' W',
      ) +
      row(i === 3, '下次混水', mixes[s.rain?.bath?.boiler?.mix ?? 0], '切换');
    if (f && !n.missing) {
      html +=
        '<section class="wa-branch">末端 ' +
        n.pressure +
        ' kPa　' +
        (f.kind === 'wc' ? '灰水' : tempText(n.mixed)) +
        '　压降 ' +
        (j?.loss ?? 0) +
        ' kPa</section>';
    }
    const detail = jobs.length
      ? jobs
          .map((a) => {
            const fixtureItem = s.items[a.i];
            return (
              '<section class="wa-stream">' +
              label(fixtureItem) +
              '<b>' +
              strip(a.rate, 40) +
              '</b><em>' +
              (a.rate ? a.rate + ' mL/s' : '待压') +
              '</em></section>'
            );
          })
          .join('')
      : '';
    return finish(html + detail, message, n?.missing ? n.missing + '未接通 · 第 12 页接管' : tips[i]);
  }
  dispatch(s: StudioHouse, dx: number, press: boolean) {
    const i = (this.index = (this.index + dx + 4) % 4);
    const message = !press
      ? ''
      : !i
        ? pairReturn(s)
        : i === 1
          ? cycleReturn(s)
          : cycleDispatch(s, i === 2 ? 'mode' : 'reserve');
    const r = s.rain,
      m = meter(s),
      q = r?.loop,
      profile = r?.board?.dispatch,
      mode = profile?.mode ?? 0,
      p = r?.plant;
    const paths = loops(s),
      count = paths.filter(Boolean).length;
    const watts = energized(s, 8) ? (m?.demand[8] ?? 0) : 0;
    const shed = loads.filter((_, l) => (m?.deferred ?? 0) & (1 << l)).join('、');
    const reason = isolated(s) ? '已隔离' : !(signal(s,'loop') ?? q?.mode)
      ? '关闭'
      : !count
        ? '缺回路'
        : (r?.bath?.boiler?.hot ?? 0) < 10
          ? '缺热水'
          : watts
            ? watts + ' W'
            : !(signal(s,'loop') ? r?.rules?.returnMask : q?.todo)
              ? '保温中'
              : (m?.deferred ?? 0) & 256
                ? '暂缓'
                : '待供电';
    const tips = [
      '沿热管配套回水 · 手铺可在第 12 页修改',
      '热水 ≥10 mL · 回水不产生灰水',
      '均衡保护储备 · 余电优先仅用发电余量',
      '保留 0 / 20 / 40 / 60% · 手动时不生效',
    ];
    const html =
      header(
        '发电 ' + ((m?.solar ?? 0) + (m?.wind ?? 0)) + ' W',
        '用电 ' + (m?.draw ?? 0) + ' / ' + (p?.limit ?? 600) + ' W',
      ) +
      row(!i, '配套回管', count + ' 层连通', r?.supply?.manual.some(Boolean) ? '沿热管' : '自动') +
      row(i === 1, '热水循环', signal(s,'loop') !== undefined ? '规则接管' : returnModes[q?.mode ?? 0], reason) +
      row(i === 2, '能源调度', profiles[mode], '切换') +
      row(i === 3, '储能保留', (p?.charge ?? 0) + ' J', (profile?.reserve ?? 20) + '%') +
      '<section class="wa-branch">回水 ' +
      (q?.ml ?? 0) +
      ' mL　泵与补热 ' +
      ((q?.heatJ ?? 0) + (q?.pumpJ ?? 0)) +
      ' J</section>' +
      '<section>' +
      (p?.trip
        ? '已跳闸 · 第 9 页复位'
        : !r?.board?.main && r?.board
          ? '总闸关闭'
          : shed
            ? '暂缓或降档 · ' + shed
            : '当前无暂缓负载') +
      '</section>';
    return finish(html, message, tips[i]);
  }
  services(h: HomesteadState, s: StudioHouse, dx: number, press: boolean) {
    const i = (this.index = (this.index + dx + 5) % 5);
    const items = s.items.filter((f) => !!fixture(f.kind));
    let message = '';
    if (press) {
      if (i === 0) this.fixtureNo++;
      if (i === 1) message = setDelivery(s, 'boost');
      if (i === 2) message = setDelivery(s, 'wrapped');
      if (i === 3) message = toggleCollector(s);
      if (i === 4) message = expandStorage(h, s);
    }
    this.fixtureNo %= Math.max(1, items.length);
    const f = items[this.fixtureNo],
      n = f && mixNeeds(s, f),
      d = s.rain?.delivery,
      p = s.rain?.plant,
      b = s.rain?.bath,
      t = b?.thermal;
    const mounted = p?.units?.filter((u) => u.kind === 'collector' && u.at && health(u) > 0).length ?? 0;
    const tips = [
      'F 切换末端 · 显示实压与最低水压',
      '第 17 页变频 · 已耗 ' + ((d?.pumpJ ?? 0) + (d?.flow?.driveJ ?? 0)) + ' J',
      '全宅热管包覆 · 减少散热，延长余温',
      !mounted
        ? '第 15 页制作 · 第 14 页安装集热器'
        : '集热 ' + (t?.captured ?? 0) + ' J · 余热排放 ' + (t?.spill ?? 0) + ' J',
      h.cellStock ? '可取回库存 ' + h.cellStock + ' 件' : '木料 1 铁件 1 · 每级增加 12000 J',
    ];
    const html =
      header(
        n && !n.missing ? '管长 ' + n.metres + ' m' : '供水诊断',
        n && !n.missing ? n.pressure + ' / ' + n.need + ' kPa' : '第 12 页接管',
      ) +
      row(
        !i,
        '用水末端',
        f ? f.level + 1 + 'F ' + fixture(f.kind)![0] : '未布置',
        !n ? '—' : n.missing ? '断管' : n.ok ? '畅通' : '低压',
      ) +
      row(
        i === 1,
        '增压泵',
        boosting(s)
          ? meter(s)?.demand[7] + ' W'
          : d?.flow?.variable
            ? '变频待机'
            : d?.boost
              ? '等待供电'
              : '0 W',
        d?.flow?.variable ? '变频' : d?.boost ? '开启' : '关闭',
      ) +
      row(
        i === 2,
        '热管保温',
        n && !n.missing && n.hot ? '热端 ' + tempText(n.outlet) : '第 13 页混水',
        d?.wrapped ? '包覆' : '裸管',
      ) +
      row(i === 3, '太阳能集热', mounted + ' 台 · ' + (t?.useful ?? 0) + ' J', t?.on ? '开启' : '关闭') +
      row(
        i === 4,
        '储能扩容',
        (p?.charge ?? 0) + ' / ' + (p?.capacity ?? localCapacity) + ' J',
        (p?.cells ?? 0) + '/' + maxCells,
      ) +
      '<section class="wa-branch">' +
      (!n
        ? '按 I 放置卫浴'
        : n.missing
          ? n.missing + '未接通'
          : f.kind === 'wc'
            ? '回用灰水 200 mL'
            : '冷端 ' + tempText(n.inlet) + '　预计出水 ' + tempText(n.mixed)) +
      '</section>';
    return finish(html, message, tips[i]);
  }
  workshop(h: HomesteadState, s: StudioHouse, dx: number, press: boolean) {
    const i = (this.index = (this.index + dx + 5) % 5);
    const types: Machine[] = ['solar', 'wind', 'collector'];
    let message = '';
    if (press) {
      if (!i) this.unit = (this.unit + 1) % this.list(s).length;
      else if (i === 1) message = repairRoof(h, s, this.unit);
      else {
        const len = this.list(s).length;
        message = craftRoof(h, s, types[i - 2]);
        if (this.list(s).length > len) this.unit = len;
      }
    }
    const list = this.list(s),
      u = list[this.unit];
    let html =
      header(
        '屋顶工坊　' + list.length + '/12',
        '含柜存 · 木 ' +
          (h.cargo.wood + (h.locker?.wood ?? 0)) +
          ' 铁 ' +
          (h.cargo.metal + (h.locker?.metal ?? 0)),
      ) +
      row(!i, '切换设备', machineName[u.kind] + ' ' + (this.unit + 1), u.at ? '已安装' : '收起') +
      row(i === 1, '检修维护', '铁件 ×1', health(u) + '%');
    types.forEach((k, j) => {
      const n = h.roofStock?.filter((v) => v.kind === k).length ?? 0;
      html += row(
        i === j + 2,
        machineName[k],
        n ? '回收库存 ×' + n : '木料 ' + price[k].wood + ' · 铁件 ' + price[k].metal,
        n ? '取回' : '制作',
      );
    });
    return finish(
      html,
      message,
      i === 4 ? '第 14 页摆放 · 第 16 页开启集热' : '第 14 页摆放 · 雨中加速磨损 · 耐久耗尽停机',
    );
  }
}
