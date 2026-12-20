import { equipment, gearIds, hasGear, owned, slots, toggleGear, type GearId, type Slot } from '../sim/gear';
import {
  describe,
  shortages,
  goods,
  supplies,
  recipes,
  kinds,
  type HomesteadState,
  type Structure,
} from '../sim/homestead';
import { ITEMS, type RecoverySnapshot } from '../sim/types';
import { countInInventory } from '../sim/inventory';
import { diagram } from './Outfit';
import { loadoutArt } from './LoadoutArt';
import './loadout.css';

type Page = 'gear' | 'cargo' | 'packed' | 'service';
type Link = 'trade' | 'build' | 'house' | 'freight';
interface Card {
  id: string;
  name: string;
  art: string;
  series: string;
  summary: string;
  text: string;
  count: string;
  badge: string;
  action: string;
  detail: string;
  locked?: boolean;
  link?: Link;
  kind?: Structure;
  gear?: GearId;
}
const pages = { gear: '装备', cargo: '物资', packed: '收纳', service: '检修院' };
const notes = {
  wood: ['木料', 'TIMBER', '修剪成熟的糖枫，或向寒湖种子库派单。', '搭建地基与墙体', 'house'],
  seed: ['种子', 'SEED', '收割和修枝都能留下种子，也可以用来交换木料。', '种植花带和糖枫', 'build'],
  metal: [
    '铁件',
    'ALLOY',
    '旧城暖窗提供铁件。也能用检修院的一件铁锭换取两件。',
    '合成集水桶和风灯',
    'build',
  ],
  grain: [
    '谷物',
    'GRAIN',
    '授粉充分的农田可以双收。消耗两份谷物就能搭乘营地班车。',
    '向旧城交换铁件',
    'freight',
  ],
  ore: [
    '矿料',
    'MINERAL',
    '从逐云采样站和旧城运回来的原料，送到 07 号站洗矿场可补充支线。',
    '查看支线余量',
    'trade',
  ],
  brick: ['砖材', 'PAVER', '用木料向旧城换砖，或从压砖机收取路基砖再调拨。', '铺设一格地基', 'house'],
  water: [
    '随身水壶',
    'WATER',
    '雨天自动补水。也能靠近集水桶按 F 取水，一块田从发芽到成熟需要 1.2 L。',
    '建造凝露集水桶',
    'build',
  ],
} as const;
const artFor = (k: string) =>
  (
    ({
      feOre: 'ore',
      cuOre: 'ore',
      kit: 'metal',
      fe: 'metal',
      cu: 'metal',
      feSand: 'ore',
      feConc: 'ore',
      tailings: 'brick',
      roadBrick: 'brick',
      flowerSeedBag: 'seed',
    }) as Record<string, string>
  )[k] ?? k;
const serial = (i: number) => String(i + 1).padStart(2, '0');

