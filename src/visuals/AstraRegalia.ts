import * as THREE from 'three';
import { flareDuration, flareRelease } from '../combat/AstraBrain';

const { sin, cos, PI } = Math;
const { smoothstep } = THREE.MathUtils;

// WA_Crystal_*_02 pivots at the clasp. These are the distal vertices of the
// four painted pendants in each joint's own bind space, before rig scaling.
const tips = [
  ['OuterL', .0007, .2368, -.0058],
  ['InnerL', .0076, .3117, -.0205],
  ['OuterR', -.0007, .2368, -.0058],
  ['InnerR', -.0093, .3125, -.0207],
] as const;
const klein = new THREE.Color(0x002fa7);
const azure = new THREE.Color(0x1e64ff);
const ice = new THREE.Color(0x75e6ff).multiplyScalar(1.6);
const pearl = new THREE.Color(0xe0e7ff).multiplyScalar(2.3);

function paint() {
  return new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    forceSinglePass: true, toneMapped: false,
  });
}

// Two intersecting facets keep the glints legible when circling the boss.
function star() {
  const xyz: number[] = [], rgb: number[] = [];
  for (let i = 0; i < 8; i++) {
    const a = i * PI / 4, b = (i + 1) * PI / 4;
    const r = i % 2 ? .27 : 1, s = i % 2 ? 1 : .27;
    xyz.push(0, 0, .18, cos(a)*r, sin(a)*r, 0, cos(b)*s, sin(b)*s, 0,
      0, 0, 0, 0, sin(a)*r, cos(a)*r, 0, sin(b)*s, cos(b)*s);
    for (const c of [pearl, i % 2 ? azure : ice, klein, ice, azure, klein]) rgb.push(c.r, c.g, c.b);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  shape.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  return shape;
}

function infinity(target: THREE.Vector3, a: number) {
  return target.set(cos(a), .31 * sin(2*a), .07 * sin(a));
}

// A blue ink edge, hot silver thread and a softer trailing veil. The ribbon
// twists where the two loops cross, behind the head and the casting halo.
function sigil() {
  const xyz: number[] = [], rgba: number[] = [], indices: number[] = [];
  const point = new THREE.Vector3();
  const colors = [klein, klein, ice, pearl, azure, azure];
  const widths = [-1, -.66, -.13, .07, .36, 1.7];
  const alpha = [0, .93, .97, .96, .64, 0];
  const n = colors.length;
  for (let i = 0; i <= 128; i++) {
    const a = i * PI / 64;
    infinity(point, a);
    const dx = -.62 * cos(2*a), dy = -sin(a);
    const w = (.027 + .02 * cos(a)**2) / Math.hypot(dx, dy);
    for (let j = 0; j < n; j++) {
      const k = i*n + j, c = colors[j];
      xyz.push(point.x + dx*w*widths[j], point.y + dy*w*widths[j], point.z);
      rgba.push(c.r, c.g, c.b, alpha[j]);
      if (i && j) indices.push(k-n-1, k-n, k, k-n-1, k, k-1);
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  shape.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
  shape.setIndex(indices);
  return new THREE.Mesh(shape, paint());
}

const steps = 12;
function trails() {
  const shape = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array(tips.length * steps * 3 * 3), 3);
  const rgba: number[] = [], indices: number[] = [];
  for (let i = 0; i < tips.length; i++) {
    for (let j = 0; j < steps; j++) {
      const fade = (1-j/(steps-1))**1.5;
      const c = ice.clone().lerp(azure, 1-fade);
      rgba.push(klein.r, klein.g, klein.b, .97*fade, c.r, c.g, c.b, fade, azure.r, azure.g, azure.b, 0);
      const k = (i*steps+j)*3;
      if (j) indices.push(k-3, k-2, k, k, k-2, k+1, k-2, k-1, k+1, k+1, k-1, k+2);
    }
  }
  shape.setAttribute('position', positions.setUsage(THREE.DynamicDrawUsage));
  shape.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
  shape.setIndex(indices);
  const mesh = new THREE.Mesh(shape, paint());
  mesh.frustumCulled = false;
  return mesh;
}

/** Reads the mixed pose after AstraRig.update. All four wakes share one
 * streaming buffer. The same star batch is reused in world space on defeat. */
export class AstraRegalia {
  private readonly joints;
  private readonly halo = sigil();
  private readonly wakes = trails();
  private readonly stars = new THREE.InstancedMesh(star(), paint(), 120);
  private readonly pose = new THREE.Object3D();
  private readonly inverse = new THREE.Matrix4();
  private readonly point = new THREE.Vector3();
  private clock = 0;
  private opening = 0;
  private rain = 0;

  constructor(private readonly rig: THREE.Object3D) {
    this.joints = tips.map(([side, x, y, z]) => ({
      joint: rig.getObjectByName('WA_Crystal_' + side + '_02'),
      tip: new THREE.Vector3(x, y, z),
      history: Array.from({length: steps}, () => new THREE.Vector3()),
    }));
    this.halo.name = 'Astra · Infinity';
    this.halo.position.set(0, .81, -.39);
    this.wakes.name = 'Astra · Crystal trails';
    this.stars.name = 'Astra · Stars';
    // Tint the four crystal glints and vary the falling stars. Keep the two
    // leading lights on the infinity loop white even with reduced effects.
    const white = new THREE.Color(0xffffff), crystal = new THREE.Color(0x6e9eff);
    for (let i = 0; i < this.stars.count; i++) {
      this.stars.setColorAt(i, i < 4 ? crystal : i < 14 || i % 4 === 0 ? white : i % 4 === 1 ? crystal : azure);
    }
    this.stars.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.stars.frustumCulled = false;
    this.stars.renderOrder = 1;
    rig.add(this.halo, this.wakes, this.stars);
    this.reset();
  }

  reset() {
    this.clock = this.opening = this.rain = 0;
    this.halo.visible = this.wakes.visible = this.stars.visible = false;
    this.stars.count = 0;
    this.stars.position.set(0, 0, 0);
    if (this.stars.parent !== this.rig) this.rig.add(this.stars);
  }

  private glint(size: number, stretch: number, angle: number) {
    this.pose.position.copy(this.point);
    this.pose.rotation.z = angle;
    this.pose.scale.set(size, size*stretch, size);
    this.pose.updateMatrix();
    this.stars.setMatrixAt(this.stars.count++, this.pose.matrix);
  }

  update(dt: number, phase: number, flareTime: number, stunned: boolean, highEffects: boolean) {
    this.clock += dt;
    this.opening = phase === 3 && !stunned ? Math.min(1, this.opening + dt*2.5) : 0;
    const open = smoothstep(this.opening, 0, 1);
    const charge = stunned ? 0 : smoothstep(flareTime, 0, flareRelease) * (1-smoothstep(flareTime, 1.85, flareDuration));
    const power = Math.max(charge, .68*open);
    this.stars.count = 0;
    this.halo.visible = open > 0;
    this.stars.visible = power > 0;
    if (!power) {
      this.wakes.visible = false;
      return;
    }
    const resume = !this.wakes.visible || dt > .1;
    this.wakes.visible = highEffects;
    this.wakes.material.opacity = power;
    this.stars.material.opacity = Math.min(1, 1.6*power);
    this.rig.updateWorldMatrix(true, false);
    this.inverse.copy(this.rig.matrixWorld).invert();
    const positions = this.wakes.geometry.getAttribute('position');
    const follow = 1 - Math.exp(-48 * dt);
    for (let i = 0; i < this.joints.length; i++) {
      const { joint, tip, history } = this.joints[i];
      if (!joint) continue;
      const p = joint.localToWorld(this.point.copy(tip));
      const restart = resume || p.distanceToSquared(history[0]) > 4;
      history[0].copy(p);
      p.applyMatrix4(this.inverse);
      const pulse = sin(5*this.clock + i*2.4);
      this.glint(power*(.058+.012*pulse+.023*charge), 1.48, .23*pulse);
      if (!highEffects) continue;
      // A damped chain of world-space samples plus a lateral updraft makes
      // the four wakes separate even when hovering at the apex of the cast.
      const side = i < 2 ? 1 : -1;
      const outer = i % 2 === 0;
      for (let j = 0; j < steps; j++) {
        const sample = history[j];
        if (restart) sample.copy(history[0]);
        else if (j) sample.lerp(history[j-1], follow);
        const t = j/(steps-1);
        p.copy(sample).applyMatrix4(this.inverse);
        p.x += side * power * t * (outer ? .55 : .42);
        p.y += power*t*t*(outer ? .42 : .13) + .03*t*sin(5*this.clock-4*t+i);
        p.z -= .2*t;
        const w = (.026 + .022*charge)*(1-.88*t);
        const k = 3*(i*steps+j);
        positions.setXYZ(k, p.x, p.y-w, p.z);
        positions.setXYZ(k+1, p.x, p.y, p.z);
        positions.setXYZ(k+2, p.x, p.y+2*w, p.z);
      }
    }
    if (highEffects) positions.needsUpdate = true;
    if (open) {
      this.halo.scale.setScalar(open*(1+.12*charge));
      this.halo.rotation.z = .18*this.clock;
      this.halo.position.y = .81 + .27*sin(this.halo.rotation.z)**2;
      this.halo.material.opacity = .9*open;
      this.halo.updateMatrix();
      const count = highEffects ? 10 : 2;
      for (let i = 0; i < count; i++) {
        const t = i*2*PI/count + this.clock*.64;
        infinity(this.point, t).applyMatrix4(this.halo.matrix);
        this.glint(open*(i % (count/2) ? .038 : .117), 1.4, -this.clock*.4);
      }
    }
    this.stars.instanceMatrix.needsUpdate = true;
  }

  defeat(scene: THREE.Object3D, center: THREE.Vector3, highEffects: boolean) {
    this.reset();
    scene.add(this.stars);
    this.stars.position.copy(center);
    this.stars.count = highEffects ? 120 : 28;
    this.stars.visible = true;
    this.tickDefeat(0);
  }

  tickDefeat(dt: number) {
    if (!this.stars.visible || this.stars.parent === this.rig) return;
    this.rain += dt;
    if (this.rain >= 2.6) return this.reset();
    const collapse = 1 - smoothstep(this.rain, 0, .25);
    const t = Math.max(0, this.rain - .25);
    this.stars.material.opacity = 1-smoothstep(t, 1.4, 2.35);
    const count = this.stars.count;
    this.stars.count = 0;
    for (let i = 0; i < count; i++) {
      // Golden-angle distribution over a sphere. A slowly twisting burst
      // inherits its initial directions, then falls back under gravity.
      const a = i*2.39996 + collapse + .33*t;
      const h = 1 - (2*i+1)/count, radius = .36+.64*((i*.75488) % 1);
      const r = radius*Math.sqrt(1-h*h)*(collapse + 7*(1-Math.exp(-2*t)));
      const y = radius*h*collapse + (8+5*radius*h)*t - 6*t*t;
      this.point.set(r*cos(a), y, r*sin(a));
      this.glint(.034+.078*((i*.56984) % 1), 1.22+2.3*smoothstep(t, .5, 1.6), .4*sin(a+2*t));
    }
    this.stars.instanceMatrix.needsUpdate = true;
  }
}
