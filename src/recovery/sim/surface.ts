import { furnitureYaw } from './furniturePose';
import type { Furnishing } from './studio';
import type { Point } from './floorPlan';

export const tones = [
  { name: '琥珀', rgb: 0xffb64f, light: [238, 99, 22] },
  { name: '柔白', rgb: 0xffebbd, light: [220, 178, 126] },
  { name: '冰蓝', rgb: 0x8bdfff, light: [55, 148, 248] },
  { name: '藤紫', rgb: 0xe6a2fe, light: [181, 68, 235] },
];
export type Beam = { tone: number; power: number; range: number };
export const standard: Beam = { tone: 0, power: 2, range: 2 };
export const integer = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max;
export function validBeam(v: Beam) {
  return (
    !!v &&
    integer(v.tone, 0, tones.length - 1) &&
    integer(v.power, 0, 3) &&
    integer(v.range, 1, 3) &&
    Object.keys(v).length === 3
  );
}
export const tops = {
  table: { y: 0.544, depth: 1 },
  console: { y: 0.866, depth: 0.75 },
  desk: { y: 0.866, depth: 0.75 },
  cabinet: { y: 0.936, depth: 0.75 },
};
export const topOf = (f: Furnishing) =>
  Object.hasOwn(tops, f.kind) ? tops[f.kind as keyof typeof tops] : undefined;
export const objects = {
  books: { name: '手记', w: 0.44, d: 0.32, color: '#956044' },
  cup: { name: '陶杯', w: 0.26, d: 0.22, color: '#c76448' },
  fern: { name: '盆栽', w: 0.36, d: 0.36, color: '#538357' },
  lantern: { name: '台灯', w: 0.34, d: 0.34, color: '#c58226' },
  crystal: { name: '晶簇', w: 0.36, d: 0.3, color: '#398d95' },
};
export type ObjectKind = keyof typeof objects;
// u,v are integral 5 cm cells in the host's unrotated local frame.
export type Ornament = { kind: ObjectKind; u: number; v: number; turn: number; beam?: Beam };
export function objectSize(o: Ornament) {
  const { w, d } = objects[o.kind];
  return o.turn % 2 ? { w: d, d: w } : { w, d };
}
export function surfaceIssue(f: Furnishing) {
  if (f.beam !== undefined && (f.kind !== 'lamp' || !validBeam(f.beam) || !f.beam.power))
    return '阅读灯参数无效';
  if (f.surface === undefined) return '';
  const top = topOf(f);
  if (!top || !Array.isArray(f.surface) || f.surface.length > 8)
    return '仅茶几、制图桌、黄铜案台和餐边柜可摆放，每面最多 8 件';
  const used: Ornament[] = [];
  for (const o of f.surface) {
    if (
      !o ||
      typeof o.kind !== 'string' ||
      !Object.hasOwn(objects, o.kind) ||
      !integer(o.turn, 0, 3) ||
      !integer(o.u, -15, 15) ||
      !integer(o.v, -10, 10) ||
      Object.keys(o).some((k) => !['kind', 'u', 'v', 'turn', 'beam'].includes(k)) ||
      (o.beam !== undefined && (o.kind !== 'lantern' || !validBeam(o.beam)))
    )
      return '台面物品无效';
    const { w, d } = objectSize(o);
    if (Math.abs(o.u) / 20 + w / 2 > 0.716 || Math.abs(o.v) / 20 + d / 2 > top.depth / 2 - 0.025)
      return '摆件超出台面';
    if (
      used.some(
        (p) =>
          Math.abs(o.u - p.u) / 20 < (w + objectSize(p).w) / 2 + 0.019 &&
          Math.abs(o.v - p.v) / 20 < (d + objectSize(p).d) / 2 + 0.019,
      )
    )
      return '台面物品重叠';
    used.push(o);
  }
  return '';
}
export function surfacePoint(f: Furnishing, o: Ornament) {
  const a = furnitureYaw(f),
    c = Math.cos(a),
    s = Math.sin(a);
  return { x: f.x + (c * o.u + s * o.v) / 20, z: f.z + (c * o.v - s * o.u) / 20 };
}
export function localSurface(f: Furnishing, p: Point) {
  const dx = p.x - f.x,
    dz = p.z - f.z,
    a = furnitureYaw(f),
    c = Math.cos(a),
    s = Math.sin(a);
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}
export function snapObject(f: Furnishing, object: Ornament, p: Point) {
  const { w, d } = objectSize(object);
  const align = (x: number, span: number) => {
    const limit = Math.floor(span * 20 + 0.0001);
    return Math.max(-limit, Math.min(limit, Math.abs(x) < 0.055 ? 0 : Math.round(x * 20)));
  };
  return { ...object, u: align(p.x, 0.715 - w / 2), v: align(p.z, (topOf(f)!.depth - d) / 2 - 0.025) };
}