export function loadoutCards(page: Page, h: HomesteadState, s: RecoverySnapshot): Card[] {
  if (page === 'gear')
    return gearIds.map((id, i) => {
      const g = equipment[id],
        equipped = hasGear(h, id),
        collected = owned(h, id),
        lack = shortages(h.cargo, g.cost);
      return {
        id,
        name: g.name,
        art: id,
        series: g.series,
        summary: g.effect,
        text: g.hint,
        gear: id,
        count: equipped ? '装备中' : collected ? '可装备' : lack ? '缺材料' : '可合成',
        badge: slots[g.slot] + '　/　' + serial(i),
        detail: collected
          ? equipped
            ? '生效中'
            : h.gear?.slots[g.slot]
              ? '替换 · ' + equipment[h.gear.slots[g.slot]!].name
              : '栏位空闲'
          : lack
            ? '还缺 ' + lack
            : describe(g.cost),
        locked: !collected && !!lack,
        action: equipped ? '卸下装备' : collected ? '装备' : '合成并装备',
      };
    });
  if (page === 'packed')
    return kinds.flatMap((kind) => {
      const list = h.pieces.filter((p) => p.kind === kind && !p.at);
      if (!list.length) return [];
      const p = list[0],
        def = recipes[kind];
      return [
        {
          id: kind,
          name: def.name,
          kind,
          art: kind,
          series: 'CAMP',
          badge: '搬迁套件',
          count: '×' + list.length,
          summary: '已收纳　×' + list.length,
          text: def.note,
          action: '取出摆放',
          link: 'build' as const,
          detail: p.waterMl ? '存水 ' + p.waterMl + ' mL' : p.growth ? '保留生长进度' : '无需再次合成',
        },
      ];
    });
  if (page === 'service')
    return ITEMS.flatMap((item, i) => {
      const quantity = countInInventory(s.bag, item.id);
      if (!quantity) return [];
      return [
        {
          id: item.id,
          name: item.name,
          art: artFor(item.id),
          series: 'YARD',
          badge: '检修院　/　' + serial(i),
          count: '×' + quantity,
          summary: '库存　×' + quantity,
          text: item.desc,
          action: '查看调拨',
          link: 'trade' as const,
          detail: '07 号站 · 独立库存',
        },
      ];
    });
  return ([...supplies, 'water'] as const).map((id, i) => {
    const [name, series, text, action, link] = notes[id];
    const count = id === 'water' ? (h.flaskMl / 1000).toFixed(2) + ' L' : '×' + h.cargo[id];
    return {
      id,
      name,
      art: id,
      series,
      text,
      action,
      link,
      count,
      summary: '随身携带　' + count,
      badge: '行囊　/　' + serial(i),
      detail: id === 'water' ? '容量 2.4 L' : '野外物资',
      kind:
        id === 'seed'
          ? ('maple' as const)
          : id === 'water' || id === 'metal'
            ? ('cistern' as const)
            : undefined,
    };
  });
}
const dial = `<svg class="pack-dial" viewBox="0 0 420 420" fill="none" aria-hidden="true">
  <g stroke="#f6fbff" stroke-opacity=".29" stroke-width=".8"><circle cx="210" cy="210" r="160"/><path d="M0 210H420M210 0V420" stroke-dasharray="2 6"/>
  <circle cx="210" cy="210" r="183" stroke-dasharray="82 14 9 153"/><circle cx="210" cy="210" r="116" stroke-dasharray="1 6"/></g>
  ${Array.from({ length: 120 }, (_, i) => `<path transform="rotate(${3 * i} 210 210)" d="M210 40v${i % 5 ? 4 : 10}" stroke="${i < 7 || (i > 85 && i < 98) ? '#ffe921' : '#b1bec8'}" opacity="${i % 5 ? 0.38 : 0.88}"/>`).join('')}
  <path d="M36 217v-14l8 7zM384 217v-14l-8 7z" fill="#ffe921"/></svg>`;
