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
      this.offset = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('offset', this.offset);
    }
    const shared = { transparent: true, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false };
    const material = mist ? new THREE.ShaderMaterial({
      ...shared,
      vertexColors: true,
      vertexShader: `
        attribute vec3 offset;
        varying vec2 p;
        varying float heat;
        varying vec4 ink;
        void main(){
          vec4 pos = modelViewMatrix * vec4(position,1.);
          pos.xy += offset.xy;
          gl_Position = projectionMatrix * pos;
          p = sign(offset.xy);
          heat = offset.z;
          ink = color;
          ink.a *= smoothstep(.36, 2.1, -pos.z);
        }`,
      fragmentShader: `
        varying vec2 p;
        varying float heat;
        varying vec4 ink;
        void main(){
          if (heat > 0.) {
            // Hook the upper lip of a rolling flame as it breaks away from
            // the hot core. All lobes in the burst share the smoke batch.
            float y = .5 + .5*p.y;
            float x = p.x + (.08+.19*y)*sin(7.*y-heat);
            float core = .74-length(vec2(x*(1.04+y*y),p.y+.12));
            core += .14*y*sin(12.*x-heat*.4+6.*y);
            float flame = smoothstep(-.044,.024,core);
            float glow = max(0.,1.-dot(p,p));
            vec3 lit = mix(ink.rgb, vec3(3.8,.89,.024), smoothstep(.015,.23,core));
            lit += vec3(1.1,1.57,.42)*smoothstep(.26,.39,core);
            gl_FragColor = vec4(lit, ink.a*min(1.,flame+.5*glow));
          } else {
            vec2 q = vec2(p.x+.14*p.y, p.y);
            float d = min(length(q+vec2(.17,.02)), length(q-vec2(.28,.18))+.19);
            d = min(d,length(q-vec2(.37,-.18))+.32);
            d += .035*sin(13.*q.x+7.*q.y);
            float a = 1.-smoothstep(.59,.87,d);
            float light = smoothstep(.15,.3,p.y+.27*p.x+.32*d);
            vec3 lit = ink.rgb * mix(vec3(.62,.7,.84),vec3(1.32,1.21,1.12),light);
            gl_FragColor = vec4(lit,ink.a*a);
          }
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
    tip = tint, edge = axis, gradient: 'along' | 'across' = 'along') {
    if (alpha <= .001 || this.count + 6 > this.xyz.count) return;
    this.vertex(a, axis, -w, tint, glow, alpha);
    this.vertex(a, axis, w, gradient === 'across' ? tip : tint, glow, alpha);
    this.vertex(b, edge, end, tip, glow, alpha);
    this.vertex(b, edge, end, tip, glow, alpha);
    this.vertex(b, edge, -end, gradient === 'across' ? tint : tip, glow, alpha);
    this.vertex(a, axis, -w, tint, glow, alpha);
  }

  // Split the silhouette along its spine. A hard change in value there
  // gives a shard or folded leaf a lit face even against a bright sky.
  fold(base: V, shoulder: V, tip: V, axis: V, w: number, shadow: number, light: number, edge: number, alpha: number) {
    if (alpha <= .001 || this.count + 12 > this.xyz.count) return;
    for (let side = -1; side <= 1; side += 2) {
      const face = side < 0 ? shadow : light;
      this.vertex(base, axis, 0, shadow, .92, alpha);
      this.vertex(shoulder, axis, side * w, face, 1.1, alpha);
      this.vertex(shoulder, axis, 0, face, 1.8, alpha);
      this.vertex(shoulder, axis, 0, face, 1.8, alpha);
      this.vertex(shoulder, axis, side * w, face, 1.1, alpha);
      this.vertex(tip, axis, 0, edge, 2.4, alpha);
    }
  }

  dab(p: V, w: number, h: number, tint: number, alpha: number, heat = 0) {
    if (!this.offset || alpha <= .001 || this.count + 6 > this.xyz.count) return;
    for (let i = 0; i < 6; i++) {
      this.offset.setXYZ(this.count, i === 0 || i > 3 ? -w : w, i < 2 || i === 5 ? -h : h, heat);
      this.vertex(p, up, 0, tint, heat ? 2.2 : 1, alpha);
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
  reflect: .3, returnHit: .3, hurt: .25, reflex: .3,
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
      const tint = m.kind === 'hurt' ? 0xff6844 : m.kind === 'reflect' ? 0x4bffff : accents[m.phase];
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

  // Break the pressure front into swept brush marks. Displace the trailing
  // edge more than the crest so the radius of the hit stays readable.
  private front(m: Mark, radius: number, life: number, tint: number) {
    const { a, b, u, v } = this;
    const n = this.high ? 64 : 40;
    for (let ring = 0; ring < 2; ++ring) {
      const t = (m.age - ring * .065) / life;
      if (t < 0 || t >= 1) continue;
      const r = radius * (.1 + .9 * t * (2 - t)) * (1 - .16 * ring);
      const width = (.055 + .017 * radius) * (1 - t);
      const y = .2 + .13 * sin(Math.PI * t);
      const hot = m.kind === 'explosion';
      const edge = hot && !ring ? 0xffca54 : 0xffefca;
      let priorWidth = 0;
      for (let i = 0; i <= n; ++i) {
        const theta = i / n * TAU + m.seed + ring * 1.2 + (.65 - ring) * t;
        const crest = sin(4 * theta + m.seed) + .49 * sin(7 * theta + 3 * t);
        const weight = unit(.42 + .84 * crest);
        v.set(cos(theta), 0, sin(theta));
        b.copy(m.position).addScaledVector(v, r - width * (ring ? 1.9 : .45) * crest);
        b.y += width * crest + y;
        v.y = ring ? -.32 : .79;
        const stroke = width * weight * (ring ? .47 : 1);
        if (i && (priorWidth || stroke)) this.paint.strip(a, b, u, priorWidth, stroke,
          ring ? 0xffe399 : tint, ring ? 2 : 2.7, (1 - t) * (.45 + m.strength * .52), edge, v, 'across');
        priorWidth = stroke;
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
    const n = this.high ? 8 : 5;
    for (let i = 0; i < n; ++i) {
      const s = i * .618 % 1;
      const t = (m.age - .056 * s) / ((.44 + .27 * s) * (.55 + .45 * m.strength));
      if (t < 0 || t >= 1) continue;
      const theta = m.seed + i * 2.4;
      const spread = radius * (.13 + .39 * (1 - s)) * ease(t * 2);
      const height = radius * (.15 + .37 * s) * ease(3 * t);
      const w = radius * (.145 + .094 * s) * ease(6 * t) * (1 - t);
      const dx = cos(theta), dz = sin(theta);
      a.copy(m.position);
      a.y += height * t * .37;
      // A broad, low flame mass survives between the sharper rising tongues.
      const cloud = w * 1.85;
      this.axis.set(dx * spread * .69, height * (.33 + t * .61), dz * spread * .69).add(m.position);
      this.mist.dab(this.axis, cloud, cloud * (.78 + .64 * s), i % 2 ? 0xfe3811 : 0xff690a,
        1 - t * t, theta + t * 10);
      // Long tapered sparks rise out of the rolling cloud.
      u.set(-dz, 0, dx);
      let width = 0;
      for (let j = 1; j <= 6; j++) {
        const f = j / 6, curl = sin(7 * f - t * 8 + i) * f * w * .54;
        const r = spread * f * (1.96 - .86 * f);
        b.set(dx * r - dz * curl + t * f * .63, height * (.37 * t + f), dz * r + dx * curl).add(m.position);
        const next = .134 * w * sin(f * Math.PI);
        this.paint.strip(a, b, u, width, next, j <= 3 ? 0xffe787 : 0xffa826, 2.6,
          (1 - t) ** 1.3, j < 3 ? 0xffe787 : j < 6 ? 0xffa826 : 0xff3806);
        width = next;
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
    const { a, b, u, v } = this;
    const n = this.high ? 13 : 8;
    for (let i = 0; i < n; i++) {
      const s = i * .618 % 1;
      // A spreading fracture throws the long facets first. Shorter chips
      // arrive behind them, with a glint as they roll through the apex.
      const t = (m.age - (1 - s) * .084) / (.43 + s * .44);
      if (t < 0 || t >= 1) continue;
      const angle = i * 2.4 + m.seed;
      const dx = cos(angle), dz = sin(angle);
      const rise = 4 * t * (1 - t);
      const r = radius * (.24 + .68 * (i * .732 % 1)) * ease(t * 1.3);
      const h = radius * (.24 + .46 * s) * rise;
      const length = radius * (.13 + .34 * s) * (1 - t) * ease(9 * t);
      a.set(dx * r, h, dz * r).add(m.position);
      b.set(dx, 1.53 - 2.51 * t, dz).multiplyScalar(length).add(a);
      u.set(-dz, .46 * sin(t * 6 + angle), dx);
      v.copy(a).lerp(b, -.39);
      this.paint.fold(v, a, b, u, .235 * length, 0x2663b8, ice, 0xf7ffff, 1 - t * t);
      this.paint.strip(a, b, u, .039 * length, 0, 0xf0feff, 3.2, 1 - t);
      const shine = unit(1 - Math.abs(t - .43) * 7);
      if (i % 2 && shine > 0) {
        const span = length * .47 * shine;
        v.copy(b).addScaledVector(up, span);
        this.axis.copy(b).addScaledVector(up, -span);
        this.paint.fold(v, b, this.axis, u, span * .155, ice, 0xffffff, ice, shine);
        v.copy(b).addScaledVector(u, span * .71);
        this.axis.copy(b).addScaledVector(u, -span * .71);
        this.paint.fold(v, b, this.axis, up, span * .126, ice, 0xffffff, ice, shine);
      }
    }
  }

  private sprout(m: Mark, radius: number) {
    const { a, b, u } = this;
    const n = this.high ? 6 : 4;
    for (let i = 0; i < n; ++i) {
      const t = unit((m.age - .13 * (i * .347 % 1)) / .98);
      if (!t) continue;
      const angle = m.seed + i * 2.4;
      const fade = 1 - THREE.MathUtils.smoothstep(t, .37, 1);
      a.copy(m.position);
      let width = .089;
      for (let j = 1; j <= 10; ++j) {
        const f = j * .1;
        const growth = unit((ease(t * 1.38) - f + .1) * 10);
        if (!growth) break;
        const theta = angle + sin(f * 5 - .5 * t) * .27;
        const r = radius * f * (.62 + .38 * (i % 2));
        const lift = .24 + f ** 3 * (i % 3 + 1) * (.42 + t * .24);
        b.set(r * cos(theta), lift, r * sin(theta)).add(m.position);
        b.lerp(a, 1 - growth);
        this.v.set(-sin(theta), .49, cos(theta));
        if (j === 1) u.copy(this.v);
        const next = .09 * (1 - .91 * f);
        this.paint.strip(a, b, u, width, next, j < 7 ? 0x0d9859 : jade,
          1.45, fade, j < 6 ? 0x0d9859 : j < 10 ? jade : 0xedff91, this.v);
        width = next;
        u.copy(this.v);
        if ((j === 5 || j === 8 || j === 10) && t > f * .33) {
          // Open the blades after the stem has passed. Their ridge catches
          // the light, and the tip curls back as the growth recedes.
          const size = ease((t - f * .33) * 4.4) * growth * fade;
          const side = j === 8 ? -1 : 1;
          this.axis.copy(b).addScaledVector(u, side * .45 * size);
          this.axis.y += (.48 - .23 * side + .15 * sin(7 * t + i)) * size;
          this.v.lerpVectors(b, this.axis, .43);
          this.v.y -= .079 * size;
          const normal = a.set(cos(theta), .56, sin(theta));
          this.paint.fold(b, this.v, this.axis, normal, .18 * size, 0x04805c,
            j === 10 ? 0xc3ed44 : 0x78e250, 0xf1ffab, fade);
          this.paint.strip(b, this.axis, normal, .027 * size, 0, 0xebffae, 2.35, fade);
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
    // A pair of vanes travel down the stored impulse vector, wider at the
    // launch point and tapering into the departing object.
    if (release) {
      const size = .48 + m.strength * .63;
      const count = this.high ? 12 : 8;
      for (let side = 0; side < 2; ++side) {
        let width = 0;
        for (let i = 0; i <= count; ++i) {
          const f = i / count;
          const angle = m.seed + side * Math.PI + f * 2.61 + t * 1.3;
          const distance = size * (ease(t) * 3.9 + f * 2.81);
          this.v.set(cos(angle), 0, sin(angle));
          b.copy(this.v).multiplyScalar(size * (1.32 - f * .94) * (.8 + t));
          b.y = distance;
          b.applyQuaternion(frame).add(m.position);
          this.v.applyQuaternion(frame);
          const next = size * .176 * sin(f * Math.PI) * (1 - t);
          if (i) this.paint.strip(a, b, u, width, next, gold, 2.8, (1 - t) ** 1.34, 0xffeb88, this.v, 'across');
          width = next;
          a.copy(b);
          u.copy(this.v);
        }
      }
    }
    const n = this.high ? 10 : 6;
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
