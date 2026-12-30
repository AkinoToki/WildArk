import { ROAD_LINKS, riverX } from '../../world/WorldTerrain';
import type { VisitId } from '../../cinematic/VisitTracker';
import { REGIONS, getRegion, projectPoint, siteRegion, toWorld, type RegionId } from '../../world/WorldRegistry';
import { localSites, tileRegions } from '../world/RegionalSites';
import { entrances } from '../sim/floorPlan';
import { enclosed, studioDoor, templates } from '../sim/studio';
import { campPorts, builtTiles } from '../sim/architecture';
import { nearestSuccession, successionSites } from '../sim/succession';
import { stations, describe, flat, within, type HomesteadState } from '../sim/homestead';
import type { Vec3Like } from '../sim/types';

export const yard = { name: '07 检修院', x: 53.48, y: 0, z: 1.32 };
export type Destination = Vec3Like & { name: string; key: string; regionId?: RegionId };
export function destinations(h: HomesteadState): Destination[] {
  const result: Destination[] = [{ ...yard, key: 'yard' }, ...stations.map((s) => ({ ...s, key: s.id }))];
  const owners = tileRegions(h.tiles ?? []);
  for (const port of campPorts(h)) result.push({ ...port.at, regionId: owners.get(port.id - 100), key: 'shelter' + port.id, name: port.name });
  for (const p of h.pieces)
    if (p.at && p.kind === 'lantern') {
      result.push({ ...p.at, name: '风灯 ' + p.id, key: p.kind + p.id });
    } else if (p.at && p.kind === 'warehouse') {
      result.push({ ...p.at, name: '中转仓 ' + String(p.id).padStart(2, '0'), key: 'store:' + p.id });
    }
  for (const home of h.studios ?? []) {
    if (enclosed(home.design)) {
      for (const [i, design] of entrances(home.design).entries())
        result.push({
          ...studioDoor({ design, at: home.at }),
          regionId: siteRegion(home.at),
          name: templates[home.design.kind] + ' ' + home.id + (i ? ' · 副门 ' + i : ''),
          key: 'studio:' + home.id + (i ? ':' + i : ''),
        });
    }
  }
  return result;
}
const mapX = (x: number) => (x + 50) * 3;
const mapY = (z: number) => (z + 50) * 3;
function square(x: number, z: number, w: number, d: number) {
  return `<rect x="${mapX(x - w / 2)}" y="${mapY(z - d / 2)}" width="${w * 3}" height="${d * 3}" rx="2"/>`;
}
function mapArt() {
  // Survey sketch in metres, north up. Named landmarks and all player marks use
  // the same projection as the world coordinates, including the eastern hills.
  const houses = [
    [76, 5, 28, 20],
    [100, 3, 17, 23],
    [126, 5, 20, 12],
    [148, 4, 12, 13],
    [102, 41, 22, 15],
    [130, 39, 19, 15],
    [149, 41, 10, 13],
    [95, -26, 20, 8],
    [44, -6, 12, 12],
    [28, -30, 9, 9],
    [24, -12, 9, 21],
    [0, -22, 16, 10],
  ];
  let contours = '';
  for (let j = 0; j < 9; j++) {
    contours += `<path d="M ${593 + j * 6} -1 c -32 53 -12 78 -9 113 s 54 43 12 120 l -24 73"/>
      <path d="M 0 ${60 + j * 3} Q 134 ${-5 + j * 4} 167 ${32 + j * 4}T 324 ${-30 + j * 4}"/>`;
  }
  return `<defs>
    <pattern id="wa-field-squares" width="30" height="30" patternUnits="userSpaceOnUse">
      <path d="M0 30V0H30" fill="none" stroke="#b7dcc6" stroke-opacity=".16"/>
    </pattern></defs>
    <rect width="732" height="300" fill="#20383a"/>
    <path fill="#344f48" d="M0 16L112 41L191 12L305 54L293 210L370 237L415 300H0ZM622 0L588 93L604 170L565 300H732V0Z"/>
    <g stroke="#779277" fill="none" opacity=".35">${contours}</g>
    <path d="M29 98H114V192H29Z" stroke="#70bbbd" fill="#295060"/>
    <path fill="#45615a" d="M54 123H90V161H54Z"/>
    <path fill="#3a564f" d="M623 218L638 130L636 52L696 52L704 219Z"/>
    <g fill="#132227" stroke="#556a65">${houses.map((h) => square(h[0], h[1], h[2], h[3])).join('')}</g>
    <path d="M151 251Q145 150 150 49M151 223L240 237L323 222H678M311 222L311 141M662 222V76M377 222L370 185" fill="none" stroke="#b2b8a5" stroke-width="4" opacity=".45"/>
    <rect width="732" height="300" fill="url(#wa-field-squares)"/>
    <g fill="#bbd1c3" font-size="12" letter-spacing="2">
      <text x="33" y="85">寒湖</text><text x="164" y="238">高原</text>
      <text x="365" y="158">树庭</text><text x="457" y="82">船坞</text><text x="598" y="174">逐云崖</text>
      <text x="22" y="29" font-weight="800">N ↑</text><text x="613" y="282">20 m</text>
    </g><path d="M660 279h60" stroke="#afc3b4" stroke-width="3"/>`;
}
const art = mapArt();

