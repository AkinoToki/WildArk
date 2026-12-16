import { highlandWind } from './HighlandWind';
import * as THREE from 'three';
import { isGrass, meadowHeight, roadX, type MeadowReactions } from '../physics/MeadowReactions';
import { meadowGrowth, meadowReactions, meadowShade } from './MeadowShade';
import { MeadowWind } from './MeadowWind';
import { getBrushField } from './BrushField';
import { addLandscape } from './HighlandTerrain';
import type { WaterBounds } from './InteractiveWater';
import type { ProceduralMaterialSet } from './ProceduralMaterials';

// Crossed, tapered cards give a dense carpet without a mesh per blade.
// The mask's red channel supplies blade-to-blade color variation.
function bladeMask(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const c = canvas.getContext('2d')!;
  let seed = 155;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 48; i++) {
    const x = 12 + rand() * 232;
    const taper = Math.sin(x * Math.PI / 256);
    const y = 125 - (0.24 + rand() * 0.76) * (0.31 + 0.69 * taper) * 118;
    const offset = THREE.MathUtils.clamp((x - 128) * 0.15 + (rand() - 0.5) * 65, 2 - x, 254 - x);
    const width = (1.65 + rand() * 5.1) * (0.5 + taper * 0.5);
    c.fillStyle = `rgb(${Math.floor(rand() * 255)},0,0)`;
    c.beginPath();
    c.moveTo(x - width, 128);
    c.quadraticCurveTo(x - 0.3 * width + 0.06 * offset, (y + 128) / 2, x + offset, y);
    c.quadraticCurveTo(x + 0.6 * width + 0.2 * offset, (y + 128) / 2, x + width, 128);
    c.fill();
  }
  return new THREE.CanvasTexture(canvas);
}

