import { lerp, outlineArea, type Point } from '../sim/floorPlan';

// Compute the exposed part of a slab, e.g. the ground-floor roof outside
// both the upper room and the terrace. Split at edge crossings as well as
// corners: diagonals of the independent outlines can cross inside a strip.
// Each trapezoid is convex so Rapier and the mesh can share its vertices.
export function exposedFaces(base: Point[], ...cutouts: Point[][]) {
  const rings = [base, ...cutouts];
  const edges = rings.flatMap((ring, i) => ring.map((a, j) => {
    const b = ring[(j + 1) % ring.length];
    const xAt = (z: number) => lerp(a, b, (z - a.z) / (b.z - a.z)).x;
    return { ring: i, lo: Math.min(a.z, b.z), hi: Math.max(a.z, b.z), xAt };
  })).filter(({ lo, hi }) => lo < hi);
  const heights = new Set(rings.flatMap((r) => r.map((p) => p.z)));
  for (let i = 0; i < edges.length; i++) {
    const a = edges[i];
    for (let j = i + 1; j < edges.length; j++) {
      const b = edges[j];
      if (a.ring === b.ring) continue;
      const start = Math.max(a.lo, b.lo), end = Math.min(a.hi, b.hi);
      if (start >= end) continue;
      const dx0 = a.xAt(start) - b.xAt(start), dx1 = a.xAt(end) - b.xAt(end);
      if (dx0 * dx1 < 0) heights.add(start + (end - start) * dx0 / (dx0 - dx1));
    }
  }
  const zs = [...heights].sort((a, b) => a - b);
  const faces: Point[][] = [];
  for (let i = 1; i < zs.length; i++) {
    const lo = zs[i - 1], hi = zs[i], mid = (lo + hi) / 2;
    const spans = edges.filter((e) => e.lo < mid && mid < e.hi)
      .sort((a, b) => a.xAt(mid) - b.xAt(mid));
    // An active base edge contributes bit 0. Other active rings mask it.
    let mask = 0;
    for (let j = 1; j < spans.length; j++) {
      const a = spans[j - 1], b = spans[j];
      mask ^= 1 << a.ring;
      if (mask !== 1) continue;
      const face = [
        { x: a.xAt(lo), z: lo }, { x: b.xAt(lo), z: lo },
        { x: b.xAt(hi), z: hi }, { x: a.xAt(hi), z: hi },
      ];
      // A tip of a triangular strip is a shared vertex, not a zero-length edge.
      if (Math.abs(face[2].x - face[3].x) < 1e-7) face.pop();
      if (Math.abs(face[0].x - face[1].x) < 1e-7) face.shift();
      if (face.length >= 3 && outlineArea(face) > 1e-6) faces.push(face);
    }
  }
  return faces;
}
