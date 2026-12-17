import * as THREE from 'three';

const segments = 48;
const vertices = (segments + 1) * 4;

/** Four-sided, tapered stream with travelling highlights. Reuse its buffers
 * between casts and keep it detached from the scene whenever idle. */
export class WellStrand {
  private readonly points = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3);
  private readonly colors = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3);
  private readonly tint: THREE.Color;
  private readonly glint: THREE.Color;
  private readonly mesh: THREE.Mesh;

  constructor(kind: 'vine' | 'fire') {
    this.tint = new THREE.Color(kind === 'vine' ? 0x079462 : 0xff5013);
    this.glint = new THREE.Color(kind === 'vine' ? 0x89ffe4 : 0xffdc72).multiplyScalar(1.6);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', this.points.setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', this.colors.setUsage(THREE.DynamicDrawUsage));
    const indices: number[] = [];
    for (let i = 0; i < segments * 4; i++) {
      const next = i % 4 === 3 ? i - 3 : i + 1;
      indices.push(i, next, next + 4, i, next + 4, i + 4);
    }
    geometry.setIndex(indices);
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      vertexColors: true, side: THREE.DoubleSide, toneMapped: false
    }));
    this.mesh.name = kind === 'vine' ? 'Astra · Ground tether' : 'Astra · Fire spiral';
    this.mesh.frustumCulled = false;
  }

  private section(i: number, x: number, y: number, z: number, angle: number, size: number, pulse: number) {
    const n = i * 4, dx = Math.cos(angle) * size, dz = Math.sin(angle) * size;
    this.points.setXYZ(n, x + dx, y, z + dz);
    this.points.setXYZ(n + 1, x, y + size, z);
    this.points.setXYZ(n + 2, x - dx, y, z - dz);
    this.points.setXYZ(n + 3, x, y - size, z);
    const a = this.tint, b = this.glint;
    for (let k = 0; k < 4; k++) {
      const t = pulse * (k === 1 ? 1 : .52);
      this.colors.setXYZ(n + k, a.r + (b.r-a.r)*t, a.g + (b.g-a.g)*t, a.b + (b.b-a.b)*t);
    }
  }

  private show(scene: THREE.Scene) {
    this.points.needsUpdate = this.colors.needsUpdate = true;
    if (!this.mesh.parent) scene.add(this.mesh);
  }

  hide() { this.mesh.removeFromParent(); }

  tether(scene: THREE.Scene, root: THREE.Vector3, feet: THREE.Vector3, time: number, taut: boolean) {
    const dx = feet.x - root.x, dz = feet.z - root.z;
    const angle = Math.atan2(-dx, dz);
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      const y = root.y + .1 + (feet.y + .85 - root.y)*u;
      const pulse = (.5 + .5*Math.cos(20*u - 11*time)) ** 5;
      this.section(i, root.x + dx*u, y - (taut ? 0 : .23)*Math.sin(Math.PI*u), root.z + dz*u,
        angle, .035 + .03*pulse + .16*(1-u)**20, taut ? .45 + .55*pulse : .18*pulse);
    }
    this.show(scene);
  }

  spiral(scene: THREE.Scene, source: THREE.Vector3, center: THREE.Vector3, time: number) {
    const dx = source.x - center.x, dz = source.z - center.z;
    const distance = Math.hypot(dx, dz), start = Math.atan2(dz, dx);
    for (let i = 0; i <= segments; i++) {
      const u = i / segments, r = distance*(1-u);
      const angle = start + u*u*6.5 + .12*Math.sin(time*6)*u;
      const pulse = (.5 + .5*Math.cos(31*u - time*13)) ** 2;
      const y = source.y + .2 + (center.y - source.y)*u + Math.sin(u*Math.PI)*(1.7 + .22*pulse);
      this.section(i, center.x + r*Math.cos(angle), y, center.z + r*Math.sin(angle),
        angle + Math.atan2(1, 13*u*(1-u)), .05 + .17*pulse, .15 + .85*pulse);
    }
    this.show(scene);
  }
}