// A five-petal bloom with a physical stalk shares the wind deformation. The
// per-vertex mask distinguishes the petals and golden pollen from the foliage.
function tuft(flower: boolean): THREE.BufferGeometry {
  const p: number[] = [], mask: number[] = [], index: number[] = [];
  const uv = [];
  if (!flower) {
    for (let i = 0; i < 2; i++) {
      const a = i * Math.PI * 0.5;
      const c = Math.cos(a), s = Math.sin(a);
      for (let j = 0; j < 4; j++) {
        const u = j % 2, v = j >> 1;
        const dx = (u - 0.5) * 1.55, dz = v * 0.24;
        p.push(c * dx - s * dz, v, s * dx + c * dz);
        uv.push(u, v);
        mask.push(-1);
      }
      const base = i * 4;
      index.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
    }
  } else {
    for (let i = 0; i < 2; i++) {
      const a = i * Math.PI * 0.5;
      const c = Math.cos(a), s = Math.sin(a);
      const start = p.length / 3;
      for (const y of [0, 0.46, 0.84]) {
        for (const side of [-1, 1]) {
          const width = side * 0.012 * (1 - y * 0.48);
          p.push(c * width, y, s * width);
          mask.push(0);
        }
      }
      for (const j of [start, start + 2]) index.push(j, j + 1, j + 2, j + 2, j + 1, j + 3);
    }
    const center = p.length / 3;
    p.push(0, 0.84, 0);
    mask.push(2);
    for (let j = 0; j < 10; j++) {
      const r = j % 2 ? 0.056 : 0.131, a = j * Math.PI / 5;
      p.push(Math.cos(a) * r, 0.85 + Math.cos(a) * .085 + r * 0.5, Math.sin(a) * r);
      mask.push(1);
      index.push(center, center + j + 1, center + (j + 1) % 10 + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.setAttribute('petal', new THREE.Float32BufferAttribute(mask, 1));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(flower ? new Float32Array(mask.length * 2) : uv, 2));
  geo.setIndex(index);
  return geo;
}

export class FoliageField {
  public readonly group = new THREE.Group();
  public readonly wind = new MeadowWind();
  private readonly time = { value: 0 };
  private readonly player = new THREE.Vector3();
  private readonly sun = new THREE.Color();
  private readonly ambient = new THREE.Color();
  private readonly direction = new THREE.Vector3();
  private readonly reactionTexture: THREE.DataTexture;
  private reactionRevision = -1;

  constructor(waterBounds: WaterBounds, mats: ProceduralMaterialSet, private readonly meadow: MeadowReactions) {
    this.reactionTexture = new THREE.DataTexture(meadow.pixels, meadow.size, meadow.size);
    this.reactionTexture.minFilter = this.reactionTexture.magFilter = THREE.LinearFilter;
    this.syncReactions();
    addLandscape(this.group, mats, this.time, this.reactionTexture, this.wind.texture);
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      fog: true,
      lights: true,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
        uMask: { value: bladeMask() },
        uPigment: { value: getBrushField() },
        uMeadow: { value: this.reactionTexture },
        uLean: { value: this.wind.texture },
        uTime: this.time,
        uPlayer: { value: this.player },
        uSun: { value: this.sun },
        uAmbient: { value: this.ambient },
        uLight: { value: this.direction },
      },
      vertexShader: `
        uniform float uTime;
        uniform vec3 uPlayer, uSun, uAmbient, uLight;
        attribute float petal;
        varying vec3 tint;
        varying vec3 glow;
        varying vec3 maskUV;
        ${highlandWind}
        ${meadowShade}
        ${meadowReactions}
        #include <common>
        #include <lights_pars_begin>
        #include <shadowmap_pars_vertex>
        #include <fog_pars_vertex>
        void main() {
          vec3 root = instanceMatrix[3].xyz;
          float h = position.y;
          maskUV = vec3(uv, petal);
          // Read the same cell for the whole tuft, even as wind bends its tip.
          vec4 field = meadowAt(root.xz);
          float ash = smoothstep(.09,.76,field.g);
          float ice = smoothstep(.23,.72,field.b);
          float wet = smoothstep(0.,.3,field.b);
          float heat = field.r;
          float pulse = .5 + .5 * sin(dot(root.xz, vec2(7.7,4.6)) + uTime * 17.);
          float stubble = petal < -.5 ? .09 + .11 * instanceColor.r : 0.;
          float growth = mix(1., stubble, ash);
          float width = mix(1., stubble * 1.65, ash);
          vec3 world = (instanceMatrix * vec4(position * vec3(width, growth, width), 1.)).xyz;
          // All instances bend in world space, independently of tuft yaw.
          // Slow, broad lanes travel in the same direction as the lake gusts.
          float lane = gustLane(root.xz, uTime);
          float phase = dot(root.xz, vec2(.39, -.31)) - uTime * 2.4 + .72 * sin(lane);
          float flutter = sin(root.x * 1.7 + root.z * 0.18 - uTime * 4.8);
          float crest = smoothstep(-0.5, 0.93, sin(phase + 0.72 * sin(root.x * 0.42 + root.z * 0.2)));
          float rebound = sin(phase * 2.0 + 0.3) * 0.11;
          float wind = .09 + (.52 + .15 * sin(lane)) * crest + flutter * .06 + rebound;
          wind += (.86 * pulse - .47) * heat;
          vec2 memory = leanAt(root.xz);
          float laid = min(1., length(memory));
          vec3 delta = root - uPlayer;
          float dist = length(delta.xz);
          float push = (1. - smoothstep(.12, 1.44, dist)) * (1. - smoothstep(.16, .58, abs(delta.y)));
          vec2 lean = vec2(.8, -.6) * wind * (1. - laid * .94) + memory;
          lean = mix(lean, delta.xz / max(dist, .01), push * (1. - .67 * laid));
          lean *= (1. - .96 * ice) * (1. - .7 * ash);
          float beta = min(.982, length(lean));
          float bend = h * h * instanceMatrix[1].y * growth;
          world.xz += lean * bend;
          world.y -= (1. - sqrt(1. - beta * beta)) * bend;

          // Keep the cloud breaks continuous across the turf and the blade canopy.
          vec3 eye = normalize(cameraPosition - root);
          float rim = pow(clamp(dot(-eye, uLight), 0.0, 1.0), 3.0);
          vec4 pigment = meadowPigment(root.xz, uTime);
          vec3 fill = vec3(.57) + uAmbient * .42 + uSun * .15;
          vec3 sunlight = .40 * uAmbient + .86 * uSun;
          vec3 illumination = mix(fill, sunlight, pigment.x);
          float tip = smoothstep(.15, 1., h);
          vec3 rootColor = meadowTurf(pigment) * .55;
          vec3 shadyTips = mix(vec3(.054, .104, .085), vec3(.105, .163, .105), pigment.y);
          vec3 sunnyTips = mix(vec3(.54, .71, .19), vec3(.97, 1.19, .39), pigment.y);
          vec3 leaves = mix(rootColor, mix(shadyTips, sunnyTips, pigment.x), tip);
          // Keep the brightest stroke on the shoulder of the wave. Flattened
          // leaves lose the highlight, preserving a legible track behind props.
          float sheen = exp(-31. * (beta - .5) * (beta - .5));
          float shadow = smoothstep(.57, .98, beta);
          tint = leaves * illumination * (.83 + .32 * instanceColor.r) * (1. - .42 * shadow);
          tint += vec3(.47, .52, .19) * uSun * tip * tip * pigment.x
            * (.36 * rim + .27 * pigment.w + .32 * sheen) * (1. - .83 * shadow);
          float moon = smoothstep(.10, .55, uSun.b - uSun.r);
          tint = mix(tint, vec3(.013, .030, .035) + h * vec3(.016, .04, .051), moon * .95);
          if (petal > .5) {
            vec3 bloom = petal > 1.5 ? vec3(.67, .46, .15) : instanceColor;
            tint = bloom * mix(illumination * (.76 + .25 * pigment.x), fill * vec3(.12, .18, .23), moon);
          }
          tint = mix(tint, vec3(.018,.011,.009) * illumination, ash);
          tint *= mix(vec3(1.), vec3(.33,.68,.95), wet);
          tint = mix(tint, mix(vec3(.045,.32,.60), vec3(.86,1.56,1.82), h) * illumination, ice);
          // Glowing tips stay visible in the shadows of cliffs and at night.
          tint *= 1. - .93 * heat;
          glow = mix(vec3(.19,.012,.002), vec3(4.8,.86,.034), h) * heat * (.31 + pulse * .88);
          glow += vec3(.22,1.57,.48) * field.a * (.24 + h);
          glow += vec3(.03,.19,.36) * ice * h;
          vec4 worldPosition = vec4(world, 1.0);
          vec4 mvPosition = viewMatrix * worldPosition;
          #if NUM_POINT_LIGHTS > 0
            // Short local arts flashes reach a blade even in a cliff's shadow.
            for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
              vec3 offset = pointLights[i].position - mvPosition.xyz;
              float d2 = dot(offset, offset), cut = pointLights[i].distance;
              float edge = cut > 0. ? max(0., 1. - d2 / (cut * cut)) : 1.;
              glow += pointLights[i].color * edge * edge * (.08 + .28 * tip) / (1. + d2);
            }
          #endif
          vec3 transformedNormal = mat3(viewMatrix) * vec3(0., 1., 0.);
          #include <shadowmap_vertex>
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: `
        varying vec3 tint;
        varying vec3 glow;
        varying vec3 maskUV;
        uniform sampler2D uMask;
        uniform bool receiveShadow;
        #include <common>
        #include <packing>
        #include <shadowmap_pars_fragment>
        #include <shadowmask_pars_fragment>
        #include <fog_pars_fragment>
        void main() {
          vec3 painted = tint;
          if (maskUV.z < -0.5) {
            vec4 blade = texture2D(uMask, maskUV.xy);
            if (blade.a < 0.42) discard;
            painted *= .97 + .06 * blade.r;
            painted += painted * smoothstep(.85, .98, blade.r) * smoothstep(.4, .86, maskUV.y) * .09;
          }
          painted *= mix(vec3(.27, .42, .54), vec3(1.), getShadowMask());
          gl_FragColor = vec4(painted + glow, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
    });

    let seed = 1337;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const palette = [0xfffbde, 0xf1f0db, 0xe0e7d3, 0xfff4cf, 0xf3ddec, 0xd4ece7];
    const drifts = [
      [-7.8, 4.5], [-10.4, 1.8], [-8.1, -.9], [-10.7, -4.0], [-7.3, 10.4],
      [7.6, 18.1], [-3.7, 15.8], [5.9, 26.5],
    ];
    for (let i = 0; i < 160 && drifts.length < 47; i++) {
      const x = (rand() - .5) * 87, z = (rand() - .5) * 87;
      if (isGrass(x, z, waterBounds)) drifts.push([x, z]);
    }
    for (const flower of [false, true]) {
      const count = flower ? drifts.length * 11 : 15200;
      const mesh = new THREE.InstancedMesh(tuft(flower), mat, count);
      mesh.receiveShadow = true;
      let placed = 0;
      for (let i = 0; i < count * 5 && placed < count; i++) {
        let x: number, z: number;
        if (flower) {
          const [cx, cz] = drifts[i % drifts.length];
          const angle = rand() * 2 * Math.PI, radius = rand() ** 1.4;
          x = cx + 1.65 * radius * Math.cos(angle);
          z = cz + radius * (Math.sin(angle) * .86 - Math.cos(angle) * .57);
        } else {
          const shoulder = i < count * .11;
          z = shoulder ? -9 + 26 * rand() : (rand() - .5) * 95;
          x = shoulder ? roadX(z) + (i % 2 ? -1 : 1) * (2.28 + rand() * 4.6) : (rand() - .5) * 95;
        }
        if (!isGrass(x, z, waterBounds)) continue;
        const patch = meadowGrowth(x, z);
        const roadside = z > -9 && z < 20 ? THREE.MathUtils.smoothstep(Math.abs(x - roadX(z)), 2.42, 3.28) : 1;
        const taper = 0.5 + 0.5 * roadside;
        const size = taper * (flower ? .33 + .39 * rand() : .44 + .34 * rand() + patch * .36);
        const y = meadowHeight(x, z);
        dummy.position.set(x, y - 0.038, z);
        dummy.rotation.y = rand() * Math.PI * 2;
        const width = flower ? size * .78 : taper * (.77 + rand() * .35);
        dummy.scale.set(width, size, width);
        dummy.updateMatrix();
        if (!flower && y > 0) {
          // Follow the slope at both ends of each wide card. Keep its vertical
          // axis upright so the stubble stays rooted when the grass burns.
          const gx = meadowHeight(x + .5, z) - meadowHeight(x - .5, z);
          const gz = meadowHeight(x, z + .5) - meadowHeight(x, z - .5);
          const m = dummy.matrix.elements;
          m[1] = gx * m[0] + gz * m[2];
          m[9] = gx * m[8] + gz * m[10];
        }
        mesh.setMatrixAt(placed, dummy.matrix);
        if (flower) color.setHex(palette[Math.floor(rand() * palette.length)]);
        else {
          // Four broad value groups run along the prevailing wind.
          const clump = meadowGrowth(x * 1.55 + z * .65, z * 1.65 + x * .65);
          const tone = Math.min(3, Math.floor(4 * (.6 * clump + .4 * patch)));
          color.setScalar(.9 * tone / 3 + .1 * rand());
        }
        mesh.setColorAt(placed++, color);
      }
      mesh.count = placed;
      this.group.add(mesh);
    }
    this.addSteam();
  }

  public syncReactions(): void {
    if (this.reactionRevision === this.meadow.revision) return;
    this.reactionRevision = this.meadow.revision;
    this.reactionTexture.needsUpdate = true;
  }

  private addSteam(): void {
    const steam = new THREE.ShaderMaterial({
      uniforms: { uTime: this.time, uAmbient: { value: this.ambient } },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        uniform float uTime;
        varying vec2 point;
        varying float alpha;
        ${highlandWind}
        void main() {
          float id = float(gl_InstanceID);
          float t = fract(uTime / 5.4 + id / 20.0);
          vec3 plume = vec3(9.0 * t * t + sin(id * 23.0) * t, 7.6 * t - t * t, -4.3 * t * t);
          plume.xz += (highlandFlow(modelMatrix[3].xz, uTime) - vec2(.8, -.6)) * t * 2.;
          vec4 mv = modelViewMatrix * vec4(plume, 1.0);
          mv.xy += position.xy * (0.96 + t * 4.6);
          gl_Position = projectionMatrix * mv;
          point = uv * 2.0 - 1.0;
          alpha = (1.0 - t) * 0.47;
        }
      `,
      fragmentShader: `
        varying vec2 point;
        varying float alpha;
        uniform vec3 uAmbient;
        void main() {
          float fade = 1.0 - smoothstep(0.09, 1.0, dot(point, point));
          gl_FragColor = vec4(uAmbient * 1.45 + 0.06, fade * alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const puffs = new THREE.InstancedMesh(new THREE.PlaneGeometry(), steam, 20);
    puffs.position.set(33.2, 12.6, -32.2);
    puffs.boundingSphere = new THREE.Sphere(new THREE.Vector3(4, 3, -2), 10);
    this.group.add(puffs);
  }

  get windTime(): number { return this.time.value; }

  public update(dt: number, playerPos: THREE.Vector3, sunColor: THREE.Color, hemiSky: THREE.Color, sunDir: THREE.Vector3): void {
    this.time.value += dt;
    this.player.copy(playerPos);
    if (Math.abs(playerPos.y - meadowHeight(playerPos.x, playerPos.z)) > .18) this.player.y = 1000;
    this.sun.copy(sunColor);
    this.ambient.copy(hemiSky);
    this.direction.copy(sunDir);
  }
}
