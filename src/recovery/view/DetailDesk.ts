import { lightControls, tuneLight } from '../sim/roomLight';
import { tones } from '../sim/surface';
import {
  hangingWalls,
  hanger,
  projectWall,
  hangingError,
  reserved,
  motifs,
  type Hanging,
  type Motif,
} from '../sim/hangings';
import { furniture, type Furnishing } from '../sim/studio';
import {
  objects,
  objectSize,
  snapObject,
  topOf,
  surfaceIssue,
  type Ornament,
  type ObjectKind,
} from '../sim/surface';
import type { Draft } from './StudioDraft';
import type { Point } from '../sim/floorPlan';

const button = (key: string, name: string, on = false) =>
  `<button data-st="fine:${key}" aria-pressed="${on}">${name}</button>`;
const keys = Object.keys(objects) as ObjectKind[];
export class DetailDesk {
  host = -1;
  selected = -1;
  kind: ObjectKind = 'books';
  turn = 0;
  section = 'top';
  lightIndex = 0;
  wallIndex = -1;
  motif: Motif = 'view';
  height = 18;
  constructor(
    private update: (draft: Draft) => void,
    private refresh: () => void,
    private warn: (s: string) => void,
  ) {}
  reset() {
    this.host = this.selected = this.wallIndex = -1;
    this.turn = 0;
  }
  controls(draft: Draft, level: number) {
    const hosts = draft.items.flatMap((f, i) => (f.level === level && topOf(f) ? [i] : []));
    if (this.host !== (hosts[0] ?? -1) && !hosts.includes(this.host)) {
      this.selected = -1;
      this.host = hosts[0] ?? -1;
    }
    const tabs = `<div class="st-row">${button('top', '台面', this.section === 'top')}${draft.design.kitPlan ? '' : button('wall', '墙面', this.section === 'wall')}${button('light', '照明', this.section === 'light')}</div>`;
    if (this.section === 'light') return tabs + this.lightPanel(draft, level);
    if (this.section === 'wall' && !draft.design.kitPlan) return tabs + this.wallPanel(draft, level);
    const host = draft.items[this.host];
    if (!host) return tabs + '<p>先在「布置」中放置茶几、制图桌、黄铜案台或餐边柜。</p>';
    const top = topOf(host)!;
    const list = host.surface ?? [];
    const active = list[this.selected];
    if (!active) this.selected = -1;
    const map = list
      .map((o, i) => {
        const { w, d } = objectSize(o);
        return `<g data-st="fine:obj${i}"><rect x="${o.u / 20 - w / 2}" y="${o.v / 20 - d / 2}" width="${w}" height="${d}" rx=".026" fill="${objects[o.kind].color}" stroke="${i === this.selected ? '#fff735' : '#234240'}" stroke-width=".014"/><text text-anchor="middle" x="${o.u / 20}" y="${o.v / 20 + 0.025}" fill="white" font-size=".073">${objects[o.kind].name}</text></g>`;
      })
      .join('');
    const depth = top.depth;
    return (
      tabs +
      `<div class="st-row"><b>选择台面</b><small>${list.length} / 8 件</small></div>
  <div class="st-uses">${hosts.map((i) => button('host' + i, furniture[draft.items[i].kind].name + ' ' + (i + 1), i === this.host)).join('')}</div>
  <div class="st-uses">${keys.map((k) => button('new' + k, objects[k].name, !active && this.kind === k)).join('')}${button('turn', '转 90°')}</div>
  <svg class="st-fine-map" data-surface viewBox="-.75 ${-depth / 2} 1.5 ${depth}" aria-label="台面摆件位置"><defs><pattern id="fine-grid" width=".05" height=".05" patternUnits="userSpaceOnUse"><path d="M0 .05V0H.05" fill="none" stroke="#997249" stroke-width=".003"/></pattern></defs>
  <rect x="-.75" y="${-depth / 2}" width="1.5" height="${depth}" fill="url(#fine-grid)"/>
  <path d="M-.75 0H.75M0 ${-depth / 2}V${depth / 2}" stroke="#926740" stroke-width=".007" stroke-dasharray=".03 .02"/>${map}</svg>
  <small>${active ? '已选 ' + objects[active.kind].name + ' · 点空格移动' : objects[this.kind].name + ' · 点上图或场景中的台面放置'}　${90 * (active?.turn ?? this.turn)}°</small>
  ${active ? `<div class="st-row">${button('unpick', '取消选择')}${button('remove', '收纳')}</div>` : ''}
  <p>每格 5 cm，自动对齐中线和桌边。点摆件选中，再点空位移动。首次摆放会替换原有台面陈设。</p>
  <div class="st-row">${button('clear', '清空台面')}${button('restore', '恢复默认')}</div>`
    );
  }
  private lightPanel(draft: Draft, level: number) {
    const lamps = lightControls(draft, level);
    const scenes = draft.design.kitPlan
      ? ''
      : `<div class="st-row"><b>环境</b>${['自然', '暖暮', '月色'].map((n, i) => `<button data-st="lighting:${i}" aria-pressed="${(draft.design.lighting ?? 0) === i}">${n}</button>`).join('')}</div>`;
    if (!lamps.length) return scenes + '<p>先在台面放台灯、墙上挂壁灯，或到「布置」摆一盏阅读灯。</p>';
    if (!lamps[this.lightIndex]) this.lightIndex = 0;
    const light = lamps[this.lightIndex],
      beam = light.beam;
    return (
      scenes +
      `<div class="st-row"><b>本层灯具</b><small>${lamps.filter((l) => l.on).length} / ${lamps.length} 亮起</small></div>
   <div class="st-uses">${lamps.map((l, i) => button('lamp' + i, (l.on ? '● ' : '○ ') + l.name, i === this.lightIndex)).join('')}</div>
   <div class="st-row"><b>${light.name}</b><small>X ${light.x.toFixed(2)}　Z ${light.z.toFixed(2)}</small></div>
   <div class="st-row">${tones.map((t, i) => button('tone' + i, '<i class="st-bulb" style="background:#' + t.rgb.toString(16) + '"></i>' + t.name, beam.tone === i)).join('')}</div>
   <div class="st-row"><b>亮度</b>${['关', '微光', '标准', '明亮'].map((n, i) => button('power' + i, n, (light.on ? beam.power : 0) === i)).join('')}</div>
   <div class="st-row"><b>范围</b>${['1.65 m', '2.65 m', '3.8 m'].map((n, i) => button('range' + (i + 1), n, beam.range === i + 1)).join('')}</div>
   <p>各盏灯独立保存。挪动台面或灯具后，光照也会随位置更新。暖炉仍由炉火控制。</p>`
    );
  }
  private wallPanel(draft: Draft, level: number) {
    const d = draft.design,
      walls = hangingWalls(d, level),
      list = d.hangings ?? [];
    if (list[this.wallIndex]?.level !== level) this.wallIndex = -1;
    const current = list[this.wallIndex];
    const lines = walls
      .map((w) => {
        const line = (along: number, half: number) => {
          const a = hanger(w, { at: (along - half) * 10 }).point(0),
            b = hanger(w, { at: (along + half) * 10 }).point(0);
          return `<path d="M${a.x} ${a.z}L${b.x} ${b.z}" stroke="#99a6a0" stroke-width=".16"/>`;
        };
        return `<path d="M${w.a.x} ${w.a.z}L${w.b.x} ${w.b.z}" stroke="#006960" stroke-width=".2"/>${reserved(
          d,
          level,
          w,
        )
          .map((v) => line(v.at, v.half))
          .join('')}`;
      })
      .join('');
    const labels = list
      .map((h, i) => {
        if (h.level !== level) return '';
        const frame = hanger(
            walls.find((w) => w.edge === h.edge)!,
            h,
          ),
          p = frame.point(0.18);
        return `<g data-st="fine:pickWall${i}"><circle cx="${p.x}" cy="${p.z}" r=".25" fill="${i === this.wallIndex ? '#c85c20' : '#23516a'}"/><text x="${p.x}" y="${p.z + 0.106}" fill="white" font-size=".3" text-anchor="middle">${i + 1}</text></g>`;
      })
      .join('');
    return `<div class="st-uses">${(Object.keys(motifs) as Motif[]).map((k) => button('motif' + k, motifs[k].name, !current && this.motif === k)).join('')}</div>
   <svg class="st-fine-map" data-surface viewBox="${-d.width / 2 - 0.42} ${-d.depth / 2 - 0.42} ${d.width + 0.84} ${d.depth + 0.84}" aria-label="墙面挂饰位置">${lines}${labels}</svg>
   <small>点青色墙段挂放，灰色为门窗或保留位。点编号再点新位置可移动。</small>
   <div class="st-row"><b>${current ? motifs[current.kind].name + ' ' + (this.wallIndex + 1) : '安装高度'}</b><small>${((current?.height ?? this.height) / 10).toFixed(1)} m</small>${button('down', '−')}${button('up', '＋')}</div>
   ${current ? `<div class="st-row">${button('shiftL', '← 10 cm')}${button('shiftR', '10 cm →')}${current.edge < 0 ? button('flip', '翻面') : ''}</div><div class="st-row">${button('unwall', '取消选择')}${button('delWall', '收纳')}</div>` : ''}
   <div class="st-uses">${list.map((v, i) => (v.level === level ? button('pickWall' + i, motifs[v.kind].name + ' ' + (i + 1), this.wallIndex === i) : '')).join('')}</div>
   <p>可转动镜头查看另一侧。隔断可翻面，外墙随镜头隐藏。</p>`;
  }
  private putWall(draft: Draft, h?: Hanging) {
    const list = draft.design.hangings?.slice() ?? [];
    const i = this.wallIndex < 0 ? list.length : this.wallIndex;
    if (h) list[i] = h;
    else list.splice(i, 1);
    const design = { ...draft.design, hangings: list };
    const issue = hangingError(design);
    if (issue) return this.warn(issue);
    this.wallIndex = h ? i : -1;
    this.update({ ...draft, design });
  }
  map(draft: Draft, level: number, p: Point) {
    if (this.section === 'top') return this.place(draft, p);
    const d = draft.design;
    const old = d.hangings?.[this.wallIndex];
    let best = 0.38,
      hit: Hanging | undefined;
    for (const w of hangingWalls(d, level)) {
      const at = projectWall(w, p),
        frame = hanger(w, { at }),
        q = frame.point(0);
      const dist = Math.hypot(q.x - p.x, q.z - p.z);
      if (dist > best || at < 0 || at / 10 > frame.len) continue;
      best = dist;
      hit = { ...(old ?? { kind: this.motif, height: this.height }), level, edge: w.edge, at };
      if (w.edge >= 0) delete hit.reverse;
    }
    if (hit) return this.putWall(draft, hit);
    this.warn('请点选墙段');
  }
  private write(draft: Draft, surface?: Ornament[], selected = -1) {
    const f = { ...draft.items[this.host] };
    if (surface) f.surface = surface;
    else delete f.surface;
    const issue = surfaceIssue(f);
    if (issue) return this.warn(issue);
    this.selected = selected;
    this.update({ ...draft, items: draft.items.map((v, i) => (i === this.host ? f : v)) });
  }
  place(draft: Draft, p: Point, host = this.host) {
    const f = draft.items[host];
    if (!f || !topOf(f)) return;
    if (host !== this.host) {
      this.host = host;
      this.selected = -1;
    }
    const list = f.surface?.slice() ?? [];
    const index = this.selected < 0 ? list.length : this.selected;
    const object = list[index] ?? { kind: this.kind, u: 0, v: 0, turn: this.turn };
    list[index] = snapObject(f, object, p);
    this.write(draft, list, index);
  }
  act(arg: string, draft: Draft, level: number) {
    const host = draft.items[this.host];
    const list = host?.surface?.slice() ?? [];
    if (arg === 'top' || arg === 'wall' || arg === 'light') {
      this.section = arg;
      this.reset();
    } else if (arg.startsWith('lamp')) this.lightIndex = Number(arg.slice(4));
    else if (this.section === 'light') {
      const lamp = lightControls(draft, level)[this.lightIndex];
      const match = arg.match(/^(power|tone|range)([0-3])$/);
      if (match && lamp)
        return this.update(tuneLight(draft, level, lamp.key, { [match[1]]: Number(match[2]) }));
    } else if (arg.startsWith('motif')) {
      this.wallIndex = -1;
      this.motif = arg.slice(5) as Motif;
    } else if (arg.startsWith('pickWall')) this.wallIndex = Number(arg.slice(8));
    else if (arg === 'unwall') this.wallIndex = -1;
    else if (arg === 'delWall') return this.putWall(draft);
    else if (this.section === 'wall') {
      const old = draft.design.hangings?.[this.wallIndex];
      if (arg === 'up' || arg === 'down') {
        const height = Math.min(22, Math.max(13, (old?.height ?? this.height) + (arg === 'up' ? 1 : -1)));
        if (old) return this.putWall(draft, { ...old, height });
        this.height = height;
      }
      if (old && arg === 'flip') return this.putWall(draft, { ...old, reverse: !old.reverse });
      if (old && arg.startsWith('shift'))
        return this.putWall(draft, { ...old, at: old.at + (arg === 'shiftR' ? 1 : -1) });
    } else if (arg.startsWith('host')) {
      this.host = Number(arg.slice(4));
      this.selected = -1;
    } else if (arg.startsWith('obj')) this.selected = Number(arg.slice(3));
    else if (arg.startsWith('new')) {
      this.kind = arg.slice(3) as ObjectKind;
      this.selected = -1;
      this.turn = 0;
    } else if (arg === 'unpick') this.selected = -1;
    else if (arg === 'turn') {
      if (list[this.selected]) {
        const o = list[this.selected];
        list[this.selected] = { ...o, turn: (o.turn + 1) % 4 };
        return this.write(draft, list, this.selected);
      }
      this.turn = (this.turn + 1) % 4;
    } else if (arg === 'clear' || arg === 'restore')
      return this.write(draft, arg === 'clear' ? [] : undefined);
    else if (arg === 'remove')
      return this.write(
        draft,
        list.filter((_, i) => i !== this.selected),
      );
    this.refresh();
  }
}
