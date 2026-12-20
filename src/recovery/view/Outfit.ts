import factoryConfig from '../../../data/recovery/factory.json';
import { countInInventory } from '../sim/inventory';
import {
  describe,
  goods,
  kinds,
  recipes,
  supplies,
  shortages,
  type HomesteadState,
  type Structure,
} from '../sim/homestead';
import type { RecoverySnapshot, Vec3Like } from '../sim/types';
import { byFactory } from '../sim/fieldTrade';

const icons: Record<Structure, string> = {
  warehouse: 'M3 26V10l13-6 13 6v16H3M7 26V13h18v13M7 17h18M7 21h11M14 8h4M20 21h5',
  shelter: 'M3 15 16 5l13 10M6 13v14h20V13M12 27V16h8v11M9 11h14M6 24h6m8 0h6',
  plot: 'M3 19l13-5 13 5-13 5zM3 19v5l13 5 13-5v-5M16 24v5M16 18V9m0 4C8 13 8 7 8 7s8 0 8 6zm0-3c0-6 8-6 8-6s0 6-8 6',
  maple: 'M16 30V14m-5 1 5 6 6-8M14 22Q1 23 6 14q-1-6 5-6 5-10 10 0 6 0 5 7 5 8-8 7M10 30h12',
  flowers:
    'M16 27V13M9 27l-4-9m18 9 4-9m-11 5c0-5 6-6 6-6l-6 6m0-9C6 15 7 8 12 9 10 2 21 2 20 9c6-1 6 6-4 5M5 28h22',
  cistern: 'M5 9q-1-6 11-6t11 6v15c0 6-22 6-22 0zM5 9q10 6 22 0M6 21l5 2m10 0 5-2M16 15c-10 13 10 13 0 0z',
  path: 'M3 18 14 5l15 10-11 13zM8 12l15 10M20 10l-6 6m1 1-6 6',
  lantern: 'M15 29V16m3 0v13M10 29h13M9 9l7-6 7 6zM10 9l1 7h10l1-7M16 12v1M5 4l2 2M27 4l-2 2',
};
export const diagram = (k: Structure) =>
  `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="${icons[k]}"/></svg>`;
export const catalogue = kinds
  .map(
    (k, i) => `<button type="button" data-kit="${k}">
  ${diagram(k)}<span><b>${recipes[k].name}</b><small></small></span><kbd>${i + 1}</kbd></button>`,
  )
  .join('');

export function updateCatalogue(parent: HTMLElement, h: HomesteadState, sel: Structure, remove: boolean) {
  parent.querySelectorAll<HTMLButtonElement>('[data-kit]').forEach((el) => {
    const kind = el.dataset.kit as Structure,
      recipe = recipes[kind];
    const n = h.pieces.filter((p) => !p.at && p.kind === kind).length;
    el.setAttribute('aria-pressed', String(!remove && sel === kind));
    const short = shortages(h.cargo, recipe.cost);
    el.classList.toggle('short', !n && !!short);
    el.querySelector('small')!.textContent = n ? '已收纳 ×' + n + ' · 可重放' : describe(recipe.cost);
  });
  parent.querySelector('[data-do="pack"]')!.setAttribute('aria-pressed', String(remove));
}
export function inventoryStrip(h: HomesteadState) {
  return (
    supplies.map((k) => `<span>${goods[k]} <b>${h.cargo[k]}</b></span>`).join('') +
    `<span>水 <b>${(h.flaskMl / 1000).toFixed(1)} L</b></span>`
  );
}
export function tradePanel(state: RecoverySnapshot, h: HomesteadState, feet: Vec3Like) {
  const s = state.ecology?.stock,
    f = state.factory;
  const buttons = [
    ['wood', '木材', '木料 ×1', s?.wood ?? 0],
    ['grain', '谷物', '谷物 ×1', s?.grain ?? 0],
    ['fe', '铁锭', '铁件 ×2', countInInventory(state.bag, 'fe')],
    ['roadBrick', '路基砖', '砖材 ×1', countInInventory(state.bag, 'roadBrick')],
  ];
  return `<div class="wa-field-trade"><h2>检修院物资</h2>
    <p>${state.rewards.firstIrrigation ? '把已领取的成品装进野外行囊。每次使用一件，无法转回。' : '首泵通水后可调拨工坊与林田物资。自带材料现在就能建造。'}</p>
    <div>${buttons
      .map(
        ([
          key,
          name,
          result,
          n,
        ]) => `<button data-trade="${key}" ${!state.rewards.firstIrrigation || !n ? 'disabled' : ''}>
      <b>${name} <small>库存 ${n}</small></b><span>→　${result}</span></button>`,
      )
      .join('')}</div>
    <h2>回程货物</h2>
    <p>旧城与逐云台地的矿料可补入 07 号站支线。检修台切换到支线开采后即可腾出空位，多余部分留在行囊中。</p>
    <button data-do="unload" ${!byFactory(feet) || !f?.unlocked || !h.cargo.ore || f.branchIronRemaining >= factoryConfig.branchIronUnits ? 'disabled' : ''}>
      <b>矿料 ×${h.cargo.ore}</b><span>${!byFactory(feet) ? '请靠近洗矿场' : !f?.unlocked ? '等待首泵通水' : f.branchIronRemaining >= factoryConfig.branchIronUnits ? '矿带已满，先开采支线' : '装填支线 · 余 ' + f.branchIronRemaining + '/' + factoryConfig.branchIronUnits}</span></button>
    <output></output></div>`;
}
