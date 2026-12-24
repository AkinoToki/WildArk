import type { StudioDesign } from '../sim/studio';
import { purposes, type Zone } from '../sim/roomStyles';

export function roomPicker(d: StudioDesign, zones: Zone[], selected: number, level: number) {
  const labelOf = (i: number) => d.roomStyles?.find((s) => s.level === level && s.room === i)?.purpose;
  const view = [-d.width / 2 - 0.18, -d.depth / 2 - 0.18, d.width + 0.36, d.depth + 0.36].join(' ');
  const scene = zones
    .map(({ cells, center, area }, i) => {
      const purpose = labelOf(i);
      const label = purpose ? purposes[purpose].name : zones.length === 1 ? '本层' : '房间 ' + (i + 1);
      const path = cells
        .map((c) => `M${c.left} ${c.z0}H${c.right}L${c.endRight} ${c.z1}H${c.endLeft}Z`)
        .join('');
      return `<g data-region="${i}" fill="${i === selected ? '#ffce52' : purpose ? purposes[purpose].color : selected < 0 ? '#8fdfcd' : '#799999'}"><title>${label} · ${area.toFixed(1)} m²</title><path d="${path}"/><text x="${center.x}" y="${center.z}">${i + 1}</text></g>`;
    })
    .join('');
  const choices = [-1, ...zones.map((_, i) => i)]
    .map(
      (i) =>
        `<button data-st="zone:${i}" aria-pressed="${selected === i}">${i < 0 ? '全屋' : labelOf(i) ? i + 1 + ' ' + purposes[labelOf(i)!].name : zones.length === 1 ? '本层' : i + 1}</button>`,
    )
    .join('');
  return `<div class="st-zones"><svg viewBox="${view}" aria-label="点选房间设置用途和饰面">${scene}${(
    d.dividers ?? []
  )
    .filter((w) => w.level === level)
    .map(
      ({ a, b }) =>
        `<line x1="${a.x}" y1="${a.z}" x2="${b.x}" y2="${b.z}" stroke="#173336" stroke-width=".12" pointer-events="none"/>`,
    )
    .join(
      '',
    )}</svg><div><small>${selected < 0 ? '点选房间设置用途' : `第 ${selected + 1} 区 · ${zones[selected].area.toFixed(1)} m²`}</small><div class="st-zone-keys">${choices}</div></div></div>`;
}
