import {execution} from './HomeNavigator';
import type { StudioHouse } from '../sim/studio';
import type { HomesteadState } from '../sim/homestead';
import type { RecoverySnapshot } from '../sim/types';
import { readCell } from '../sim/floorWater';
import { branchAction, cleanSection, flowing, outlets, stages } from '../sim/branchService';
import { branchKey } from '../sim/supplyPlan';
import { cycleLink, policies } from '../sim/intertie';
import { isolated } from '../sim/pipeGuard';
import {
  blankCircuit,
  defaults,
  delays,
  editCircuit,
  editRule,
  gates,
  logic,
  outputs,
  readSensor,
  sensors,
} from '../sim/homeRules';
import { supplyMap } from './InstallationPages';
import { header, finish } from './UtilityPages';
import { row } from './HouseUtilities';
const cyan = '#71e7d3',
  gold = '#ffd063',
  off = '#72909a';
function wire(path: string, live: boolean) {
  return (
    '<path fill="none" d="' +
    path +
    '" stroke="' +
    (live ? cyan : '#567078') +
    '" stroke-width="2" ' +
    (live ? '' : 'stroke-dasharray="3 3"') +
    '/>'
  );
}
function node(x: number, y: number, w: number, title: string, sub: string, live: boolean, selected: boolean) {
  const ink = selected ? gold : live ? cyan : off;
  return (
    '<g transform="translate(' +
    x +
    ' ' +
    y +
    ')"><rect width="' +
    w +
    '" height="44" rx="3" fill="' +
    (selected ? '#403b23' : live ? '#134640' : '#182f3b') +
    '" stroke="' +
    ink +
    '"/><text x="7" y="17" fill="' +
    (selected ? gold : '#edfcff') +
    '">' +
    title +
    '</text><text x="7" y="34" fill="' +
    ink +
    '">' +
    sub +
    '</text><circle cx="' +
    (w - 7) +
    '" cy="7" r="2.3" fill="' +
    ink +
    '"/></g>'
  );
}
const diagram = (height: number, content: string) =>
  '<svg class="wa-circuit" viewBox="0 0 310 ' + height + '">' + content + '</svg>';
