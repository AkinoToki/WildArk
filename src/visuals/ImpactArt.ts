import * as THREE from 'three';
import type { ImpactEvent } from '../core/ImpactEvent';

const TAU = 2 * Math.PI;
const { cos, sin } = Math;
const unit = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => 1 - (1 - unit(x)) ** 3;
const up = new THREE.Vector3(0, 1, 0);
const ice = 0x73e6ff, jade = 0x51eb90, gold = 0xffb52d, fire = 0xff5825;
const accents = { cryo: ice, thermal: fire, kinetic: gold, bio: jade };
type V = THREE.Vector3;

// Curves and gradients are rebuilt in a pair of fixed-size CPU buffers. Upload
// only the active prefix, with no per-particle render objects or draw calls.
class Paint {
  private readonly xyz: THREE.BufferAttribute;
  private readonly rgba: THREE.BufferAttribute;
  private readonly palette = new Map<number, THREE.Color>();
  private readonly mesh: THREE.Mesh;
  private readonly offset?: THREE.BufferAttribute;
  private count = 0;

  constructor(scene: THREE.Scene, mist: boolean) {
    const n = mist ? 768 : 12288;
    const geometry = new THREE.BufferGeometry();
    this.xyz = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.rgba = new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', this.xyz);
    geometry.setAttribute('color', this.rgba);
    // View-space brush dabs with overlapping lobes and a warm skyward lip.
    if (mist) {
      this.offset = new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('offset', this.offset);
    }
    const shared = { transparent: true, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false };
    const material = mist ? new THREE.ShaderMaterial({
      ...shared,
      vertexColors: true,
      vertexShader: `
        attribute vec2 offset;
        varying vec2 p;
        varying vec4 ink;
        void main(){
          vec4 pos = modelViewMatrix * vec4(position,1.);
          pos.xy += offset.xy;
          gl_Position = projectionMatrix * pos;
          p = sign(offset.xy);
          ink = color;
          ink.a *= smoothstep(.36, 2.1, -pos.z);
        }`,
      fragmentShader: `
        varying vec2 p;
        varying vec4 ink;
        void main(){
          vec2 q = vec2(p.x+.14*p.y, p.y);
          float d = min(length(q+vec2(.17,.02)), length(q-vec2(.28,.18))+.19);
          d = min(d,length(q-vec2(.37,-.18))+.32);
          d += .035*sin(13.*q.x+7.*q.y);
          float a = 1.-smoothstep(.59,.87,d);
          float light = smoothstep(.15,.3,p.y+.27*p.x+.32*d);
          vec3 lit = ink.rgb * mix(vec3(.62,.7,.84),vec3(1.32,1.21,1.12),light);
          gl_FragColor = vec4(lit,ink.a*a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }) : new THREE.MeshBasicMaterial({ ...shared, vertexColors: true });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = mist ? 'Impact / haze' : 'Impact / strokes';
    this.mesh.frustumCulled = this.mesh.visible = false;
    this.mesh.renderOrder = mist ? 2 : 3;
    scene.add(this.mesh);
  }

  private vertex(p: V, offset: V, width: number, color: number, glow: number, alpha: number) {
    const i = this.count++;
    this.xyz.setXYZ(i, p.x + offset.x * width, p.y + offset.y * width, p.z + offset.z * width);
    let c = this.palette.get(color);
    if (!c) {
      c = new THREE.Color(color);
      this.palette.set(color, c);
    }
    this.rgba.setXYZW(i, c.r * glow, c.g * glow, c.b * glow, alpha);
  }

  strip(a: V, b: V, axis: V, w: number, end: number, tint: number, glow: number, alpha: number,
    tip = tint, edge = axis) {
    if (alpha <= .001 || this.count + 6 > this.xyz.count) return;
    this.vertex(a, axis, -w, tint, glow, alpha);
    this.vertex(a, axis, w, tint, glow, alpha);
    this.vertex(b, edge, end, tip, glow, alpha);
    this.vertex(b, edge, end, tip, glow, alpha);
    this.vertex(b, edge, -end, tip, glow, alpha);
    this.vertex(a, axis, -w, tint, glow, alpha);
  }

  dab(p: V, w: number, h: number, tint: number, alpha: number) {
    if (!this.offset || alpha <= .001 || this.count + 6 > this.xyz.count) return;
    for (let i = 0; i < 6; i++) {
      this.offset.setXY(this.count, i === 0 || i > 3 ? -w : w, i < 2 || i === 5 ? -h : h);
      this.vertex(p, up, 0, tint, 1, alpha);
    }
  }

  private upload(attr: THREE.BufferAttribute) {
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, this.count * attr.itemSize);
    attr.needsUpdate = true;
  }

  flush() {
    this.mesh.visible = this.count > 0;
    this.mesh.geometry.setDrawRange(0, this.count);
    if (this.count) {
      this.upload(this.xyz);
      this.upload(this.rgba);
      if (this.offset) this.upload(this.offset);
    }
    this.count = 0;
  }
}

const castLifetime = { thermal: .78, kinetic: .3, cryo: 1.05, bio: 1.12 };
const lifetime = {
  explosion: 2.2, land: .85, shatter: 1.05, release: .49, charge: .3, melee: .3,
  reflect: .3, returnHit: .3, reflex: .3,
};
type Mark = ImpactEvent & { age: number, real: number, duration: number, seed: number };

/** Composes contacts in world space. White accents use real time, aftereffects
 * stay attached to the simulation even during a reflex dodge. */
export class ImpactArt {
  private readonly paint: Paint;
  private readonly mist: Paint;
  private readonly marks: Mark[] = [];
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly u = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private readonly frame = new THREE.Quaternion();
  private seed = 0;
  private high = true;

  constructor(scene: THREE.Scene) {
    this.paint = new Paint(scene, false);
    this.mist = new Paint(scene, true);
  }

  setQuality(high: boolean) { this.high = high; }

  reset() {
    this.marks.length = this.seed = 0;
    this.paint.flush();
    this.mist.flush();
  }

  emit(event: ImpactEvent) {
    const { kind, phase } = event;
    const duration = kind === 'cast' ? castLifetime[phase] : lifetime[kind];
    const direction = event.direction?.clone().normalize();
    // Newest contacts get the first budget for marks and vertices during a chain.
    this.marks.unshift({
      ...event, position: event.position.clone(), direction, age: 0, real: 0,
      duration, seed: (++this.seed * 2.4) % TAU
    });
    if (this.marks.length > 12) this.marks.pop();
  }

  update(dt: number, realDt: number) {
    for (let i = this.marks.length - 1; i >= 0; --i) {
      const mark = this.marks[i];
      mark.age += dt;
      mark.real += realDt;
      if (mark.age >= mark.duration) this.marks.splice(i, 1);
    }
    for (const m of this.marks) {
      const r = Math.max(.35, m.radius);
      const tint = m.kind === 'reflect' ? 0x4bffff : accents[m.phase];
      if (m.kind !== 'land') this.flash(m, tint);
      if (m.kind === 'explosion') {
        this.front(m, r, .68, fire);
        this.flame(m, r);
        this.drift(m, r, 'smoke');
      } else if (m.kind === 'land') {
        this.front(m, r, .42, 0xffefbb);
        this.drift(m, r, 'dust');
      } else if (m.kind === 'shatter' || (m.kind === 'cast' && m.phase === 'cryo')) {
        this.needles(m, Math.min(3.4, r));
        this.drift(m, Math.min(3.4, r), 'frost');
      } else if (m.kind === 'cast' && m.phase === 'bio') {
        this.sprout(m, Math.min(3.7, r));
      } else if (m.kind === 'cast' && m.phase === 'thermal') {
        this.flame(m, Math.min(1.9, r));
      } else {
        this.rays(m, tint);
      }
    }
    this.paint.flush();
    this.mist.flush();
  }

  // Two tapered bands. The leading rim is tilted up to read at grazing angles.
  private front(m: Mark, radius: number, life: number, tint: number) {
    const { a, b, u, v } = this;
    const n = this.high ? 64 : 40;
    for (let ring = 0; ring < 2; ++ring) {
      const t = (m.age - ring * .065) / life;
      if (t < 0 || t >= 1) continue;
      const r = radius * (.1 + .9 * t * (2 - t)) * (1 - .16 * ring);
      const width = (.055 + .017 * radius) * (1 - t);
      const y = .24 + .08 * sin(Math.PI * t);
      let priorWidth = 0;
      for (let i = 0; i <= n; ++i) {
        const theta = i / n * TAU + m.seed + ring * 1.2;
        v.set(cos(theta), 0, sin(theta));
        b.copy(m.position).addScaledVector(v, r);
        b.y += y + .037 * sin(7 * theta);
        v.y = ring ? -.37 : .91;
        const fade = unit(.62 + .73 * sin(theta * 5 + ring) + .31 * cos(theta * 9));
        if (i) this.paint.strip(a, b, u, priorWidth, width * fade, ring ? 0xffe399 : tint, ring ? 2 : 2.7,
          (1 - t) * (.45 + m.strength * .52), ring ? 0xffefca : tint, v);
        priorWidth = width * fade;
        a.copy(b);
        u.copy(v);
      }
    }
  }

  private flash(m: Mark, tint: number) {
    const k = 1 - unit(m.real / (m.kind === 'explosion' ? .14 : .092));
    if (!k) return;
    const width = (.38 + .68 * m.strength) * k;
    const { a, b, u } = this;
    for (let i = 0; i < 6; ++i) {
      const t = m.seed + i * TAU / 6;
      u.set(-sin(t), .32, cos(t));
      a.copy(m.position);
      a.y += .1;
      b.copy(a).addScaledVector(this.axis.set(cos(t), i % 2 ? .22 : 1.28, sin(t)), width);
      this.paint.strip(a, b, u, .32 * width, 0, 0xfffdeb, 4, k, tint);
    }
  }

  private flame(m: Mark, radius: number) {
    const { a, b, u } = this;
    const n = this.high ? 12 : 8;
    for (let i = 0; i < n; ++i) {
      const s = i * .347 % 1;
      const t = m.age / ((.44 + .34 * s) * (.55 + .45 * m.strength));
      if (t >= 1) continue;
      const theta = m.seed + i * 2.4;
      const spread = radius * (.18 + .34 * (1 - s)) * ease(t * 1.9);
      const height = radius * (.14 + .33 * s) * (.16 + .84 * ease(4 * t));
      const w = radius * (.13 + .078 * s) * (.44 + .56 * ease(5 * t)) * (1 - t);
      const dx = cos(theta), dz = sin(theta);
      a.copy(m.position);
      a.y += height * t * .37;
      // A broad, low flame mass survives between the sharper rising tongues.
      const cloud = w * 1.65;
      this.axis.set(dx * spread * .62, .24 * height + height * t * .53, dz * spread * .62).add(m.position);
      this.mist.dab(this.axis, cloud, cloud * (.58 + .42 * s), i % 2 ? 0xff590a : 0xff7920, 1 - t);
      u.set(-dz, 0, dx);
      for (let j = 1; j <= 4; j++) {
        const f = j / 4, curl = sin(8 * f - t * 6 + i) * f * w * .78;
        b.set(dx * spread * f + curl, height * (.37 * t + f), dz * spread * f - curl * .4).add(m.position);
        const start = j === 1 ? w * .62 : w * (1.25 - f);
        this.paint.strip(a, b, u, start, w * (1 - f), j === 1 ? 0xffaf24 : 0xff4a0e,
          1.73, 1 - t * t, 0xff2704);
        if (j < 3) this.paint.strip(a, b, u, start * .53, w * (1 - f) * .53, 0xfff2a0,
          2.6, (1 - t) ** 2, 0xffac27);
        a.copy(b);
      }
      a.addScaledVector(u, .14 * radius * s);
      a.y += t * .95;
      b.copy(a).addScaledVector(up, w * (.08 + .48 * s));
      this.paint.strip(a, b, u, w * .066, 0, 0xffbd3e, 3, 1 - t);
    }
  }

  private drift(m: Mark, radius: number, kind: 'smoke' | 'frost' | 'dust') {
    const smoke = kind === 'smoke', frost = kind === 'frost';
    const n = this.high ? 10 : 6;
    for (let i = 0; i < n; ++i) {
      const s = i * .347 % 1;
      const delay = smoke ? .21 + .24 * s : .026 * s;
      const t = (m.age - delay) / (m.duration - delay);
      if (t <= 0) continue;
      const theta = m.seed + i * 2.4;
      const reach = radius * (smoke ? .13 + .31 * s : .43 + .58 * s) * ease(t * 1.9);
      const lift = smoke ? radius * (.12 + (.29 + .68 * s) * t) : .13 + t * (frost ? .12 : .52);
      this.a.set(cos(theta) * reach + t * (smoke ? 1.3 : .34), lift, sin(theta) * reach - t * .44).add(m.position);
      const w = (.12 + radius * (.14 + .14 * s)) * ease((smoke ? 8 : 6) * t) * (.77 + .62 * t);
      const hue = smoke ? (i % 2 ? 0x786356 : 0x57515a) : frost ? 0xb8eafa : 0xd9bb8b;
      this.mist.dab(this.a, w, w * (smoke ? .96 : frost ? .31 : .54), hue,
        (smoke ? .65 : .54) * ease(8 * t) * (1 - t) ** 1.35);
    }
  }

  private needles(m: Mark, radius: number) {
    const { a, b, u } = this;
    const n = this.high ? 18 : 10;
    for (let i = 0; i < n; i++) {
      const s = i * .347 % 1;
      const t = m.age / (.45 + s * .42);
      if (t >= 1) continue;
      const angle = i * 2.4 + m.seed;
      const dx = cos(angle), dz = sin(angle);
      const r = radius * (.15 + .84 * (i * .732 % 1)) * ease(t * 1.7);
      const h = radius * (.31 + .51 * s) * sin(t * Math.PI);
      const length = radius * (.14 + .32 * s) * (1 - t);
      a.set(dx * r, h, dz * r).add(m.position);
      b.set(dx, 1.4 - 2 * t, dz).multiplyScalar(length).add(a);
      u.set(-dz, .36, dx);
      this.v.copy(a).lerp(b, -.3);
      this.paint.strip(this.v, a, u, 0, .26 * length, 0x368fdb, 1.48, 1 - t, ice);
      this.paint.strip(a, b, u, .26 * length, 0, i % 2 ? 0x00abfc : 0x4276f6, 1.64, 1 - t, 0xf7ffff);
      this.paint.strip(a, b, u, .059 * length, 0, 0xe0faff, 2.75, 1 - t);
    }
  }

  private sprout(m: Mark, radius: number) {
    const { a, b, u } = this;
    const n = this.high ? 7 : 5;
    for (let i = 0; i < n; ++i) {
      const t = unit((m.age - .13 * (i * .347 % 1)) / .98);
      if (!t) continue;
      const angle = m.seed + i * 2.4;
      const fade = 1 - unit((t - .38) * 1.62);
      a.copy(m.position);
      for (let j = 1; j <= 10; ++j) {
        const f = j * .1;
        const growth = ease((ease(t * 1.38) - f + .1) * 10);
        if (!growth) break;
        const theta = angle + sin(f * 5) * .27;
        const r = radius * f * (.62 + .38 * (i % 2));
        const lift = .24 + f ** 3 * (i % 3 + 1) * (.42 + t * .24);
        b.set(r * cos(theta), lift, r * sin(theta)).add(m.position);
        b.lerp(a, 1 - growth);
        u.set(-sin(theta), .53, cos(theta));
        const w = .073 * (1.3 - f);
        this.paint.strip(a, b, u, w, w * .8, 0x0ca563, 1.44, fade, 0xb7ff85);
        if (j % 3 === 0) {
          const size = growth * fade;
          this.axis.copy(b).addScaledVector(u, (j % 2 ? -.36 : .36) * size);
          this.axis.y += .24 * size;
          this.v.lerpVectors(b, this.axis, .44);
          this.paint.strip(b, this.v, up, 0, .125 * size, 0x168259, 1.2, fade, jade);
          this.paint.strip(this.v, this.axis, up, .125 * size, 0, jade, 1.45, fade, 0xe3ffad);
        }
        a.copy(b);
      }
    }
  }

  private rays(m: Mark, tint: number) {
    const release = m.kind === 'release';
    const inward = m.kind === 'charge';
    const t = unit(m.age / m.duration);
    if (t >= 1) return;
    const { a, b, u, frame } = this;
    frame.setFromUnitVectors(up, m.direction?.lengthSq() ? m.direction : up);
    // Brief cross in the return plane makes the exact reflection point legible.
    if (m.kind === 'reflect') {
      const k = 1 - unit(m.real / .165);
      for (let j = 0; k > 0 && j < 4; ++j) {
        const theta = j * Math.PI / 2 + .57;
        u.set(-sin(theta), 0, cos(theta)).applyQuaternion(frame);
        b.set(cos(theta), 0, sin(theta)).applyQuaternion(frame).multiplyScalar(k * (j % 2 ? 1.1 : 2.25));
        b.add(m.position);
        this.paint.strip(m.position, b, u, .16 * k, 0, 0xf3ffff, 4, k, tint);
      }
    }
    const n = this.high ? 12 : 8;
    for (let i = 0; i < n; ++i) {
      const s = (i * .347) % 1;
      const angle = m.seed + i * TAU / n;
      const x = cos(angle), z = sin(angle);
      const reach = (.54 + m.strength) * (.55 + s);
      const r = inward ? 1.74 * (1 - t) : release ? reach * .55 : reach * ease(t);
      const h = release ? ease(t) * reach * 2.6 : 0;
      const length = (release ? 1.85 : .52) * reach * (1 - t);
      u.set(-z, 0, x).applyQuaternion(frame);
      a.set(x * r, h, z * r).applyQuaternion(frame).add(m.position);
      b.set(release ? 0 : x, release ? 1 : .28, release ? 0 : z).applyQuaternion(frame)
        .multiplyScalar(length).add(a);
      this.paint.strip(a, b, u, (release ? .082 : .052) * (1 - t), 0, i % 3 ? tint : 0xfff1b8, 3, 1 - t, 0xffffff);
    }
  }
}
