import {execution} from './HomeNavigator';
import type { StudioHouse } from '../sim/studio';
import { floorTotal } from '../sim/floorWater';
import { fault, faults, isolated, monitor, servicePipe, valve } from '../sim/pipeGuard';
import { defaults, editRule, outputs, readSensor, sensors } from '../sim/homeRules';
import { loads, meter, cycleDispatch, profiles } from '../sim/homePower';
import { summary, type Period } from '../sim/energyHistory';
import { row } from './HouseUtilities';
import { header, finish } from './UtilityPages';

const note = (msg: string, alarm = false) =>
  '<section class="wa-branch' + (alarm ? ' wa-trip' : '') + '">' + msg + '</section>';
const bar = (x: number) => '<b class="wa-gauge"><i style="width:' + Math.min(100, x) + '%"></i></b>';
function graph(log: Period[], water: boolean) {
  const data = log.map((a) =>
    water
      ? [a.water, a.lost]
      : [Math.round(((a.sun + a.wind) * 10) / a.ticks), Math.round((a.used * 10) / a.ticks)],
  );
  const scale = Math.max(1, ...data.flat());
  return (
    '<svg class="wa-trend" viewBox="0 0 300 59" role="img" aria-label="' +
    (water ? '洗浴与漏损' : '发电与用电') +
    '趋势"><path d="M0 13H300 M0 32H300 M0 51H300" stroke="#a1d3df38" stroke-dasharray="3 3"/>' +
    data
      .map((pair, i) =>
        pair
          .map((n, j) => {
            const h = n ? Math.max(2, Math.round((n * 44) / scale)) : 0;
            return (
              '<rect x="' +
              (4 + 25 * (12 - data.length + i) + j * 9) +
              '" y="' +
              (51 - h) +
              '" width="7" height="' +
              h +
              '" fill="' +
              (j ? '#ffbf65' : '#60e3d2') +
              '"/>'
            );
          })
          .join(''),
      )
      .join('') +
    '</svg>'
  );
}
export class ControlPages {
  slot = 0;
  view = 0;
  update(s: StudioHouse, page: number, i: number, press: boolean) {
    if (page === 18) return this.guard(s, i, press);
    if (page === 19) return this.rules(s, i, press);
    return this.center(s, i, press);
  }
  guard(s: StudioHouse, i: number, press: boolean) {
    let msg = '';
    if (press) {
      if (i === 0) {
        const g = monitor(s);
        g.auto = !g.auto;
        msg = g.auto ? '自动检修已启用 · 80% 磨损预防维护' : '自动检修暂停 · 漏水保护常开';
      } else if (i === 1) msg = valve(s);
      else if (i === 2) msg = servicePipe(s);
      else msg = fault(s, i === 3 ? 1 : 2);
    }
    const r = s.rain,
      g = r?.guard,
      cut = isolated(s),
      damage = g?.fault ?? 0;
    const work = g?.work ?? 0;
    const power = meter(s)?.paid[9] ?? 0;
    const status = damage === 1 && cut ? '泄漏已隔离' : damage === 2 ? '堵塞 −32 kPa' : faults[damage];
    const wear = Math.floor((g?.wear ?? 0) / 1000);
    const busy = g?.auto && (damage || work || wear >= 80);
    const tips = [
      '接入监测后开始老化 · 80% 自动预防维护',
      '手动关阀后，检修完成仍需手动开启',
      '手动检修无需电力 · 泄漏时先关阀',
      '实水试漏 · 最多损失 30 mL 净水',
      '模拟滤网堵塞 · 实际降低水压',
    ];
    return finish(
      header('供水主管　' + (g ? status : '未接入监测'), '磨损 ' + wear + '%') +
        bar(wear) +
        row(
          !i,
          '自动检修',
          busy ? (power ? '作业 60 W' : '等待供电') : '60 W · 6 秒',
          g?.auto ? '启用' : '关闭',
        ) +
        row(
          i === 1,
          '供水总阀',
          g?.closed ? '手动关闭' : cut ? '保护锁定' : '机械保护',
          cut ? '断水' : '通水',
        ) +
        row(i === 2, '手动检修', '已修 ' + (g?.fixes ?? 0) + ' 次', 'F 操作') +
        row(i === 3, '漏水演练', '净水 ' + (r?.bath?.clean ?? 0) + ' mL', '试漏') +
        row(i === 4, '堵塞演练', '积水 ' + floorTotal(r) + ' mL', '试堵') +
        note('漏损 ' + (g?.lost ?? 0) + ' mL　检修耗电 ' + (g?.energy ?? 0) + ' J', !!damage) +
        (busy ? bar((work * 100) / 60) : ''),
      msg,
      tips[i],
    );
  }
  rules(s: StudioHouse, i: number, press: boolean) {
    let msg = '';
    if (press) {
      if (!i) this.slot = (this.slot + 1) % 5;
      else msg = editRule(s, this.slot, (['enabled', 'sensor', 'threshold', 'output'] as const)[i - 1]);
    }
    const slots = s.rain?.rules?.slots ?? defaults(),
      a = slots[this.slot],
      d = sensors[a.sensor],
      n = d.values[a.threshold],
      timer = a.sensor === 7;
    const active = slots.filter((b) => b.active).length;
    const release = timer
      ? '每分钟起始时段'
      : (d.low ? '升至 ' : '降至 ') + (n + (d.low ? d.band : -d.band)) + d.unit + ' 解除';
    const tips = [
      'F 切换 5 条独立规则',
      '启用后接管设备 · 暂停恢复手动设置',
      '停用后可改传感器 · 温湿度取最高值',
      release,
      '同一设备只允许一条启用规则',
    ];
    return finish(
      header('自动化　' + active + ' 条触发', slots.filter((b) => b.enabled).length + ' / 5 启用') +
        '<aside class="wa-slots">' +
        slots
          .map(
            (b, j) =>
              '<b class="' +
              (j === this.slot ? 'picked ' : '') +
              (b.active ? 'firing' : b.enabled ? 'armed' : '') +
              '">0' +
              (j + 1) +
              '</b>',
          )
          .join('') +
        '</aside>' +
        row(!i, '选择规则', outputs[a.output], this.slot + 1 + '/5') +
        row(
          i === 1,
          '规则开关',
          execution(s,a),
          a.enabled ? '启用' : '暂停',
        ) +
        row(i === 2, '传感器', d.name, '切换') +
        row(i === 3, '触发条件', (timer ? '前 ' : d.low ? '≤ ' : '≥ ') + n + d.unit, '调整') +
        row(i === 4, '执行设备', outputs[a.output], '切换') +
        note('读数 ' + readSensor(s, a.sensor) + d.unit + '　' + release + '　触发 ' + a.starts + ' 次'),
      msg,
      tips[i],
    );
  }
  center(s: StudioHouse, i: number, press: boolean) {
    let msg = '';
    if (press) {
      if (!i) this.view = (this.view + 1) % 3;
      else msg = cycleDispatch(s, i === 1 ? 'mode' : 'reserve');
    }
    const r = s.rain,
      p = r?.plant,
      m = meter(s),
      policy = r?.board?.dispatch,
      log = r?.history ?? [],
      a = summary(log);
    const charge = p ? Math.floor((100 * p.charge) / p.capacity) : 0;
    const generation = (m?.solar ?? 0) + (m?.wind ?? 0);
    const self = a.used ? Math.round((100 * (a.used - a.grid)) / a.used) + '%' : '—';
    let body =
      header('发电 ' + generation + ' W　负载 ' + (m?.draw ?? 0) + ' W', '储能 ' + charge + '%') +
      bar(charge) +
      row(!i, '查看', ['电力趋势', '分项耗电', '用水趋势'][this.view], this.view + 1 + '/3') +
      row(i === 1, '能源调度', profiles[policy?.mode ?? 0], '切换') +
      row(i === 2, '保留电量', (policy?.reserve ?? 20) + '%', '调整');
    if (this.view === 1) {
      const ranks = a.lines
        .map((j, k) => ({ j, k }))
        .filter((v) => v.j)
        .sort((x, y) => y.j - x.j);
      body +=
        '<aside class="wa-ranks">' +
        ranks.map(({ j, k }) => '<span>' + loads[k] + '<strong>' + j + ' J</strong></span>').join('') +
        '</aside>' +
        note('总用电 ' + a.used + ' J　暂缓 ' + a.shed / 10 + ' 秒');
    } else {
      const water = this.view === 2;
      body +=
        '<aside class="wa-legend"><b>' +
        (water ? '洗浴 ' + a.water + ' mL' : '发电 ' + (a.sun + a.wind) + ' J') +
        '</b><b>' +
        (water ? '漏损 ' + a.lost + ' mL' : '用电 ' + a.used + ' J') +
        '</b><span>近 ' +
        a.ticks / 10 +
        ' 秒</span></aside>' +
        graph(log, water) +
        note(
          water
            ? '净水 ' +
                (r?.bath?.clean ?? 0) +
                '　热水 ' +
                (r?.bath?.boiler?.hot ?? 0) +
                '　灰水 ' +
                (r?.bath?.grey ?? 0) +
                ' mL'
            : '峰值 ' + a.peak + ' W　外供 ' + a.grid + ' J　自给 ' + self,
        );
    }
    const alert = isolated(s)
      ? '供水已隔离 · 第 19 页检修'
      : r?.guard?.fault
        ? '主管异常 · 第 19 页诊断'
        : p?.trip
          ? '过载跳闸 · 第 9 页复位'
          : !r?.board
            ? '切换调度可接入住宅电表'
            : !r.board.main
              ? '住宅总闸已关闭'
              : '';
    return finish(
      body + (alert ? note(alert, true) : ''),
      msg,
      [
        'F 切换视图 · 每格 5 秒，最右为当前',
        '均衡保护储备 · 余电优先限制可调负载',
        '仅智能模式生效 · 详细设置见第 18 页',
      ][i],
    );
  }
}