export class NetworkPages {
  slot = 0;
  site = 0;
  logic(s: StudioHouse, i: number, press: boolean) {
    let message = '';
    if (press) {
      if (!i) this.slot = (this.slot + 1) % 5;
      else if (i === 1 || i === 2 || i === 3 || i === 8)
        message = editRule(
          s,
          this.slot,
          i === 1 ? 'enabled' : i === 2 ? 'sensor' : i === 3 ? 'threshold' : 'output',
        );
      else message = editCircuit(s, this.slot, (['sensor', 'threshold', 'gate', 'delay'] as const)[i - 4]);
    }
    const a = (s.rain?.rules?.slots ?? defaults())[this.slot],
      c = a.circuit ?? blankCircuit(),
      b = c.gate !== 0 && c.gate !== 5;
    const contact = (v: typeof a | typeof c) => {
      const d = sensors[v.sensor];
      return (v.sensor === 7 ? '前 ' : d.low ? '≤ ' : '≥ ') + d.values[v.threshold] + d.unit;
    };
    const input = (v: typeof a | typeof c) => readSensor(s, v.sensor) + sensors[v.sensor].unit;
    const first = a.circuit ? c.a : a.active,
      second = b && c.b,
      pass = a.enabled && logic(c.gate, first, second);
    const names = [
      '选择规则',
      '规则开关',
      '输入 A',
      '阈值 A',
      '输入 B',
      '阈值 B',
      '连接方式',
      '持续延时',
      '输出端',
    ];
    const values = [
      '槽位 0' + (this.slot + 1),
      a.enabled ? '运行中' : '暂停',
      sensors[a.sensor].name,
      contact(a),
      sensors[c.sensor].name,
      contact(c),
      gates[c.gate],
      delays[c.delay] / 10 + ' 秒',
      outputs[a.output],
    ];
    const graph =
      wire('M109 30 H117 V60 H126', first) +
      (b ? wire('M109 98 H117 V68 H126', second) : '') +
      wire('M208 64 H221', pass) +
      node(4, 8, 105, 'A  ' + sensors[a.sensor].name, contact(a), first, i === 2 || i === 3) +
      node(
        4,
        76,
        105,
        'B  ' + sensors[c.sensor].name,
        b ? contact(c) : '未接线',
        second,
        i === 4 || i === 5,
      ) +
      node(
        126,
        42,
        82,
        gates[c.gate],
        delays[c.delay] ? c.wait / 10 + ' / ' + delays[c.delay] / 10 + ' s' : '即时',
        pass,
        i === 6 || i === 7,
      ) +
      node(221, 42, 85, outputs[a.output], a.active ? '已触发' : '待命', a.active, i === 8) +
      '<text x="128" y="21" fill="#a4ced8">A　' +
      input(a) +
      '</text><text x="128" y="112" fill="#a4ced8">B　' +
      input(c) +
      '</text>';
    return finish(
      header(
        '规则 0' + (this.slot + 1) + ' / 05　' + (a.enabled ? '运行' : '暂停'),
        '触发 ' + a.starts + ' 次',
      ) +
        diagram(128, graph) +
        row(true, names[i], values[i], i === 1 ? (a.enabled ? '暂停' : '启用') : '切换')+'<section class="wa-branch">'+outputs[a.output]+' · '+execution(s,a)+'</section>',
      message,
      a.enabled
        ? '蓝绿线已导通 · 暂停后可编辑'
        : i === 6
          ? '与 / 或 / 异或 / A 且非 B / 非 A'
          : i === 7
            ? '条件中断会重置延时'
            : '← → 选节点或阈值 · F 修改并保存',
    );
  }
  branch(s: StudioHouse, i: number, press: boolean) {
    const keys = outlets(s);
    if (!keys.length)
      return finish(
        header('支路巡检', '无接口') + row(true, '接管', '第 12 页', '—'),
        '',
        '先接通洗手台、淋浴或热水器',
      );
    if (press && !i) this.site++;
    this.site %= keys.length;
    const k = keys[this.site],
      pt = readCell(s.design, k)!;
    const msg =
      press && i ? branchAction(s, k, (['valve', 'repair', 'auto', 'leak', 'clog'] as const)[i - 1]) : '';
    const service = s.rain?.service,
      q = service?.sites[k] ?? cleanSection();
    const cut = q.closed || q.delay === 3;
    const status =
      q.fault === 1
        ? cut
          ? '漏点隔离'
          : '泄漏'
        : q.fault === 2
          ? '滤网堵塞'
          : cut
            ? '手动关阀 · 需复开'
            : isolated(s) || !flowing(s, k)
              ? '未通水'
              : '通水';
    let map = supplyMap(s, pt.level, 'cold');
    for (const key of keys) {
      const p = readCell(s.design, key)!;
      if (p.level !== pt.level) continue;
      const local = service?.sites[key];
      map +=
        '<circle cx="' +
        20 * p.x +
        '" cy="' +
        20 * p.z +
        '" r="' +
        (key === k ? 10 : 6) +
        '" fill="none" stroke="' +
        (local?.fault ? '#ff775f' : key === k ? gold : cyan) +
        '" stroke-width="2"/>';
      if (key === k)
        map += '<path d="M' + (20 * p.x - 4) + ' ' + (20 * p.z - 16) + 'h8l-4 5Z" fill="' + gold + '"/>';
    }
    const fixtures = s.items.filter((f) => branchKey(s, f) === k).length;
    const labels = ['选择接口', '分区阀门', '精细检修', '支路自检', '泄漏演练', '堵塞演练'];
    const options = [
      this.site + 1 + ' / ' + keys.length,
      cut ? '已隔离' : '正常开启',
      q.work >= 10 && q.work < 20 && q.fault === 2 ? '清理滤网' : stages[Math.floor(q.work / 10)],
      service?.auto ? '自动' : '手动',
      '实水 15 mL',
      '压降 32 kPa',
    ];
    const alarm = Object.keys(service?.sites ?? {})
      .filter((x) => service!.sites[x].fault)
      .map((x) => {
        const p = readCell(s.design, x)!;
        return p.level + 1 + 'F ' + p.x + ',' + p.z;
      });
    const note = alarm.length
      ? '异常 ' + alarm.slice(0, 2).join(' / ')
      : '支路累计检修 ' + (service?.fixed ?? 0) + ' 次 · ' + (service?.energy ?? 0) + ' J';
    return finish(
      header(pt.level + 1 + 'F　X ' + pt.x + '　Z ' + pt.z + ' m', status + ' · ' + fixtures + ' 台') +
        map +
        '</svg>' +
        row(true, labels[i], options[i], 'F 操作') +
        '<section class="wa-branch' +
        (alarm.length ? ' wa-trip' : '') +
        '">' +
        note +
        '</section>',
      msg,
      [
        '黄标为选中接口 · 红圈为故障点',
        '只切断本接口 · 手动关阀需手动复开',
        '隔离后按 F 分步定位、修复、试压',
        '接入当前支路监测 · 自动检修 60 W',
        '实水泄漏 · 0.3 秒后局部断水',
        '堵塞仅影响本接口',
      ][i],
    );
  }
  grid(h: HomesteadState, s: StudioHouse, state: RecoverySnapshot | undefined, i: number, press: boolean) {
    const msg = press ? cycleLink(s, (['power', 'water', 'industrial'] as const)[i]) : '';
    const r = s.rain,
      l = r?.link,
      p = r?.plant,
      f = state?.factory,
      g = f?.intertie;
    const count =
      h.studios?.filter((v) => v !== s && v.rain?.link && (v.rain.link.power || v.rain.link.water)).length ??
      0;
    const online = !!f?.unlocked && !!f.machines.length;
    const draw = diagram(
      55,
      wire('M87 27H111', !!count && !!l && (!!l.water || !!l.power)) +
        wire('M199 27H223', !!l?.industrial && online) +
        node(3, 5, 84, '邻宅 ' + count + ' 栋', '共享网络', !!count, false) +
        node(111, 5, 88, '本宅 #' + s.id, (p?.charge ?? 0) + ' J', !!l, false) +
        node(
          223,
          5,
          84,
          '工业区',
          online ? f!.allocatedW / 1000 + ' kW' : '未投产',
          online && !!l?.industrial,
          false,
        ),
    );
    return finish(
      header(
        '区域互联',
        isolated(s)
          ? '水路隔离'
          : p?.trip || r?.board?.main === false
            ? '电路断开'
            : '原水 ' + (r?.tankMl ?? 0) + ' mL',
      ) +
        draw +
        row(!i, '电力', policies[l?.power ?? 0], '切换') +
        row(i === 1, '屋檐原水', policies[l?.water ?? 0], '切换') +
        row(i === 2, '工业接口', l?.industrial ? '已接入' : '已断开', '开关') +
        '<section class="wa-branch">本宅收 / 送　' +
        (l?.inJ ?? 0) +
        ' / ' +
        (l?.outJ ?? 0) +
        ' J<br>原水收 / 送　' +
        (l?.inMl ?? 0) +
        ' / ' +
        (l?.outMl ?? 0) +
        ' mL</section>' +
        '<section class="wa-branch">工厂受援 ' +
        (g?.boostW ?? 0) +
        ' W　回供 ' +
        (g?.feedW ?? 0) +
        ' W<br>洗矿累计接收 ' +
        (g?.inMl ?? 0) +
        ' mL</section>'+(online&&l?.industrial?'<section>产线 · '+f!.diagnosis.message.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</section>':''),
      msg,
      [
        '互济 ≤30% 收、≥70% 送 · 最少保留 20%',
        '每步 100 mL · 保留 1 L · 住宅优先',
        '先设置收送方向 · 工业余电与洗矿补水',
      ][i],
    );
  }
}
