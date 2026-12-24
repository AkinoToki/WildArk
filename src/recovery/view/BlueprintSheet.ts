import { entrances, entryFrame, rectangle, wallParts, type Point } from '../sim/floorPlan';
import { panes, paneEnds } from '../sim/openings';
import { furniture, templates, enclosed } from '../sim/studio';
import { hasStairs, stairPath } from '../sim/studioStairs';
import { atriums, decks, type Opening } from '../sim/upperPlan';
import { furnitureDegrees } from '../sim/furniturePose';
import type { HomesteadState } from '../sim/homestead';
import type { Draft } from './StudioDraft';
import { blueprintTerms, blueprintVariant, readBlueprint, writeBlueprint, schemes, type Finish } from './Blueprint';

// Only called on a validated, whitelisted draft. SVG uses numeric coordinates,
// never user-supplied labels or markup.
export function blueprintDrawing({ design: d, items }: Draft, level: number) {
  const xy = (p: Point) => p.x + ',' + p.z;
  const line = (a: Point, b: Point, color: string, width: number) =>
    `<path d="M${xy(a)}L${xy(b)}" stroke="${color}" stroke-width="${width}"/>`;
  const rect = ({ x, z, w, d }: Opening, color: string, angle = 0) =>
    `<rect x="${x-w/2}" y="${z-d/2}" width="${w}" height="${d}" fill="${color}" transform="rotate(${-angle} ${x} ${z})" rx=".07"/>`;
  const padding = level ? 4 : 1.2;
  const w = d.width + padding, h = d.depth + padding;
  const accent = ['#7bdec0', '#ffa58a', '#98bafa', '#f5ce7e'][d.palette];
  let svg = `<svg role="img" aria-label="${level+1} 层平面图" viewBox="${-w/2} ${-h/2} ${w} ${h}">`;
  if (enclosed(d)) {
    const loop = (level && d.upperOutline) || d.outline || rectangle(d);
    svg += `<polygon points="${loop.map(xy).join(' ')}" stroke="${accent}" stroke-width=".09" fill="${accent}" fill-opacity=".14"/>`;
    if (level) {
      for (const box of decks(d)) svg += rect(box, '#568680');
      for (const box of atriums(d)) svg += rect(box, '#0c1d23');
    } else {
      for (const site of entrances(d)) {
        const gate = entryFrame(site);
        svg += line(gate.point(-.7, 0), gate.point(.7, 0), '#ffda62', .19);
      }
    }
    for (const p of panes(d)) if (p.level === level) svg += line(...paneEnds(d, p), '#f1ffff', .115);
    for (const wall of d.dividers ?? [])
      if (wall.level === level) for (const [a,b] of wallParts(wall)) svg += line(a, b, accent, .09);
    for (const f of items.filter(v => v.level === level).sort((a,b) => Number(b.kind==='rug') - Number(a.kind==='rug')))
      svg += rect({ ...f, ...furniture[f.kind] }, f.kind === 'rug' ? '#44615e' : accent, furnitureDegrees(f));
    if (hasStairs(d))
      svg += `<polyline points="${stairPath(d).map(xy).join(' ')}" fill="none" stroke="#ffe698" stroke-width=".7" stroke-dasharray=".16 .07"/>`;
  } else {
    const marks = (d.path ?? [0, d.bend, 0]);
    const points = marks.map((z,i) => xy({ x: d.width*(i/(marks.length-1)-.5), z }));
    svg += `<polyline points="${points.join(' ')}" fill="none" stroke="${accent}" stroke-width=".23"/>`;
  }
  return svg + '</svg>';
}

const trigger = (name: string, text: string) =>
  `<button type="button" data-sheet="${name}">${text}</button>`;
export const blueprintPanel = `
  <section class="st-print" role="dialog" aria-label="分享与变体">
    <div class="st-print-report"></div>
    <div class="st-print-actions st-row">
      ${trigger('mirror','⇄ 左右镜像')}${trigger('-1','原装')}${schemes.map((v,i)=>trigger(String(i),v.name)).join('')}
    </div>
    <div class="st-print-actions st-row">
      ${trigger('load','打开文件')}${trigger('save','下载 JSON')}${trigger('copy','复制图纸')}
    </div>
    <input type="file" hidden accept=".json,application/json" aria-label="读取住宅图纸">
    <textarea aria-label="建筑图纸内容" placeholder="在此粘贴 wildark.home.1 图纸" spellcheck="false" maxlength="65536"></textarea>
    <small role="status"></small>
    <div class="st-row">
      <button type="button" data-st="select">全选图纸</button>
      <button type="button" data-st="import" aria-pressed="true">载入预演</button>
    </div>
  </section>`;

export class BlueprintSheet {
  private base?: Draft;
  private variant?: Draft;
  private mirror = false;
  private finish: Finish = -1;
  private level = 0;
  private revision = 0;
  private readonly text: HTMLTextAreaElement;
  private readonly file: HTMLInputElement;
  private readonly status: HTMLElement;
  private get report() { return this.node.querySelector<HTMLElement>('.st-print-report')!; }

