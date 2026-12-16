import * as THREE from 'three';

const MAX_RIPPLES = 8;

export interface WaterBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  surfaceY: number;
}

/**
 * Custom GLSL Interactive Water with wind waves, animated caustics,
 * Fresnel sky reflection, shoreline foam, and up to 8 simultaneous
 * real-time expanding ripple rings from player footsteps, buoyant crates,
 * ice constructs, and Originium Arts impacts.
 */
export class InteractiveWater {
  public readonly group = new THREE.Group();
  private readonly mat: THREE.ShaderMaterial;
  private readonly ripples: THREE.Vector4[] = [];
  private rippleCursor = 0;
  private elapsed = 0;
  private readonly bounds: WaterBounds;

  constructor(bounds: WaterBounds) {
    this.bounds = bounds;
    for (let i = 0; i < MAX_RIPPLES; i++) {
      this.ripples.push(new THREE.Vector4(0, 0, -999, 0));
    }

    const w = bounds.maxX - bounds.minX;
    const d = bounds.maxZ - bounds.minZ;
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cz = (bounds.minZ + bounds.maxZ) / 2;

    // Shallow sunlit sandy/teal lake bed beneath the translucent water
    const bed = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ color: 0x164e63, roughness: 0.9 })
    );
    bed.rotation.x = -Math.PI / 2;
    bed.position.set(cx, bounds.surfaceY - 0.55, cz);
    this.group.add(bed);

    const geo = new THREE.PlaneGeometry(w, d, 28, 28);
    geo.rotateX(-Math.PI / 2);

    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uSkyHorizon: { value: new THREE.Color('#e8f2fc') },
        uSkyZenith: { value: new THREE.Color('#6db3f2') },
        uSunColor: { value: new THREE.Color('#fff9eb') },
        uSunDir: { value: new THREE.Vector3(0.5, 0.7, -0.4).normalize() },
        uBounds: { value: new THREE.Vector4(bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ) },
        uIslandCenter: { value: new THREE.Vector2(-26, -2) },
        uRipples: { value: this.ripples },
      },
      vertexShader: `
        uniform float uTime;
        uniform vec4 uRipples[${MAX_RIPPLES}];
        varying vec3 vWorldPos;
        varying float vWaveHeight;
        varying float vRippleCrest;

        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          // Layered wind waves
          float w1 = sin(wp.x * 0.55 + uTime * 1.9) * cos(wp.z * 0.45 + uTime * 1.3) * 0.055;
          float w2 = sin(wp.x * 1.2 - wp.z * 0.9 + uTime * 2.7) * 0.025;
          float rippleH = 0.0;
          float crest = 0.0;

          for (int i = 0; i < ${MAX_RIPPLES}; i++) {
            vec4 r = uRipples[i];
            float age = uTime - r.z;
            if (age > 0.0 && age < 2.8 && r.w > 0.01) {
              float dist = length(wp.xz - r.xy);
              float front = age * 5.2;
              float band = exp(-pow(dist - front, 2.0) * 1.45);
              float fade = (1.0 - age / 2.8) * r.w;
              float wave = sin((dist - front) * 5.8) * band * fade;
              rippleH += wave * 0.16;
              crest += abs(wave) * 1.6;
            }
          }

          wp.y += w1 + w2 + rippleH;
          vWorldPos = wp.xyz;
          vWaveHeight = w1 + w2 + rippleH;
          vRippleCrest = clamp(crest, 0.0, 1.0);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSkyHorizon;
        uniform vec3 uSkyZenith;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform vec4 uBounds;
        uniform vec2 uIslandCenter;

        varying vec3 vWorldPos;
        varying float vWaveHeight;
        varying float vRippleCrest;

        // Crisp stylized caustic pattern
        float caustics(vec2 p, float t) {
          float a = sin(p.x * 1.6 + t * 1.3 + sin(p.y * 1.4 - t));
          float b = cos(p.y * 1.8 - t * 1.1 + cos(p.x * 1.3 + t * 0.8));
          return pow(clamp(0.5 + 0.5 * a * b, 0.0, 1.0), 3.0);
        }

        void main() {
          vec3 V = normalize(cameraPosition - vWorldPos);
          // Smooth analytical wave normal (zero faceted shading, fast across all GPUs)
          float nx = cos(vWorldPos.x * 0.55 + uTime * 1.9) * 0.08 + cos(vWorldPos.x * 1.2 - vWorldPos.z * 0.9 + uTime * 2.7) * 0.05;
          float nz = -sin(vWorldPos.z * 0.45 + uTime * 1.3) * 0.08 - cos(vWorldPos.x * 1.2 - vWorldPos.z * 0.9 + uTime * 2.7) * 0.04;
          vec3 N = normalize(vec3(-nx, 1.0, -nz));

          // Fresnel reflection
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
          vec3 shallowCol = vec3(0.16, 0.68, 0.86);
          vec3 deepCol = vec3(0.05, 0.32, 0.50);

          // Shoreline & central island distance for shallow gradient + crisp foam
          float edgeX = min(vWorldPos.x - uBounds.x, uBounds.y - vWorldPos.x);
          float edgeZ = min(vWorldPos.z - uBounds.z, uBounds.w - vWorldPos.z);
          float shoreDist = min(edgeX, edgeZ);
          float islandDist = max(abs(vWorldPos.x - uIslandCenter.x), abs(vWorldPos.z - uIslandCenter.y)) - 3.6;
          float minEdge = min(shoreDist, max(0.0, islandDist));

          vec3 baseWater = mix(shallowCol, deepCol, smoothstep(0.0, 4.5, minEdge));

          // Animated underwater sun caustics
          float c = caustics(vWorldPos.xz * 0.7, uTime) * smoothstep(6.5, 0.5, minEdge * 0.6 + 0.5);
          baseWater += uSunColor * c * 0.28;

          // Sky reflection & sun sparkle
          vec3 reflSky = mix(uSkyHorizon, uSkyZenith, 0.45);
          vec3 col = mix(baseWater, reflSky, clamp(fresnel * 0.72 + 0.12, 0.0, 0.85));

          vec3 H = normalize(normalize(uSunDir) + V);
          float spec = pow(max(dot(N, H), 0.0), 96.0);
          col += uSunColor * spec * 1.15;

          // Shoreline foam & interactive ripple foam rings
          float shoreFoam = smoothstep(0.95, 0.12, minEdge + sin(vWorldPos.x * 2.5 + uTime * 2.0) * 0.14);
          float foam = clamp(shoreFoam * 0.75 + vRippleCrest * 0.85, 0.0, 1.0);
          col = mix(col, vec3(0.95, 0.99, 1.0), foam * 0.82);

          float alpha = mix(0.76, 0.94, clamp(fresnel + foam, 0.0, 1.0));
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    const waterMesh = new THREE.Mesh(geo, this.mat);
    waterMesh.position.set(cx, bounds.surfaceY, cz);
    this.group.add(waterMesh);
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
