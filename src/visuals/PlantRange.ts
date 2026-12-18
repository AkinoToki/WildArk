import { Box3, Vector3 } from 'three';

// Fade each tuft at its own root before retiring the whole draw. All blades,
// petals and wind offsets of one plant shrink together, without alpha sorting.
const full = 54, far = 76;
export const plantDetail = `
  float plantDetail(vec3 root) {
    vec3 d = cameraPosition - root;
    return 1. - smoothstep(${full*full}., ${far*far}., dot(d,d));
  }
`;

// Only world-space roots enter the bound. It is conservative for the shader
// above, even when a bent leaf overhangs a neighbouring tile.
export class PlantRange {
  private readonly roots = new Box3();
  add(root: Vector3) { this.roots.expandByPoint(root); }
  inView(eye: Vector3) { return this.roots.distanceToPoint(eye) < far; }
}