const slotGlyph: Record<Slot, string> = {
  scope: 'M9 4h6v3H9z M4 9h16v11H4z M12 11a3 3 0 1 1-.1 0Z',
  tool: 'M16 3l-3 4 4 3 4-4q1 7-7 7L6 21l-3-3 8-8q-1-7 5-7Z',
  travel: 'M8 6V3h8v3M5 6h14v15H5zM5 12h14M9 15h6M3 10v8m18-8v8',
};
function slotRail(h: HomesteadState, selected: string) {
  return (Object.keys(slots) as Slot[])
    .map((slot, i) => {
      const id = h.gear?.slots[slot];
      return `<button data-pack-slot="${slot}" class="pack-slot" aria-label="${slots[slot]} · ${id ? equipment[id].name : '未装备'}" aria-pressed="${id ? selected === id : false}">
      <span>${serial(i)}　${slots[slot]}</span>
      ${id ? loadoutArt(id) : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.25"><path d="${slotGlyph[slot]}"/></svg>`}
      <small>${id ? equipment[id].name : '空置　+'}</small></button>`;
    })
    .join('');
}
function art(c: Card) {
  return c.kind ? diagram(c.kind) : loadoutArt(c.art);
}
export class Loadout {
  private page: Page = 'gear';
  private selection = '';
  constructor(
    private onChange: (msg: string) => void,
    private follow: (tab: Link, kind?: Structure) => void,
  ) {}
  render(panel: HTMLElement, s: RecoverySnapshot, h: HomesteadState) {
    const cards = loadoutCards(this.page, h, s);
    const active = cards.find((c) => c.id === this.selection) ?? cards[0];
    this.selection = active?.id ?? '';
    const index = cards.indexOf(active);
    const slotCount = Object.keys(h.gear?.slots ?? {}).length;
    panel.innerHTML = `<div class="pack-book">
   <section class="pack-hero">
    <div class="pack-head"><span class="pack-symbol">◈</span><h2>野外行囊</h2><span>FIELD PACK<br>07　/　S5</span></div>
    <div class="pack-loadout">${slotRail(h, this.selection)}</div>
    <div class="pack-display">${dial}
     <div class="pack-exhibit">${active ? art(active) : ''}</div>
     <div class="pack-tag"><b>${serial(Math.max(index, 0))}</b>${active?.name ?? '收纳箱'}</div>
    </div>
    <div class="pack-foot"><span>已装备　<b>${slotCount}</b> / 03</span><i></i><span>WILDARK　 / 　FIELD UNIT</span></div>
   </section>
   <section class="pack-paper">
    <div class="pack-tabs">${(Object.keys(pages) as Page[]).map((p) => `<button data-pack-tab="${p}" aria-pressed="${p === this.page}">${pages[p]}</button>`).join('')}</div>
    ${
      active
        ? `<div class="pack-sheet">
      <div class="pack-stamp"><span>${active.badge}</span><i></i><span>${serial(index)} / ${String(cards.length).padStart(2, '0')}</span></div>
      <div class="pack-model">${active.series}</div><h3>${active.name}</h3>
      <b class="pack-effect">${active.summary}</b>
      <p>${active.text}</p>
      <div class="pack-offer"><span>${active.detail}</span><button data-pack-use="${active.id}" ${active.locked ? 'disabled' : ''}>${active.action}　↗</button></div>
     </div>
     <div class="pack-tray">${cards.map((c) => `<button data-pack-item="${c.id}" class="pack-object" title="${c.name} · ${c.summary}" aria-pressed="${active.id === c.id}"><span>${art(c)}</span><b>${c.name}</b><small>${c.count}</small></button>`).join('')}</div>`
        : `<div class="pack-empty"><div class="pack-model">EMPTY</div><h3>${this.page === 'packed' ? '收纳箱是空的' : '检修院背包为空'}</h3>
       <p>${this.page === 'packed' ? '在野外建造界面右键收纳整件设施。拼装构件拆除后，原料会回到物资栏。' : '靠近矿石掉落物按 F 拾取，或在检修台领取产物。'}</p><button data-mode="${this.page === 'packed' ? 'build' : 'atlas'}">${this.page === 'packed' ? '前往野外建造' : '查看地图'}　↗</button></div>`
    }
   </section></div>`;
    const root = panel.querySelector<HTMLElement>('.pack-book')!;
    root.onclick = (e) => {
      const d = (e.target as Element).closest<HTMLButtonElement>('button')?.dataset;
      if (!d || d.mode) return;
      if (d.packTab) {
        this.page = d.packTab as Page;
        this.selection = '';
      }
      if (d.packItem) this.selection = d.packItem;
      if (d.packSlot) {
        const slot = d.packSlot as Slot;
        this.page = 'gear';
        this.selection = h.gear?.slots[slot] ?? gearIds.find((id) => equipment[id].slot === slot)!;
      }
      if (d.packUse && active?.id === d.packUse) {
        if (active.gear) this.onChange(toggleGear(h, active.gear));
        else if (active.link) this.follow(active.link, active.kind);
        return;
      }
      const top = root.querySelector('.pack-paper')!.scrollTop;
      this.render(panel, s, h);
      panel.querySelector('.pack-paper')!.scrollTop = top;
    };
  }
}
