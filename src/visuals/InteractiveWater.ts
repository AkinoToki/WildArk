import { highlandWind } from './HighlandWind';
import * as THREE from 'three';
import type { SkylineReflection } from './RuinedSkyline';
import type { SandboxBody } from '../physics/PhysicsWorld';
import { LakeReflection, reflectInLake } from './LakeReflection';

const MAX_RIPPLES = 8;
const MAX_CONTACTS = 6; // Three lake crates and up to three ice constructs.

// Identical displacements keep the floating leaves attached through impacts.
const WAVE_GLSL = `
  uniform float uTime;
  uniform vec4 uRipples[${MAX_RIPPLES}];
  float waveHeight(vec2 p, out vec2 vSlope, out float crest) {
    vec2 wind = vec2(dot(p, vec2(0.64, 0.48)) + uTime * 1.2,
               dot(p, vec2(1.36, -0.91)) + uTime * 1.7);
    float height = dot(sin(wind), vec2(0.013, 0.006));
    vSlope = 0.013 * cos(wind.x) * vec2(0.64, 0.48)
           + 0.006 * cos(wind.y) * vec2(1.36, -0.91);
    crest = 0.0;
    for (int i = 0; i < ${MAX_RIPPLES}; i++) {
      vec4 r = uRipples[i];
      float age = uTime - r.z;
      if (age >= 0.0 && age < 2.8 && r.w > 0.0) {
        vec2 radial = p - r.xy;
        float dist = length(radial);
        float delta = dist - age * 4.6;
        if (abs(delta) < 2.5) {
          float envelope = exp(-delta * delta * 0.98) * r.w * (1.0 - age / 2.8);
          float wave = cos(delta * 5.2) * envelope;
          height += 0.065 * wave;
          // Derivative of the modulated wave tilts both glints and sky reflection.
          float slope = -5.2 * sin(delta * 5.2) * envelope - 1.96 * delta * wave;
          vSlope += 0.065 * slope * radial / max(dist, 0.01);
          // A linear tent survives grid interpolation better than a
          // clipped cosine, keeping silhouettes circular at low angles.
          float peak = max(0.0, 1.0 - abs(delta) * 2.48)
                     + .46*max(0.,1.-abs(delta+.77)*3.4);
          crest += peak * envelope;
        }
      }
    }
    return clamp(height, -0.06, 0.14);
  }
`;

export interface WaterBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  surfaceY: number;
}