// A second projection keeps the original survey available to isolated R47 scenes.
export function surveyPoint(p: {x:number; z:number}, owner: RegionId) {
  const w = toWorld(owner,p);
  return { x: 366 + w.x * .4, y: 250 + w.z * .4 };
}

// The map and the terrain read the same roads and stream centreline.
const roads = ROAD_LINKS.map(pair => 'M'+pair.map(id=>{
  const [x,,z] = getRegion(id).anchor;
  return [366+.4*x,250+.4*z].join(' ');
}).join('L')).join('');
const river = 'M'+Array.from({length:121},(_,i)=>
  [(366+.4*riverX(-600+i*10)).toFixed(1),10+4*i].join(' ')).join('L');

// Aim a sector marker at an accessible approach, not an underground target
// or the island centre. Coordinates below are local metres in each district.
const entrancesByRegion: Record<RegionId,[number,number]> = {
  frostlake:[-22.6,16.7],outpost07:[53.48,1.32],maplevale:[54.6,16.1],
  highlands:[0,0],quarry04:[53,-3],singularity:[-18,24],whitecove:[107.75,26.2],
};
export const sectorPins: Destination[] = REGIONS.map(({id,nameZh})=>{
  const [x,z]=entrancesByRegion[id];
  return {x,y:0,z,regionId:id,name:nameZh,key:'sector-'+id};
});

function worldMap(h: HomesteadState, feet: Vec3Like, region: RegionId, points: Destination[], pin: string, overlays: string) {
  const hero = surveyPoint(feet, region);
  const zones = REGIONS.map(s => {
    const x = 366 + s.anchor[0] * .4, y = 250 + s.anchor[2] * .4;
    const active = region === s.id;
    const labelY = y < 250 ? y - s.boundsRadius*.4 - 8 : y + s.boundsRadius*.4 + 18;
    const marked=pin==='sector-'+s.id;
    return `<g data-pin="sector-${s.id}"><title>标记${s.nameZh}</title>
      <circle cx="${x}" cy="${y}" r="${s.boundsRadius*.4}" fill="${active?'#4a6c60':'#39544d'}" fill-opacity=".86" stroke="${marked?'#ffea58':'#789686'}" stroke-width="${marked?3:1}"/>
      <text x="${x}" y="${labelY}" text-anchor="middle" fill="${active?'#ffea58':'#e6f0eb'}" font-size="12" stroke="#142b2d" stroke-width="3" paint-order="stroke">${s.code.slice(-2)}　${s.nameZh}</text></g>`;
  }).join('');
  const pieces = h.pieces.map(({at}) => {
    if (!at) return '';
    const {x,y} = surveyPoint(at,siteRegion(at));
    return `<circle cx="${x}" cy="${y}" r="1.7" fill="#f1cc8c"/>`;
  }).join('');
  const pins = points.map(p => {
    const {x,y} = surveyPoint(p,p.regionId ?? siteRegion(p));
    const active = p.key === pin;
    return `<g data-pin="${p.key}" transform="translate(${x} ${y})"><title>${p.name}</title>
      <circle r="${active?6:4}" fill="${active?'#ffee12':'#68e8cf'}" stroke="#10242b"/>
      ${active?`<text y="-10" font-size="12" text-anchor="middle" fill="white">${p.name}</text>`:''}</g>`;
  }).join('');
  return `<svg class="wa-atlas" role="img" aria-label="七区地图，黄色圆点为当前位置" viewBox="0 0 732 500">
    <defs><pattern id="wa-grid" x="86" y="10" width="80" height="80" patternUnits="userSpaceOnUse">
      <path d="M0 80V0H80" fill="none" stroke="#65807a" opacity=".5"/></pattern></defs>
    <rect width="732" height="500" fill="#20383a"/>
    <rect x="86" y="10" width="560" height="480" fill="url(#wa-grid)" stroke="#59716b"/>
    <text x="20" y="28" fill="#bbd1c3">N ↑</text>
    <path d="M643 477h80" stroke="#afc3b4" stroke-width="3"/><text x="661" y="466" fill="#bbd1c3">200 m</text>
    <path d="${river}" fill="none" stroke="#478fa4" stroke-width="4" opacity=".84"/>
    <path d="${roads}" fill="none" stroke="#d7ccab" stroke-width="2" opacity=".72"/>
    <text x="20" y="487" fill="#bad2ca" font-size="12">点击区名标记路线</text>
    ${zones}${pieces}${overlays}${pins}
    <g pointer-events="none" transform="translate(${hero.x} ${hero.y})">
      <circle r="9" fill="none" stroke="#ffea58"/><circle r="4.8" fill="#ffec18" stroke="#1b262a"/>
    </g></svg>`;
}

