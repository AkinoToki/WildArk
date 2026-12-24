export type SitePoint = { x: number; z: number };
export type DropSite = SitePoint & { y: number; floor: number; seed: number };

export class RoofPatch {
  readonly minX: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxZ: number;
  constructor(
    readonly corners: SitePoint[],
    readonly height: (x: number, z: number) => number,
  ) {
    const xs = corners.map((p) => p.x),
      zs = corners.map((p) => p.z);
    this.minX = Math.min(...xs);
    this.maxX = Math.max(...xs);
    this.minZ = Math.min(...zs);
    this.maxZ = Math.max(...zs);
  }
  at(x: number, z: number) {
    if (x < this.minX || x > this.maxX || z < this.minZ || z > this.maxZ) return -Infinity;
    let inside = false;
    for (let i = 0, j = this.corners.length - 1; i < this.corners.length; j = i++) {
      const a = this.corners[i],
        b = this.corners[j];
      if (a.z > z !== b.z > z && x < a.x + ((b.x - a.x) * (z - a.z)) / (b.z - a.z)) inside = !inside;
    }
    return inside ? this.height(x, z) : -Infinity;
  }
}

export class RainShelter {
  readonly roofs: RoofPatch[] = [];
  readonly drops: DropSite[] = [];
  top(x: number, z: number) {
    let y = -Infinity;
    for (const patch of this.roofs) y = Math.max(y, patch.at(x, z));
    return y;
  }
  drivenRain?: (p: SitePoint & { y: number }) => boolean;
  protectedAt(p: SitePoint & { y: number }) {
    return this.top(p.x, p.z) > p.y + 0.15 && !this.drivenRain?.(p);
  }
}
