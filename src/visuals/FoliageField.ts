import * as THREE from 'three';
import { meadowShade } from './MeadowShade';
import { addLandscape, meadowHeight, roadX } from './HighlandTerrain';
import type { WaterBounds } from './InteractiveWater';
import type { ProceduralMaterialSet } from './ProceduralMaterials';

function isClear(x: number, z: number, wb: WaterBounds): boolean {
  return (x >= wb.minX - 1 && x <= wb.maxX + 1 && z >= wb.minZ - 1 && z <= wb.maxZ + 1)
    || Math.hypot(x, z - 22) < 5.1
    || (z >= -9 && z < 19 && Math.abs(x - roadX(z)) < 2.28)
    || (x > -11 && x < 11 && z > -32 && z < -9)
    || (x > 16 && x < 32 && z > -26 && z < 9)
    || (x > 16 && x < 38 && z > -40 && z < -24)
    || (x > -28 && x < -8 && z > 16 && z < 32);
}

// Crossed, tapered cards give a dense carpet without a mesh per blade.
// The mask's red channel supplies blade-to-blade color variation.
function bladeMask(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const c = canvas.getContext('2d')!;
  let seed = 155;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 44; i++) {
    const x = 12 + rand() * 232;
    const y = 125 - (0.38 + rand() * 0.62) * (0.48 + 0.52 * Math.sin(x * Math.PI / 256)) * 118;
    const offset = (x - 128) * 0.06 + (rand() - 0.5) * 51;
    const width = 6 + rand() * 14;
    c.fillStyle = 'rgb(' + Math.floor(rand() * 255) + ',0,0)';
    c.beginPath();
    c.moveTo(x - width, 128);
    c.quadraticCurveTo(x - 0.5 * width, (y + 128) / 2, x + offset, y);
    c.quadraticCurveTo(x + width, (y + 128) / 2, x + width, 128);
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
          const width = side * 0.016 * (1 - y * 0.48);
          p.push(c * width, y, s * width);
          mask.push(0);
        }
      }
      for (const j of [start, start + 2]) index.push(j, j + 1, j + 2, j + 2, j + 1, j + 3);
    }
    const center = p.length / 3;
    p.push(0, 0.83, 0);
    mask.push(2);
    for (let j = 0; j < 10; j++) {
      const r = j % 2 ? 0.064 : 0.146, a = j * Math.PI / 5;
      p.push(Math.cos(a) * r, 0.85 + r * 0.5, Math.sin(a) * r);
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
  private readonly time = { value: 0 };
  private readonly player = new THREE.Vector3();
  private readonly sun = new THREE.Color();
  private readonly ambient = new THREE.Color();
  private readonly direction = new THREE.Vector3();

  constructor(waterBounds: WaterBounds, mats: ProceduralMaterialSet) {
    addLandscape(this.group, mats, this.time);
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      fog: true,
      lights: true,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
        uMask: { value: bladeMask() },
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
        varying vec3 maskUV;
        ${meadowShade}
        #include <common>
        #include <shadowmap_pars_vertex>
        #include <fog_pars_vertex>
        void main() {
          vec3 root = instanceMatrix[3].xyz;
          vec3 world = (instanceMatrix * vec4(position, 1.0)).xyz;
          float h = position.y;
          maskUV = vec3(uv, petal);
          // All instances bend in world space, independently of tuft yaw.
          float phase = dot(root.xz, vec2(0.28, -0.39)) - uTime * 2.4;
          float flutter = sin(root.x * 1.7 + root.z * 0.18 - uTime * 4.8);
          float crest = smoothstep(-0.5, 0.93, sin(phase + 0.72 * sin(root.x * 0.42 + root.z * 0.2)));
          float rebound = sin(phase * 2.0 + 0.3) * 0.11;
          float wind = (0.13 + 0.56 * crest + flutter * 0.09 + rebound);
          float bend = h * h * length(instanceMatrix[1].xyz);
          world.xz += vec2(0.68, -0.51) * wind * bend;
          world.y -= wind * wind * bend * 0.34;

          vec3 delta = root - uPlayer;
          float dist = length(delta.xz);
          float push = (1.0 - smoothstep(0.12, 1.63, dist)) * (1.0 - smoothstep(0.35, 1.5, abs(delta.y)));
          world.xz += delta.xz * push * bend / max(dist, 0.01);
          world.y -= push * bend * 0.48;

          // Wrapped light and a warm transmission lobe on the thinnest tips.
          vec3 eye = normalize(cameraPosition - root);
          float rim = pow(clamp(dot(-eye, uLight), 0.0, 1.0), 3.0);
          float daylight = smoothstep(0.16, 0.64, uAmbient.g);
          vec3 illumination = uAmbient * 0.65 + uSun * mix(0.14, 0.44, daylight);
          vec3 leaves = mix(vec3(0.095, 0.244, 0.056), vec3(0.58, 0.75, 0.074), h);
          leaves *= mix(vec3(0.78, 0.96, 1.0), vec3(1.19, 1.05, 0.77), instanceColor.r);
          tint = leaves * illumination * (0.75 + 0.27 * crest);
          tint += vec3(1.0, 0.86, 0.34) * uSun * h * h * (0.29 * rim + 0.13 * crest) * (0.27 + 0.73 * daylight);
          float moon = 1.0 - smoothstep(0.09, 0.35, uAmbient.r);
          tint = mix(tint, vec3(0.012, 0.034, 0.043) + h * vec3(0.013, 0.074, 0.133), moon);
          if (petal > 0.5) tint = (petal > 1.5 ? vec3(1.0, 0.48, 0.025) : instanceColor) * illumination * 1.56;
          tint *= mix(vec3(1.), vec3(.28,.48,.66), meadowShadow(root.xz, uTime));
          vec4 worldPosition = vec4(world, 1.0);
          vec4 mvPosition = viewMatrix * worldPosition;
          vec3 transformedNormal = mat3(viewMatrix) * vec3(0., 1., 0.);
          #include <shadowmap_vertex>
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: `
        varying vec3 tint;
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
            if (blade.a < 0.48) discard;
            painted *= 0.84 + 0.32 * blade.r;
          }
          painted *= mix(vec3(0.24, 0.45, 0.58), vec3(1.0), getShadowMask());
          gl_FragColor = vec4(painted, 1.0);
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
    const palette = [0xfffdfc, 0xffdc5a, 0xe27acd, 0x37daff];
    for (const flower of [false, true]) {
      const count = flower ? 860 : 15200;
      const mesh = new THREE.InstancedMesh(tuft(flower), mat, count);
      mesh.receiveShadow = true;
      let placed = 0;
      for (let i = 0; i < count * 5 && placed < count; i++) {
        const shoulder = i < count * 0.11;
        const z = shoulder ? -9 + 26 * rand() : (rand() - 0.5) * 95;
        const x = shoulder ? roadX(z) + (i % 2 ? -1 : 1) * (2.28 + rand() * 4.6) : (rand() - 0.5) * 95;
        if (isClear(x, z, waterBounds)) continue;
        const patch = 0.5 + 0.5 * Math.sin(x * 0.8 - z * 0.34) * Math.cos(z * 0.72);
        const roadside = z > -9 && z < 20 ? THREE.MathUtils.smoothstep(Math.abs(x - roadX(z)), 2.42, 3.28) : 1;
        const taper = 0.5 + 0.5 * roadside;
        const size = taper * (flower ? 0.76 + 0.36 * rand() : 0.49 + 0.36 * rand() + patch * 0.32);
        dummy.position.set(x, meadowHeight(x, z) - 0.027, z);
        dummy.rotation.y = rand() * Math.PI * 2;
        dummy.scale.set(flower ? size : taper * (0.75 + rand() * 0.37), size, flower ? size : taper * 0.95);
        dummy.updateMatrix();
        mesh.setMatrixAt(placed, dummy.matrix);
        if (flower) color.setHex(palette[Math.floor(rand() * 4)]);
        else color.setScalar(rand() * 0.44 + patch * 0.56);
        mesh.setColorAt(placed++, color);
      }
      mesh.count = placed;
      this.group.add(mesh);
    }
    this.addSteam();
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
        void main() {
          float id = float(gl_InstanceID);
          float t = fract(uTime / 5.4 + id / 20.0);
          vec3 plume = vec3(9.0 * t * t + sin(id * 23.0) * t, 7.6 * t - t * t, -4.3 * t * t);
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

  public update(dt: number, playerPos: THREE.Vector3, sunColor: THREE.Color, hemiSky: THREE.Color, sunDir: THREE.Vector3): void {
    this.time.value += dt;
    this.player.copy(playerPos);
    this.sun.copy(sunColor);
    this.ambient.copy(hemiSky);
    this.direction.copy(sunDir);
  }
}
