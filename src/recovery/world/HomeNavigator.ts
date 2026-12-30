import {archive} from '../../core/Playtest';
export const homePages = [
  '门窗与集水',
  '排水与家具养护',
  '地漏与通风',
  '家具防潮改造',
  '自由铺管',
  '住宅配电',
  '房间环境',
  '自由布线',
  '本宅能源',
  '供水卫浴',
  '温控与隔热',
  '卫浴接管',
  '冷热水与加热',
  '屋顶布置',
  '制作与维护',
  '水压与储能',
  '多点用水',
  '回水与调度',
  '管网检修',
  '住宅自动化',
  '全屋能源中心',
  '逻辑编辑器',
  '分区管网',
  '区域水电互联',
];
import { outlets } from '../sim/branchService';
import { readCell } from '../sim/floorWater';
import { branchKey } from '../sim/supplyPlan';
import { furniture, type StudioHouse } from '../sim/studio';
import { meter } from '../sim/homePower';
import { heaterStatus, cistern } from '../sim/domestic';
import { floorTotal } from '../sim/floorWater';
import type { Rule } from '../sim/homeRules';
const groups = ['常用', '建造装修', '生活', '水电', '故障'];
export const sections = [
  [0, 1, 5, 20, 21, 22],
  [3, 4, 7, 11, 13, 14],
  [0, 1, 2, 6, 9, 10, 12, 16],
  [5, 8, 15, 17, 19, 20, 21, 23],
  [18, 22],
];
type Target = { page: number; row: number; site?: number; label: string };
export function alarms(s: StudioHouse): Target[] {
  const r = s.rain,
    items: Target[] = [];
  if (r?.service) {
    const ports = outlets(s);
    for (const [key, q] of Object.entries(r.service.sites)) {
      if (!q.fault && !q.closed) continue;
      const site = ports.indexOf(key),
        p = readCell(s.design, key);
      if (site < 0 || !p) continue;
      const f = s.items.find((v) => branchKey(s, v) === key);
      const repair = q.fault && (q.delay === 3 || q.closed);
      items.push({
        page: 22,
        row: repair ? 2 : 1,
        site,
        label:
          p.level +
          1 +
          'F ' +
          (f ? furniture[f.kind].name : '接口') +
          ' · ' +
          (q.fault === 1 ? '漏水' : q.fault === 2 ? '堵塞' : '待开阀') +
          '　' +
          p.x +
          ' / ' +
          p.z,
      });
    }
  }
  const g = r?.guard;
  if (g?.fault || g?.closed)
    items.push({
      page: 18,
      row: g.fault && (g.closed || g.delay === 3) ? 2 : 1,
      label: '供水主管 · ' + (g.fault === 1 ? '漏水' : g.fault === 2 ? '堵塞' : '待开阀'),
    });
  if (r?.plant?.trip || r?.board?.main === false)
    items.push({ page: 5, row: 0, label: r.plant?.trip ? '住宅跳闸 · 复位' : '总闸断开' });
  return items.sort((a, b) => Number(a.label.includes('待开阀')) - Number(b.label.includes('待开阀')));
}
export function execution(s: StudioHouse, a: Rule) {
  if (!a.enabled) return '手动控制';
  if (!a.active) return a.circuit?.wait ? '条件保持中' : '等待条件';
  const r = s.rain!,
    m = meter(s),
    k = a.output;
  const moved = k === 'vent' || k === 'cool' ? 0 : (m?.flowMl?.[k] ?? 0);
  const rate = moved ? moved + ' mL / 步' : '';
  if (k === 'irrigate') return rate || (r.tankMl < 5 ? '原水不足' : '等待农田按需取水');
  const line = { filter: 4, heat: 6, vent: 2, drain: 3, loop: 8, cool: 5 }[k],
    paid = m?.paid[line] ?? 0;
  if (paid) return '实际供电 ' + paid + ' W' + (rate ? ' · ' + rate : '');
  if (r.plant?.trip) return '已跳闸 · 住宅配电';
  if (r.board && (!r.board.main || (line < 4 && !(r.board.mask & (1 << line))))) return '回路断开 · 住宅配电';
  if (m && m.deferred & (1 << line)) return '储能保护 · 调度暂缓';
  if (m?.demand[line]) return '供电不足';
  if (k === 'drain' && !floorTotal(r)) return '地面已干';
  if (k === 'filter' && r.bath?.clean === cistern) return '净水已满';
  if (k === 'filter' && !r.tankMl) return '原水不足';
  if (k === 'heat') return heaterStatus(s);
  return '本步无负载';
}
const button = (code: string, text: string, active = false) =>
  '<button type="button" tabindex="-1" data-nav="' +
  code +
  '"' +
  (active ? ' aria-pressed="true"' : '') +
  '>' +
  text +
  '</button>';