export interface AtlasShowcases {
  entries(): readonly { id: VisitId; code: string; nameZh: string; unlocked: boolean }[];
  blocked?(): string | undefined;
  play(id: VisitId): boolean;
}

// Keep navigation and replay separate. The map still targets the safe approach,
// while an unlocked film can be watched without changing the player's marker.
function replayList(showcases: AtlasShowcases) {
  const entries = showcases.entries();
  const count = entries.filter(e => e.unlocked).length;
  const blocked = showcases.blocked?.();
  const hint = blocked || (count ? '' : '抵达新地点后，可在这里重温首访影像。');
  return `<details class="wa-atlas-replays">
    <summary><svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="2" y="4" width="20" height="16" rx="1.5" stroke="currentColor" stroke-width="1.6" fill="none"/>
      <path fill="currentColor" d="M10 8l6 4-6 4z"/>
    </svg>首访影像 <small>${count} / ${entries.length}</small></summary>
    ${hint ? `<p>${hint}</p>` : ''}
    <div>${entries.map(({id,code,nameZh,unlocked}) =>
      `<button type="button" data-replay="${id}"${!unlocked || blocked ? ' disabled' : ''}>
        <b>${code.replace(/^SECTOR /,'')}</b><span>${nameZh}</span>
        <small>${unlocked ? '复看' : '未解锁'}</small>
      </button>`).join('')}</div>
  </details>`;
}

