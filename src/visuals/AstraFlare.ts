import * as THREE from 'three';
import { flareDuration, flareRelease as release } from '../combat/AstraBrain';

const { sin, cos, PI } = Math;
const { smoothstep } = THREE.MathUtils;

// A single strip per broken arc, with an ink edge for daylight and a thin
// white-hot bevel for bloom. The two open brackets leave the face visible.
function arcs(rear: boolean) {
  const xyz: number[] = [], rgba: number[] = [], faces: number[] = [];
  const blue = new THREE.Color(0x002fa7), cyan = new THREE.Color(0x388fff).multiplyScalar(1.5);
  const white = new THREE.Color(0xd9f7ff).multiplyScalar(2.1);
  const count = rear ? 4 : 2;
  for (let i = 0; i < count; i++) {
    for (let j = 0; j <= 24; j++) {
      const t = j / 24;
      const angle = i * PI * 2 / count + (t - .5) * (rear ? 1.38 : 1.24);
      const x = cos(angle), y = sin(angle);
      const width = (rear ? .064 : .115) * sin(PI * t) ** .6;
      const r = rear ? .985 + .03 * t : 1;
      const z = rear ? .03 * sin(angle * 4) : .11 * sin(t * PI);
      for (let k = 0; k < 4; k++) {
        const p = xyz.length / 3, radius = r + width * (k - 2);
        xyz.push(radius * x, radius * y, z);
        const c = k === 0 ? cyan : k === 1 ? white : blue;
        rgba.push(c.r, c.g, c.b, k === 0 ? 0 : k === 3 ? .58 : 1);
        if (j && k) faces.push(p - 5, p - 4, p, p - 5, p, p - 1);
      }
    }
  }
  if (!rear) {
    // Taper both rails towards +Z. The split arrow is readable in profile,
    // even with particles disabled, without drawing a beam through the actor.
    for (const side of [-1, 1]) {
      const p = xyz.length / 3;
      xyz.push(side, .062, .08, side, -.062, .08, .67 * side, 0, .85,
        .76 * side, 0, .54, .92 * side, 0, .47, .59 * side, 0, 1.02);
      for (const c of [blue, cyan, white, white, cyan, white]) rgba.push(c.r, c.g, c.b, .88);
      faces.push(p, p + 1, p + 2, p + 3, p + 4, p + 5);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
  geometry.setIndex(faces);
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
  }));
}

function star() {
  const xyz: number[] = [], rgb: number[] = [];
  const blue = new THREE.Color(0x1e64ff), pearl = new THREE.Color(0xe0e7ff).multiplyScalar(2.4);
  for (let i = 0; i < 8; i++) {
    const a = i * PI / 4, b = (i + 1) * PI / 4;
    const u = i % 2 ? .26 : 1, v = i % 2 ? 1 : .26;
    xyz.push(0, 0, .21, u * cos(a), u * sin(a), 0, v * cos(b), v * sin(b), 0);
    for (const c of [pearl, i % 2 ? blue : pearl, blue]) rgb.push(c.r, c.g, c.b);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  shape.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  return shape;
}

/** Local space in metres, feet at origin and +Z forward. Sample the clip's
 * absolute time so an interrupt, reset or slow-motion replay leaves no trail. */
export class AstraFlare {
  readonly root = new THREE.Group();
  private readonly halo = arcs(true);
  private readonly focus = arcs(false);
  private readonly sparks = new THREE.InstancedMesh(star(), new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
  }), 20);
  private readonly pose = new THREE.Object3D();

  constructor() {
    this.root.name = 'Astra · Flare';
    this.root.visible = false;
    this.halo.position.set(0, .93, -.39);
    this.focus.position.set(0, 1.12, .78);
    this.sparks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparks.frustumCulled = false;
    this.sparks.renderOrder = 1;
    this.root.add(this.halo, this.focus, this.sparks);
  }

  private glint(x: number, y: number, z: number, w: number, h: number, angle: number) {
    this.pose.position.set(x, y, z);
    this.pose.rotation.z = angle;
    this.pose.scale.set(w, h, w);
    this.pose.updateMatrix();
    this.sparks.setMatrixAt(this.sparks.count++, this.pose.matrix);
  }

  update(time: number, highEffects: boolean): void {
    this.root.visible = time > 0 && time < flareDuration;
    if (!this.root.visible) return;

    const open = smoothstep(time, 0, 1.12);
    const charge = smoothstep(time, .69, release);
    const flash = smoothstep(time, 1.49, release) * (1 - smoothstep(time, release, 1.86));
    const recoil = smoothstep(time, release, 2.13);
    const fade = 1 - smoothstep(time, 1.88, flareDuration);
    const radius = .54 + .34 * open + .065 * flash + .14 * recoil;
    const turn = .47 - .44 * time - .56 * charge - .36 * recoil;
    this.halo.scale.setScalar(radius);
    this.halo.rotation.z = turn;
    this.halo.material.opacity = (.74 + .26 * flash) * smoothstep(time, 0, .49) * fade;

    const width = .78 - .4 * charge + .46 * recoil;
    this.focus.scale.set(width, width, .32 + .66 * charge + .32 * flash);
    this.focus.material.opacity = smoothstep(time, .48, 1.02) * (1 - recoil);
    this.focus.visible = this.focus.material.opacity > 0;

    this.sparks.count = 0;
    for (let i = 0; i < 4; i++) {
      const a = turn + (i + .5) * PI / 2;
      const size = (.123 + .054 * flash) * smoothstep(time, 0, .56) * fade;
      this.glint(cos(a) * radius, .93 + sin(a) * radius, -.36, size, size * 1.31, a);
    }
    if (this.focus.visible) {
      for (let i = -1; i <= 1; i += 2) {
        const size = (.074 + .075 * flash) * this.focus.material.opacity;
        this.glint(i * width, 1.12, .78 + .11 * this.focus.scale.z, size, size * 1.5, 0);
      }
      // At discharge a narrow glint crosses the muzzle for a fraction of a second.
      if (flash > 0) this.glint(0, 1.12, .78, .29 * flash, .073 * flash, 0);
    }
    if (highEffects) {
      for (let i = 0; i < 12; i++) {
        const t = (i * .371 + time * .59 + charge * .45) % 1;
        const a = i * 2.4 + t * 1.83;
        const r = 1.21 - .69 * t + .63 * recoil;
        const size = .048 * open * sin(PI * t) * fade;
        this.glint(r * cos(a), .93 + .76 * r * sin(a), -.4 + .92 * t, size, size * 1.64, a);
      }
    }
    this.sparks.instanceMatrix.needsUpdate = true;
  }
}
