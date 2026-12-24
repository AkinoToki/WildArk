import type { StudioDesign } from '../sim/studio';
import { artBays, floorDecor } from '../sim/decor';

const looks = {
  frame: ['窗格', '木框', '全景', '钢格', '白框'],
  curtain: ['窗帘', '随屋', '晨白', '百叶', '合帘'],
  art: ['挂画', '无', '夕照', '星图', '绿植'],
  rug: ['地毯', '松绿', '赤陶', '靛青', '蜜黄'],
} as const;

export function decorControls(d: StudioDesign, level: number) {
  const options = floorDecor(d, level);
  const slots = artBays(d, level).length;
  const button = (arg: string, label: string, active?: boolean) =>
    `<button type="button" data-st="decor:${arg}"${active === undefined ? '' : ` aria-pressed="${active}"`}>${label}</button>`;
  let html = `<div class="st-row"><strong>本层软装</strong>${button('reset', '恢复本层默认')}</div>`;
  for (const key of Object.keys(looks) as (keyof typeof looks)[]) {
    const [title, ...labels] = looks[key];
    if (key === 'art' && !slots) {
      html += '<small>没有空闲窗位可挂画</small>';
      continue;
    }
    html += `<div class="st-row st-scenes"><b>${title}</b>${labels.map((label, i) =>
      button(key + i, label, (options?.[key] ?? 0) === i)).join('')}</div>`;
    if (key === 'art' && options?.art && slots > 1)
      html += `<div class="st-row">${button('prev', '‹ 上一处')}<small>窗位 ${1 + (options.slot ?? 0) % slots} / ${slots}</small>${button('next', '下一处 ›')}</div>`;
  }
  return html + '<small>挂画覆盖内窗，地毯配色在摆放后可见。</small>';
}