const pref = 'wildark.home.star.v1';
export class HomeNavigator {
  readonly node = document.createElement('nav');
  private group = -1;
  private cursor = 0;
  private stars = new Set<number>();
  private pending = '';
  private last = '';
  reset() {
    this.group = -1;
    this.pending = '';
    this.cursor = 0;
  }
  bind() {
    this.node.className = 'wa-home-nav';
    this.node.hidden = true;
    try {
      const saved = JSON.parse(archive().getItem(pref) ?? '[]');
      if (Array.isArray(saved))
        this.stars = new Set(saved.filter((i) => Number.isInteger(i) && i >= 0 && i < 24));
    } catch {}
    this.node.addEventListener('click', (e) => {
      const cmd = (e.target as HTMLElement).closest('button')?.dataset.nav;
      if (cmd) this.queue(cmd);
    });
    window.addEventListener(
      'keydown',
      (e) => {
        if (
          this.node.hidden ||
          !this.node.getClientRects().length ||
          document.querySelector('dialog[open]') ||
          e.ctrlKey ||
          e.metaKey ||
          e.altKey
        )
          return;
        const keys: Record<string, string> = { Backquote: 'menu', Backslash: 'star', Enter: 'alarm' };
        if (this.group >= 0)
          Object.assign(keys, {
            ArrowLeft: 'left',
            ArrowRight: 'right',
            ArrowUp: 'before',
            ArrowDown: 'after',
            Enter: 'pick',
            KeyF: e.shiftKey ? 'menu' : 'pick',
          });
        const cmd = keys[e.code];
        if (!cmd) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) this.queue(cmd);
      },
      true,
    );
  }
  queue(cmd: string) {
    this.pending = cmd;
  }
  private list() {
    return this.group === 0 ? [...new Set([...this.stars, ...sections[0]])] : sections[this.group];
  }
  take(s: StudioHouse, page: number): string | Target {
    const cmd = this.pending;
    this.pending = '';
    if (!cmd) return '';
    if (cmd==='locateWater' || cmd==='locateLeak') {
      this.group=-1;
      if (cmd==='locateWater') {
        const link=s.rain?.link;
        return {page:23,row:link?.water===2 && !link.industrial ? 2 : 1,label:'屋檐供水'};
      }
      const shower = s.items.find(i=>i.kind==='shower' && i.level===1);
      const key = shower && branchKey(s, shower);
      const site = key ? outlets(s).indexOf(key) : -1;
      const list=alarms(s);
      return list.find(t=>t.page===22 && t.site===site) ?? list.find(t=>t.page===18)
        ?? {page:22,row:0,site:Math.max(0,site),label:'分区管网'};
    }
    if (cmd === 'star') {
      if (this.stars.has(page)) this.stars.delete(page);
      else this.stars.add(page);
      try {
        archive().setItem(pref, JSON.stringify([...this.stars]));
      } catch {}
      this.cursor = 0;
    } else if (cmd === 'menu' || cmd.startsWith('tab')) {
      const n = cmd === 'menu' ? 0 : Number(cmd.slice(3));
      this.group = this.group === n || (cmd === 'menu' && this.group >= 0) ? -1 : n;
      this.cursor = 0;
    } else if (cmd === 'left' || cmd === 'right') {
      this.group = (this.group + (cmd === 'left' ? 4 : 1)) % 5;
      this.cursor = 0;
    } else if (cmd === 'before' || cmd === 'after') {
      const n = this.list().length;
      this.cursor = (this.cursor + (cmd === 'before' ? n - 1 : 1)) % n;
    } else if (cmd.startsWith('alarm')) {
      const target = alarms(s)[Number(cmd.slice(5)) || 0];
      if (target) {
        this.group = -1;
        return target;
      }
    } else if (cmd === 'pick' || cmd.startsWith('go')) {
      const next = cmd === 'pick' ? this.list()[this.cursor] : Number(cmd.slice(2));
      this.group = -1;
      return { page: next, row: 0, label: homePages[next] };
    } else {
      this.group = -1;
      return cmd;
    }
    return '';
  }
  render(s: StudioHouse, page: number, drawing: boolean) {
    this.node.hidden = false;
    const faults = alarms(s);
    let html =
      '<section>' +
      groups.map((label, i) => button('tab' + i, label, this.group === i)).join('') +
      button('star', this.stars.has(page) ? '★' : '☆', this.stars.has(page)) +
      '</section>';
    if (faults.length)
      html +=
        '<aside>' +
        faults.map((x, i) => button('alarm' + i, '!　' + x.label + (i ? '　定位' : '　↵ 定位'))).join('') +
        '</aside>';
    if (this.group >= 0) {
      html +=
        '<article>' +
        this.list()
          .map((p, i) =>
            button(
              'go' + p,
              (this.stars.has(p) ? '★ ' : String(p + 1).padStart(2, '0') + '　') + homePages[p],
              this.cursor === i,
            ),
          )
          .join('') +
        '</article><small>← → 分组　↑ ↓ 选择　回车打开　反引号返回</small>';
    } else
      html +=
        '<section>' +
        button('prev', '←') +
        button('next', '→') +
        button('use', drawing ? '铺设' : '执行 F') +
        button('close', drawing ? '换工具' : '收起') +
        '</section><small>反引号 ` 目录　　\\ 收藏　　Shift F 收起</small>';
    if (this.last !== html) {
      this.node.innerHTML = this.last = html;
      this.node.querySelector?.('article [aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
    }
  }
}
