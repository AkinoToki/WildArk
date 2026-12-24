import { missingPieces, purposes, roomsOn, zoneAt } from './roomStyles';
import { wallPoint } from './hangings';
import { lightControls, type RoomContents } from './roomLight';
import type { Furnishing } from './studio';

export function living(
  room: RoomContents,
  level: number,
  index: number,
  zones = roomsOn(room.design, level),
) {
  const { design: d, items } = room;
  const style = d.roomStyles?.find((s) => s.level === level && s.room === index);
  const here = (p: { x: number; z: number }) => index >= 0 && zoneAt(zones, p.x, p.z) === index;
  const present = items.filter((v) => v.level === level && here(v));
  const purpose = style?.purpose;
  const missing = style && purpose ? missingPieces(items, zones, style) : [];
  const total = purpose ? purposes[purpose].kinds.length : 0;
  const support = total - missing.length;
  const soft = present.some((f) => f.kind === 'rug');
  const green = present.some((f) => f.kind === 'plant' || f.surface?.some((o) => o.kind === 'fern'));
  const art =
    d.hangings?.some((h) => h.level === level && h.kind !== 'sconce' && here(wallPoint(d, h))) ||
    present.some((f) => f.surface?.some((o) => o.kind !== 'fern' && o.kind !== 'lantern'));
  const comfort = Number(soft) + Number(green) + Number(!!art);
  const illumination = Math.min(
    3,
    lightControls(room, level)
      .filter((l) => l.on && here(l))
      .reduce((sum, l) => sum + l.beam.power, 0),
  );
  const ready = !!purpose && !missing.length && comfort >= 1 && illumination > 0;
  return { purpose, total, support, comfort, illumination, ready };
}

export function restRate(home: RoomContents, seat: Furnishing) {
  const bed = seat.kind === 'bed';
  const basic = { hp: bed ? 1 : 0, sp: bed ? 20 : 0, bonus: false };
  if (!home.design.roomStyles?.length) return basic;
  const zones = roomsOn(home.design, seat.level);
  const profile = living(home, seat.level, zoneAt(zones, seat.x, seat.z), zones);
  if (!profile.ready) return basic;
  if (bed && profile.purpose === 'sleep') return { hp: 2, sp: 25, bonus: true };
  if (
    (seat.kind === 'chair' || seat.kind === 'sofa' || seat.kind === 'bench') &&
    ['study', 'lounge', 'dining'].includes(profile.purpose!)
  )
    return { hp: 0, sp: 5, bonus: true };
  return basic;
}

import { areas, zones, waterByRoom } from './roomAir';
import { poweredLayout } from './homePower';
import { freshAir } from './indoorClimate';
import type { StudioHouse } from './studio';
export function wellbeing(s: StudioHouse, l: number, i: number) {
  const plan = zones(s.design, l);
  const air = areas(s, l)[i] ?? s.rain?.air?.[l] ?? freshAir();
  const view = poweredLayout(s),
    profile = living(view, l, i, plan.rooms);
  const wet = waterByRoom(s, l)[i] ?? 0;
  const here = s.items.filter((f) => f.level === l && plan.index(f) === i);
  const upkeep = here.reduce((n, f) => {
    const c = s.rain?.care?.[s.items.indexOf(f)];
    return n + Number(!!(c?.stain || c?.wear || c?.damp));
  }, 0);
  const cold = Math.max(0, 185 - air.temp, air.temp - 265);
  const humid = Math.max(0, 380 - air.rh, air.rh - 650);
  const warmth = Math.max(0, 25 - Math.ceil(cold / 4));
  const dryness = Math.max(0, 25 - Math.ceil(humid / 12));
  const light = Math.min(12, profile.illumination * 6);
  const order = Math.max(0, 18 - Math.min(14, Math.ceil(wet / 30)) - upkeep * 4);
  const fit = profile.comfort * 4 + (profile.ready ? 8 : 0);
  const score = warmth + dryness + light + order + fit;
  const advice = wet
    ? '排水并检查窗户'
    : upkeep
      ? '清洁维修家具'
      : humid
        ? air.rh > 650
          ? '待外界干燥时换气'
          : '空气偏干'
        : cold
          ? air.temp < 185
            ? '开启暖炉'
            : '关闭暖炉或通风'
          : !light
            ? '补充照明'
            : !profile.ready
              ? '完善分区与家具'
              : '适宜休息';
  return { score, air, wet, upkeep, profile, advice, light, order, fit, warmth, dryness };
}
export function liveRest(s: StudioHouse, seat: Furnishing) {
  if (!s.rain?.air) return restRate(s, seat);
  const l = seat.level,
    i = zones(s.design, l).index(seat);
  const rate = restRate(poweredLayout(s), seat),
    v = wellbeing(s, l, i);
  if(s.rain.bath?.freshTicks) rate.sp+=5;
  if (v.score < 55 || v.wet > 0)
    return { hp: seat.kind === 'bed' ? 1 : 0, sp: seat.kind === 'bed' ? 15 : 0, bonus: false };
  if (rate.bonus && v.score >= 85) return { ...rate, hp: rate.hp ? rate.hp + 1 : 0, sp: rate.sp + 5 };
  return rate;
}
