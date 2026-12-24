import type { StudioDesign } from './studio';
export function dimensions(d: StudioDesign) {
  const h = 3 * d.floors;
  const run = d.width / 2 + 0.18;
  const rise =
    d.roof === 'flat'
      ? 0
      : d.roof === 'shed'
        ? 1.05
        : Math.min(d.kind === 'lodge' ? 1.12 : 1.55, d.width * 0.215 + (d.kind === 'cabin' ? 0.18 : 0));
  const pitch = Math.atan2(rise, d.roof === 'shed' ? run * 2 : run);
  const peak = h + 0.09 + rise;
  return { h, run, rise, pitch, peak };
}

export function chimney(d: StudioDesign) {
  const { h, peak } = dimensions(d);
  const side = d.seed % 2 ? -1 : 1;
  const x = d.roof === 'shed' ? -d.width * 0.29 : side * d.width * 0.29;
  const height = Math.min(2.2, peak - h + (d.kind === 'atelier' ? 1.216 : 0.56) + (d.seed % 5) * 0.045);
  return { x, y: h + height / 2, z: -0.24 * d.depth, w: 0.47, h: height, d: 0.51 };
}

export function turbine(d: StudioDesign) {
  const { h, peak, pitch } = dimensions(d);
  const roof = peak - (d.roof === 'gable' ? 0.29 * d.width * Math.tan(pitch) : d.roof === 'flat' ? 0 : 0.64);
  const height = roof - h + 0.63;
  return { x: -chimney(d).x, y: h + height / 2, z: 0.12, w: 1.26, h: height, d: 1.24 };
}

export function tower(d: StudioDesign) {
  const { h, peak } = dimensions(d);
  const height = Math.min(2.26, peak - h + 1.14);
  return {
    x: d.roof === 'shed' ? -d.width * 0.21 : 0,
    y: h + height / 2,
    z: d.depth * 0.21,
    w: 1.23,
    h: height,
    d: 1.23,
  };
}