/** Optically deep glacial water over the sandbox's flat wading floor. */
export class InteractiveWater {
  public readonly group = new THREE.Group();
  readonly reflection: LakeReflection;
  private readonly mat: THREE.ShaderMaterial;
  private readonly ripples = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, 0, 0));
  private readonly toBox = Array.from({ length: MAX_CONTACTS }, () => new THREE.Matrix4());
  private readonly contactState = new WeakMap<SandboxBody, { halfSize: THREE.Vector3; wet: boolean }>();
  private rippleCursor = 0;
  private elapsed = 0;

  constructor(private readonly bounds: WaterBounds, skyline?: SkylineReflection) {
    this.reflection = new LakeReflection(bounds);
    const w = bounds.maxX - bounds.minX;
    const d = bounds.maxZ - bounds.minZ;
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cz = (bounds.minZ + bounds.maxZ) / 2;

    // The meadow reaches y=0 here. Keep the visible bed just above it so
    // the shore shows through, without moving the ground or the collider.
    const bed = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ color: 0x739995, roughness: 0.85 })
    );
    bed.rotation.x = -Math.PI / 2;
    bed.position.set(cx, 0.008, cz);
    bed.receiveShadow = true;
    this.group.add(bed);
    this.addPebbles(w, d, cx, cz);

    // ~5 samples across a 1.2 m ripple wavelength. Evaluate waves and box
    // contacts per vertex; their cost stays bounded even at water level.
    const geo = new THREE.PlaneGeometry(w, d, Math.ceil(w * 4), Math.ceil(d * 4));
    geo.rotateX(-Math.PI / 2);
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        ...this.reflection.uniforms,
        uTime: { value: 0 },
        uTowers: { value: skyline?.texture ?? null },
        uPlanes: { value: skyline?.planes ?? [new THREE.Vector4(), new THREE.Vector4()] },
        uSkyHorizon: { value: new THREE.Color('#e8f2fc') },
        uSkyZenith: { value: new THREE.Color('#6db3f2') },
        uSunColor: { value: new THREE.Color('#fff9eb') },
        uSunDir: { value: new THREE.Vector3(0.5, 0.7, -0.4).normalize() },
        uBounds: { value: new THREE.Vector4(bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ) },
        uIslandCenter: { value: new THREE.Vector2(cx, cz) },
        uRipples: { value: this.ripples },
        uContactCount: { value: 0 },
        uToBox: { value: this.toBox },
      },
      vertexShader: `
        ${WAVE_GLSL}
        uniform vec2 uIslandCenter;
        uniform int uContactCount;
        uniform mat4 uToBox[${MAX_CONTACTS}];
        varying vec3 vWorldPos;
        varying vec2 vSlope;
        varying float vRippleCrest;
        varying float vBoxEdge;
        varying float vReflection;

        // Coarse mirrored silhouettes without a second scene render.
        float hitsBox(vec3 origin, vec3 ray, vec3 halfSize) {
          vec3 inv = 1.0 / (ray + vec3(0.00001));
          vec3 mid = -origin * inv;
          vec3 span = halfSize * abs(inv);
          vec3 entry = mid - span;
          vec3 exitPt = mid + span;
          float nearHit = max(max(entry.x, entry.y), max(entry.z, 0.0));
          float farHit = min(min(exitPt.x, exitPt.y), exitPt.z);
          return smoothstep(0.0, 0.16, farHit - nearHit);
        }

        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float crest;
          wp.y += waveHeight(wp.xz, vSlope, crest);
          vWorldPos = wp.xyz;
          vRippleCrest = min(crest, 1.0);

          // Evaluate the surface in each floating box's local unit cube.
          // A tumbling ice block leaves a moving, angled waterline.
          vec3 N = normalize(vec3(-vSlope.x, 1.0, -vSlope.y));
          vec3 ray = reflect(normalize(wp.xyz - cameraPosition), N);
          vec3 local = wp.xyz - vec3(uIslandCenter.x, 0.0, uIslandCenter.y);
          vReflection = hitsBox(local - vec3(0.0, 0.8, 0.0), ray, vec3(3.5, 0.8, 3.5));
          float post = hitsBox(local - vec3(-2.6, 2.8, -2.6), ray, vec3(0.13, 1.3, 0.13));
          vReflection = max(vReflection, post);
          vBoxEdge = 2.0;
          for (int i = 0; i < ${MAX_CONTACTS}; i++) {
            if (i >= uContactCount) break;
            vec3 boxPos = (uToBox[i] * wp).xyz;
            vec3 q = abs(boxPos) - 1.0;
            if (dot(boxPos, boxPos) < 144.0) {
              vReflection = max(vReflection, hitsBox(boxPos, mat3(uToBox[i]) * ray, vec3(1.0)));
            }
            vBoxEdge = min(vBoxEdge, length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0));
          }
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        ${highlandWind}
        uniform float uTime;
        uniform sampler2D uMirror;
        uniform mat4 uMirrorVP;
        uniform float uMirrorWeight;
        uniform sampler2D uTowers;
        uniform vec4 uPlanes[2];
        uniform vec3 uSkyHorizon;
        uniform vec3 uSkyZenith;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform vec4 uBounds;
        uniform vec2 uIslandCenter;

        varying vec3 vWorldPos;
        varying vec2 vSlope;
        varying float vRippleCrest;
        varying float vBoxEdge;
        varying float vReflection;

        void main() {
          vec2 p = vWorldPos.xz;
          vec3 V = normalize(cameraPosition - vWorldPos);
          // Warp the short waves at two frequencies to break up repeating
          // specular bands. Fade subpixel ripples toward the horizon.
          vec2 warp = sin(p * vec2(1.6, 1.9) + vec2(1.1, -1.2) * uTime);
          vec2 crossWave = sin(vec2(5.0, 7.9) * p.yx + p * 3.7 - uTime * 1.5);
          vec2 capillary = sin(vec2(dot(p, vec2(6.5, 8.0)), dot(p, vec2(4.3, 14.7)))
                              + uTime * vec2(3.8, 4.2) + warp * 3.0 + crossWave * 1.7 + vSlope * 12.0);
          // Broad wind lanes modulate the finest waves only. Preserve the
          // actual ripple normals as the reflected skyline recedes.
          float footprint = length(fwidth(p));
          float gust = .5 + .5 * sin(gustLane(p, uTime) + warp.x * .35);
          capillary *= 1.0 - smoothstep(0.09, 0.46, footprint);
          vec2 slope = vSlope + capillary * mix(.004, .016, gust);
          vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
          float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.6);

          // Break up the shallow shelf independently of the physics boundary.
          vec2 shore = min(p - uBounds.xz, uBounds.yw - p);
          float island = length(max(abs(p - uIslandCenter) - 3.5, 0.0));
          float shelf = .35 + .21*sin(dot(p, vec2(1.8,.75))) + .15*sin(dot(p,vec2(-.83,2.33)));
          float edge = min(min(shore.x, shore.y) - shelf, island);
          float agitation = dot(capillary, vec2(0.045, 0.024)) + vSlope.x * 0.6;
          float depth = smoothstep(0.1, 3.2, edge + agitation + 0.25 * sin(p.x + p.y * 0.7));
          float light = smoothstep(0.015, 0.75, dot(uSkyHorizon, vec3(0.5, 0.35, 0.15)));
          vec3 tint = mix(vec3(0.1, 0.19, 0.32), vec3(1.0), light);
          vec3 water = mix(vec3(.078,.253,.208), vec3(.018,.074,.113), depth) * tint;

          // Refracted caustic filaments concentrate across shallow gravel.
          vec2 lattice = sin(p * 3.2 + warp.yx * 1.35 + slope * 2.5);
          float caustic = 1.0 - smoothstep(0.02, 0.25, abs(lattice.x + lattice.y + 0.23 * warp.x));
          water += uSunColor * caustic * (0.01 + 0.082 * light) * (1.0 - 0.94 * depth);

          vec3 ray = reflect(-V, N);
          float reflectedY = clamp(ray.y, 0.0, 1.0);
          vec3 sky = mix(uSkyHorizon, uSkyZenith, smoothstep(0.0, 0.9, reflectedY));
          // Analytic fallback reuses the painted atlas on the light path.
          if (uMirrorWeight < 1.) for (int i = 1; i >= 0; --i) {
            vec4 plane = uPlanes[i];
            float alignment = dot(ray.xz,plane.xy);
            if (alignment < .25 || reflectedY <= .025) continue;
            float distanceToCard = (plane.z-dot(p,plane.xy))/alignment;
            vec3 hit = vWorldPos+distanceToCard*ray;
            vec2 q = vec2(.5 + dot(hit.xz,vec2(-plane.y,plane.x))/(.95*plane.w), (hit.y+6.)/plane.w);
            if (q.x < 0. || q.x > 1. || q.y > 1.) continue;
            float lod = 2. + 1.6 * smoothstep(.06, .42, footprint);
            vec4 paint = textureLod(uTowers, vec2((float(i)+.002+.996*q.x)/3., .012+.988*q.y), lod);
            vec3 tower = paint.rgb * uSunColor * .57 + vec3(.023,.06,.085)*tint;
            float veil = smoothstep(.04,.41,q.y) * exp(-distanceToCard * (i == 0 ? .002 : .004));
            sky = mix(sky,tower,veil*paint.a);
          }
          float reflection = smoothstep(0.2, 0.8, vReflection + agitation * 1.8);
          if (uMirrorWeight > 0.) {
            vec4 clip = uMirrorVP * vec4(vWorldPos, 1.);
            vec2 q = .5 + .5 * clip.xy / max(.001,clip.w);
            vec2 d = min(q,1.-q);
            vec2 distortion = clamp(vec2(slope.x, slope.y) * vec2(.24,.58), -.045,.045);
            vec3 mirror = texture2D(uMirror, q + distortion * smoothstep(.0,.05,min(d.x,d.y))).rgb;
            sky = mix(sky, mirror, uMirrorWeight);
            reflection *= 1. - .89*uMirrorWeight;
          }
          vec3 col = mix(water, sky, .078 + .62*fresnel + .13*uMirrorWeight);
          col = mix(col, vec3(0.015, 0.024, 0.031) * tint, reflection * 0.86);

          // A low sunset produces a long warm, broken path toward the viewer.
          vec3 H = normalize(uSunDir + V);
          float gloss = clamp(dot(H, N), 0.0, 1.0);
          float glints = pow(gloss, 380.0) * 1.9 + pow(gloss, 48.0) * 0.27;
          float dusk = smoothstep(0.12, 0.68, uSunColor.r - uSunColor.b);
          float alignment = max(dot(-normalize(V.xz + vec2(0.00001)), normalize(uSunDir.xz)), 0.0);
          float gold = dusk * pow(alignment, 22.0) * (1.0 - smoothstep(0.34, 0.94, V.y));
          glints += gold * (0.18 + 1.6 * smoothstep(1.1, 1.95, capillary.x + capillary.y + 0.5 * crossWave.x));
          col += uSunColor * glints * (0.46 + 0.75 * light) * (1.0 - 0.94 * reflection);

          // Wet contact band, intermittent foam threads and bright ripple crests.
          col *= 0.52 + 0.48 * smoothstep(0.0, 0.47, edge);
          float line = abs(edge - 0.19 - agitation - 0.073 * warp.y);
          float shoreFoam = (1.0 - smoothstep(.015, .11, line)) * (.35 + .28 * warp.x)
                          * smoothstep(-.15,.65,warp.y + .47*crossWave.x);
          float contact = 1.0 - smoothstep(0.05, 0.39, vBoxEdge + agitation * 1.5);
          float lace = smoothstep(-.75,1.,.77*crossWave.x+.62*warp.y+.47*capillary.y);
          float foam = clamp(shoreFoam + contact * (0.58 + capillary.y * 0.18)
                             + smoothstep(.18,1.,vRippleCrest) * (.076+.42*lace), 0., 1.);
          col = mix(col, vec3(0.86, 0.98, 1.0) * tint, foam);
          float alpha = mix(0.59, 0.98, clamp(depth + fresnel + foam + gold + reflection, 0.0, 1.0));
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    const waterMesh = new THREE.Mesh(geo, this.mat);
    waterMesh.position.set(cx, bounds.surfaceY, cz);
    this.group.add(waterMesh);
    this.addLilyPads(w, d, cx, cz);
  }

  private addLilyPads(w: number, d: number, cx: number, cz: number): void {
    // A notch, an ochre center and a lifted, faceted lip catch the direct sun.
    const geo = new THREE.CircleGeometry(1, 14, 0.17, 5.94).rotateX(-Math.PI / 2);
    const rim = geo.attributes.position;
    const colors = [0.64, 0.52, 0.15];
    for (let i = 1; i < rim.count; i++) {
      rim.setY(i, 0.019 + Math.sin(i * 2.1) * 0.008);
      const tint = 0.9 + 0.1 * Math.sin(i * 2.1);
      colors.push(tint, tint, tint);
    }
    geo.computeVertexNormals();
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    material.onBeforeCompile = shader => {
      shader.uniforms.uTime = this.mat.uniforms.uTime;
      shader.uniforms.uRipples = this.mat.uniforms.uRipples;
      shader.vertexShader = WAVE_GLSL + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vec2 slope;
        float crest;
        vec2 p = (instanceMatrix * vec4(position, 1.0)).xz;
        transformed.y += waveHeight(p, slope, crest);
      `);
    };
    const leaves = new THREE.InstancedMesh(geo, material, 192);
    const tint = new THREE.Color();
    const shade = new THREE.Color(0x86a450), sun = new THREE.Color(0xe6ee68);
    const pose = new THREE.Object3D();
    let seed = 279;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    leaves.count = 0;
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
      const count = 32 + Math.floor(random() * 16);
      const patch: { x: number; z: number; r: number }[] = [];
      for (let i = 0; i < 100 && patch.length < count; i++) {
        const r = 0.09 + random() * 0.22;
        const x = dx * (w / 2 - 0.4 - random() * 4.6);
        const z = dz * (d / 2 - 0.4 - random() * 3.8);
        if (patch.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < (p.r + r) ** 2)) continue;
        patch.push({ x, z, r });
        pose.position.set(cx + x, this.bounds.surfaceY + 0.009 + 0.006 * random(), cz + z);
        pose.scale.set(r, 1, r * 0.86);
        pose.rotation.y = Math.PI * 2 * random();
        pose.updateMatrix();
        leaves.setMatrixAt(leaves.count, pose.matrix);
        tint.lerpColors(shade, sun, random() ** 2);
        leaves.setColorAt(leaves.count++, tint);
      }
    }
    leaves.receiveShadow = true;
    this.group.add(leaves);
  }

  private addPebbles(w: number, d: number, cx: number, cz: number): void {
    const pebbles = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ roughness: 0.48 }),
      480
    );
    const pose = new THREE.Object3D();
    const tones = [0x647e83, 0x385c67, 0xa4afa7, 0xc2b091, 0x91a8a5].map(hex => new THREE.Color(hex));
    let seed = 1879;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < pebbles.count; i++) {
      const alongX = i % 2 === 0;
      const side = i % 4 < 2 ? 1 : -1;
      const offset = 0.28 + random() ** 2 * 3.1;
      const x = alongX ? (random() - 0.5) * (w - 0.6) : side * (w / 2 - offset);
      const z = alongX ? side * (d / 2 - offset) : (random() - 0.5) * (d - 0.6);
      const size = 0.055 + random() ** 2 * 0.18;
      pose.position.set(cx + x, 0.023, cz + z);
      pose.rotation.y = random() * Math.PI;
      pose.scale.set(size, size * 0.27, size * (0.5 + random() * 0.4));
      pose.updateMatrix();
      pebbles.setMatrixAt(i, pose.matrix);
      pebbles.setColorAt(i, tones[Math.floor(random() * tones.length)]);
    }
    this.group.add(pebbles);
  }

  public reset(): void {
    for (const ripple of this.ripples) ripple.w = 0;
    this.mat.uniforms.uContactCount.value = 0;
  }

  /** Read only the rendered pose after physics synchronization; never alter buoyancy. */
  public syncContacts(bodies: readonly SandboxBody[]): void {
    let count = 0;
    const { minX, minZ, maxX, maxZ, surfaceY } = this.bounds;
    for (const body of bodies) {
      if (body.state.destroyed || !body.state.traits.has('Buoyant')) continue;
      const { position, quaternion } = body.mesh;
      let state = this.contactState.get(body);
      if (!state) {
        reflectInLake(body.mesh);
        const half = body.collider.halfExtents();
        state = { halfSize: new THREE.Vector3(half.x, half.y, half.z), wet: false };
        this.contactState.set(body, state);
      }
      const { x, y, z } = position;
      const transform = this.toBox[count].compose(position, quaternion, state.halfSize);
      const m = transform.elements;
      // Project all three oriented half-axes onto world Y for the true bottom.
      const bottom = y - Math.abs(m[1]) - Math.abs(m[5]) - Math.abs(m[9]);
      const wet = x >= minX && x <= maxX && z >= minZ && z <= maxZ && bottom <= surfaceY;
      if (wet) {
        if (!state.wet) this.addRipple(x, z, 0.72 + Math.abs(body.prevVel.y) * 0.13);
        transform.invert();
        count++;
      }
      state.wet = wet;
      if (count === MAX_CONTACTS) break;
    }
    this.mat.uniforms.uContactCount.value = count;
  }

  public addRipple(worldX: number, worldZ: number, strength = 1.0): void {
    if (
      worldX < this.bounds.minX ||
      worldX > this.bounds.maxX ||
      worldZ < this.bounds.minZ ||
      worldZ > this.bounds.maxZ
    ) {
      return;
    }
    this.ripples[this.rippleCursor].set(worldX, worldZ, this.elapsed, Math.min(1.8, strength));
    this.rippleCursor = (this.rippleCursor + 1) % MAX_RIPPLES;
  }

  public update(
    dt: number,
    skyHorizon: THREE.Color,
    skyZenith: THREE.Color,
    sunColor: THREE.Color,
    sunDir: THREE.Vector3
  ): void {
    this.elapsed += dt;
    this.mat.uniforms.uTime.value = this.elapsed;
    this.mat.uniforms.uSkyHorizon.value.copy(skyHorizon);
    this.mat.uniforms.uSkyZenith.value.copy(skyZenith);
    this.mat.uniforms.uSunColor.value.copy(sunColor);
    this.mat.uniforms.uSunDir.value.copy(sunDir);
  }
}
