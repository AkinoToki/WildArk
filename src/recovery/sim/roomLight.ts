import { applianceOn } from './appliances';
import { wallPoint } from './hangings';
import { standard, surfacePoint, tones, type Beam } from './surface';
import type { Furnishing, StudioDesign } from './studio';
import type { Point } from './floorPlan';

export type RoomContents = { design: StudioDesign; items: Furnishing[] };
export type LightControl = Point & { key: string; name: string; beam: Beam; on: boolean };
export function lightControls({ design, items }: RoomContents, level: number) {
  const lights: LightControl[] = [];
  items.forEach((f, i) => {
    if (f.level !== level) return;
    if (f.kind === 'lamp')
      lights.push({
        x: f.x,
        z: f.z,
        key: 'floor' + i,
        name: '阅读灯 ' + (i + 1),
        beam: f.beam ?? standard,
        on: applianceOn(f),
      });
    f.surface?.forEach((o, j) => {
      if (o.kind === 'lantern')
        lights.push({
          ...surfacePoint(f, o),
          key: 'desk' + i + '-' + j,
          name: '台灯 ' + (i + 1) + '·' + (j + 1),
          beam: o.beam ?? standard,
          on: o.beam?.power !== 0,
        });
    });
  });
  design.hangings?.forEach((h, i) => {
    if (h.kind === 'sconce' && h.level === level)
      lights.push({
        ...wallPoint(design, h),
        key: 'wall' + i,
        name: '壁灯 ' + (i + 1),
        beam: h.beam ?? standard,
        on: h.beam?.power !== 0,
      });
  });
  return lights;
}
export function tuneLight(room: RoomContents, level: number, key: string, patch: Partial<Beam>) {
  const light = lightControls(room, level).find((v) => v.key === key);
  if (!light) return room;
  const beam = { ...light.beam, ...patch };
  const output = structuredClone(room);
  if (key.startsWith('wall')) output.design.hangings![Number(key.slice(4))].beam = beam;
  else if (key.startsWith('desk')) {
    const [i, j] = key.slice(4).split('-').map(Number);
    output.items[i].surface![j].beam = beam;
  } else {
    const f = output.items[Number(key.slice(5))];
    if (patch.power !== undefined) f.on = !!patch.power;
    f.beam = { ...beam, power: beam.power || light.beam.power };
  }
  return output;
}
export function sources(room: RoomContents, level: number) {
  const lamps = lightControls(room, level)
    .filter((v) => v.on)
    .map(({ x, z, beam, key }) => {
      const legacy = key.startsWith('floor') && !room.items[Number(key.slice(5))].beam;
      const r = [0, 1.65, 2.65, 3.8][beam.range];
      return {
        x,
        z,
        r,
        rgb: legacy ? [218, 122, 36] : tones[beam.tone].light.map((n) => n * [0, 0.46, 1, 1.58][beam.power]),
      };
    });
  for (const f of room.items)
    if (f.level === level && f.kind === 'stove' && applianceOn(f))
      lamps.push({ x: f.x, z: f.z, r: 1.98, rgb: [218, 60, 9] });
  return lamps;
}