  constructor(private node: HTMLElement, draft: Draft, private h: HomesteadState) {
    this.text = node.querySelector('textarea')!;
    this.file = node.querySelector('input')!;
    this.status = node.querySelector<HTMLElement>('[role=status]')!;
    this.text.addEventListener('input', () => this.load(this.text.value, false));
    this.file.addEventListener('change', () => this.openFile());
    node.addEventListener('click', event => {
      const key = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-sheet]')?.dataset.sheet;
      if (key) this.action(key);
    });
    this.load(writeBlueprint(draft), true);
  }

  private load(raw: string, replace: boolean) {
    this.revision++;
    this.base = this.variant = readBlueprint(raw);
    this.finish = -1;
    this.mirror = false;
    this.level = 0;
    if (replace) this.text.value = this.variant ? writeBlueprint(this.variant) : '';
    this.render();
  }

  private render() {
    const draft = this.variant;
    this.node.querySelector<HTMLButtonElement>('[data-st=import]')!.disabled = !draft;
    for (const b of this.node.querySelectorAll<HTMLButtonElement>('[data-sheet]')) {
      const key = b.dataset.sheet!;
      b.disabled = !draft && key !== 'load';
      if (key === 'mirror' || Number.isInteger(Number(key))) {
        b.setAttribute('aria-pressed', String(key === 'mirror' ? this.mirror : this.finish === Number(key)));
        if (key === 'mirror' && draft && !enclosed(draft.design) && !draft.design.path) b.disabled = true;
      }
    }
    if (!draft) {
      this.report.textContent = '等待有效建筑图纸';
      this.status.textContent = '请检查文件格式、家具与通路。仅支持建筑图纸，无法载入整份世界存档。';
      return;
    }
    const d = draft.design, { materials, notices } = blueprintTerms(this.h, draft);
    this.report.innerHTML = blueprintDrawing(draft, this.level) +
      `<div><small>WILDARK　/　${d.width} × ${d.depth} m</small>
       <b>${templates[d.kind]}　${this.level + 1}F / ${d.floors}F · ${draft.items.length} 件</b>
       <span>${materials}</span><em>${notices.join('　') || '材料已备齐'}</em>
       ${d.floors === 2 ? trigger('level', this.level ? '查看一层' : '查看二层') : ''}</div>`;
    this.status.textContent = '仅分享设计和陈设。预演可撤销，确认建造时按本世界用料。';
  }

  private async openFile() {
    const file = this.file.files?.[0];
    this.file.value = '';
    if (!file) return;
    // Disconnect the previous preview while the browser reads this file.
    // A subsequent paste or file selection supersedes the outstanding read.
    this.load('', true);
    this.status.textContent = '正在读取本地图纸…';
    const id = this.revision;
    const current = () => this.node.isConnected && id === this.revision;
    if (file.size > 262144) {
      this.status.textContent = '文件过大。请选择 65536 字符以内的图纸。';
      return;
    }
    try {
      const text = await file.text();
      if (current()) this.load(text, true);
    } catch {
      if (current()) this.load('', true);
    }
  }

  private async action(key: string) {
    if (key === 'load') return this.file.click();
    if (!this.base || !this.variant) return;
    const doc = this.variant;
    const raw = key === 'save' || key === 'copy' ? writeBlueprint(doc) : '';
    if ((key === 'save' || key === 'copy') && !raw) return;
    if (key === 'level') {
      this.level = 1 - this.level;
      this.render();
    } else if (key === 'save') {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
      a.download = 'WildArk-' + doc.design.kind + '-' + doc.design.seed + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } else if (key === 'copy') {
      const id = this.revision;
      this.text.value = raw;
      try {
        await navigator.clipboard.writeText(raw);
        if (id === this.revision) this.status.textContent = '图纸已复制，可粘贴至另一座工坊。';
      } catch {
        if (id !== this.revision || !this.node.isConnected) return;
        this.text.select();
        this.status.textContent = '已全选。请按 Ctrl / ⌘ + C 复制，或下载 JSON。';
      }
    } else {
      if (!['mirror','-1','0','1'].includes(key)) return;
      const mirror = key === 'mirror' ? !this.mirror : this.mirror;
      const finish = key === 'mirror' ? this.finish : Number(key) as Finish;
      const variant = blueprintVariant(this.base, mirror, finish);
      if (!variant) {
        this.status.textContent = '镜像后无法保留全部门窗、挂件或通路，已保留原图。可微调墙位后再试。';
        return;
      }
      this.revision++;
      this.mirror = mirror;
      this.finish = finish;
      this.variant = variant;
      this.text.value = writeBlueprint(variant);
      this.render();
    }
  }

  preview() { return this.variant; }
}