export function atlas(h: HomesteadState, feet: Vec3Like, pin: string, overlays='', region?: RegionId,
                      showcases?: AtlasShowcases) {
  const points = destinations(h);
  const local = localSites(h, region);
  const from = campPorts(local).find((p) => within(feet, p.at, 2.75));
  const habitat = nearestSuccession(local, feet);
  const camps = points.slice(4);
  const way = (p: Destination) =>
    `<button data-pin="${p.key}" aria-pressed="${p.key === pin}">${p.key === pin ? '取消标记' : '标记'} · ${Math.round(flat(projectPoint(p,p.regionId ?? siteRegion(p),region), feet))} m</button>`;
  const map = region ? worldMap(h, feet, region, points, pin, overlays) : `<svg class="wa-atlas" role="img" aria-label="高原、检修院和东线地图，黄色圆点为当前位置" viewBox="0 0 732 300">
    ${art}
    ${overlays}
    <g fill="#a7dd74" fill-opacity=".22" stroke="#baea8e" stroke-dasharray="3 2">${successionSites(h)
      .map((s) => `<circle cx="${mapX(s.at.x)}" cy="${mapY(s.at.z)}" r="${6 + s.stage * 4}"/>`)
      .join('')}</g>
    <g fill="#ffd877" stroke="#453b2b">${builtTiles(h)
      .map((t) => square(t.at.x, t.at.z, 3.5, 3.5))
      .join('')}</g>
    ${h.pieces.map((p) => (p.at ? `<circle cx="${mapX(p.at.x)}" cy="${mapY(p.at.z)}" r="2.7" fill="#9dcc89"/>` : '')).join('')}
    ${points
      .map((p, i) => {
        const home = i >= 4,
          active = p.key === pin,
          offset = i === 1 || i === 3 || home ? -14 : 23;
        const clustered = home && points.some((other, j) => j !== i && flat(p, other) < 14);
        const hideLabel = clustered && !active;
        const marker = home ? 'M0 -7L6 -1V5H-6V-1Z' : 'M0 -9L9 0 0 9-9 0Z';
        return `<g data-pin="${p.key}" transform="translate(${mapX(p.x)} ${mapY(p.z)})">
        <title>${p.name}</title>
        <circle r="${home ? 7 : 12}" fill="transparent"/>
        <path d="${marker}" stroke="#10242b" stroke-width="2" fill="${active ? '#ffee12' : home ? '#eda962' : '#68e8cf'}"/>
        <text class="${hideLabel ? 'crowded' : ''}" y="${offset}" x="${i === 3 ? -4 : 0}" text-anchor="${i === 3 || mapX(p.x) > 690 ? 'end' : mapX(p.x) < 44 ? 'start' : 'middle'}" fill="white" font-size="13" font-weight="800" stroke="#132225" stroke-width="3" paint-order="stroke">${home ? p.name.split(' ')[1] : p.name}</text>
      </g>`;
      })
      .join('')}
    <g pointer-events="none" transform="translate(${mapX(feet.x)} ${mapY(feet.z)})">
      <circle r="10" fill="none" stroke="#ffea58"/><circle r="4.8" fill="#ffec18" stroke="#1b262a"/>
    </g></svg>`;
  return `<div class="wa-atlas-layout">
    ${region && showcases ? replayList(showcases) : ''}
    <div>
      <div class="wa-atlas-banner"><b>荒野踏勘　${h.stops.filter((s) => s.restored).length} / 3</b>
        <span>正北朝上　<i></i> 我的位置</span><span class="wa-yard-way">07 检修院　${way(points[0])}</span></div>
      ${map}
      <div class="wa-atlas-camps wa-biosite"><b>生态演替　/　${habitat ? habitat.label + '　' + Math.round(habitat.progress * 100) + '%' : '尚无样地'}</b>
      <p>${habitat ? Math.round(flat(habitat.at, feet)) + ' m　' + habitat.status + '　·　' + habitat.hint : '在集水桶旁种下糖枫和花带，看看哪种鸟会先回来。'}</p></div>
      <div class="wa-atlas-camps"><b>营地路网</b>
        <p>${from ? '位于' + from.name + ' · 前往另一间木屋消耗 2 谷物' : '在两地各建一间木屋，走进其中一间，即可用 2 谷物往返。'}</p>
        ${camps
          .map((p) => {
            const id = Number(p.key.slice('shelter'.length));
            return `<div><b>${p.name}</b>${way(p)}${
              from && p.key.startsWith('shelter') && from.id !== id
                ? `<button data-travel="${id}" ${h.cargo.grain < 2 ? 'disabled' : ''}>启程 · 2 谷物</button>`
                : ''
            }</div>`;
          })
          .join('')}
      </div>
    </div>
    <div class="wa-atlas-stops">
    ${stations
      .map((s, i) => {
        const n = h.stops[i];
        return `<section><div><strong>0${i + 1}　${s.name}</strong>${way(points[i + 1])}</div>
        <p>${n.restored ? s.effect : s.hint}</p>
        <p class="wa-post-yield">${n.cooldown ? '补给 ' + Math.ceil(n.cooldown / 10) + ' 秒后恢复' : '可取　' + describe(s.yield) + (n.restored && s.id === 'street' ? '　× 2' : '')}</p>
        <b>${n.restored ? '已复苏' : '修复所需　' + describe(s.need)}</b>
      </section>`;
      })
      .join('')}</div>
    </div>`;
}
