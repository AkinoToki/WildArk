import * as THREE from 'three';

export type TimeOfDayMode = 'day' | 'dusk' | 'night';

interface AtmospherePreset {
  zenith: THREE.Color;
  horizon: THREE.Color;
  groundBounce: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
  sunColor: THREE.Color;
  sunIntensity: number;
  sunPos: THREE.Vector3;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  rimColor: THREE.Color;
  rimIntensity: number;
  exposure: number;
  starOpacity: number;
  nightGlow: number; // 0 in day, 0.45 in dusk, 1.0 in night
  fireflyOpacity: number;
  cloudTint: THREE.Color;
}

const PRESETS: Record<TimeOfDayMode, AtmospherePreset> = {
  day: {
    zenith: new THREE.Color('#6db3f2'),
    horizon: new THREE.Color('#e8f2fc'),
    groundBounce: new THREE.Color('#8bb374'),
    fogColor: new THREE.Color('#dcebfb'),
    fogDensity: 0.0052,
    sunColor: new THREE.Color('#fff9eb'),
    sunIntensity: 2.1,
    sunPos: new THREE.Vector3(44, 58, -32),
    hemiSky: new THREE.Color('#d8eeff'),
    hemiGround: new THREE.Color('#6f8c60'),
    hemiIntensity: 1.15,
    rimColor: new THREE.Color('#a5d8ff'),
    rimIntensity: 0.55,
    exposure: 1.08,
    starOpacity: 0.0,
    nightGlow: 0.1,
    fireflyOpacity: 0.0,
    cloudTint: new THREE.Color('#ffffff'),
  },
  dusk: {
    zenith: new THREE.Color('#2d2559'),
    horizon: new THREE.Color('#fb8c52'),
    groundBounce: new THREE.Color('#6d4c41'),
    fogColor: new THREE.Color('#e39774'),
    fogDensity: 0.0064,
    sunColor: new THREE.Color('#ff9d52'),
    sunIntensity: 2.55,
    sunPos: new THREE.Vector3(-58, 17, -48),
    hemiSky: new THREE.Color('#f9a876'),
    hemiGround: new THREE.Color('#473545'),
    hemiIntensity: 0.92,
    rimColor: new THREE.Color('#ff7b3b'),
    rimIntensity: 1.15,
    exposure: 1.04,
    starOpacity: 0.25,
    nightGlow: 0.65,
    fireflyOpacity: 0.35,
    cloudTint: new THREE.Color('#ffbf96'),
  },
  night: {
    zenith: new THREE.Color('#060d1f'),
    horizon: new THREE.Color('#1a2a4a'),
    groundBounce: new THREE.Color('#132238'),
    fogColor: new THREE.Color('#13213b'),
    fogDensity: 0.0072,
    sunColor: new THREE.Color('#a7c7ff'),
    sunIntensity: 1.05,
    sunPos: new THREE.Vector3(32, 42, -55),
    hemiSky: new THREE.Color('#3b598a'),
    hemiGround: new THREE.Color('#10192b'),
    hemiIntensity: 0.72,
    rimColor: new THREE.Color('#38bdf8'),
    rimIntensity: 0.85,
    exposure: 1.02,
    starOpacity: 1.0,
    nightGlow: 1.0,
    fireflyOpacity: 1.0,
    cloudTint: new THREE.Color('#3a4f73'),
  },
};

/**
 * Manages Global Illumination (PMREM sky environment reflections), ACES tone mapping,
 * distant low-contrast snow peaks & rolling clouds, 4.6s smooth 3-phase Day/Dusk/Night
 * transitions, warm night window glow, twinkling stars, and grass-tip fireflies/motes.
 */
export class AtmosphereController {
  public readonly scene: THREE.Scene;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly rimLight: THREE.DirectionalLight;
  public readonly bounceLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public usePmremIbl = false;

  public currentMode: TimeOfDayMode = 'day';
  private fromPreset: AtmospherePreset;
  private toPreset: AtmospherePreset;
  private transitionProgress = 1;
  private readonly transitionDuration = 4.6; // Smooth 4.6s cinematic sky shift

  private skyMat!: THREE.ShaderMaterial;
  private starMat!: THREE.ShaderMaterial;
  private starPoints!: THREE.Points;
  private fireflyMat!: THREE.ShaderMaterial;
  private fireflyPoints!: THREE.Points;
  private clouds: THREE.Mesh[] = [];
  private cloudMat!: THREE.MeshStandardMaterial;
  private pmrem: THREE.PMREMGenerator | null = null;
  private envScene = new THREE.Scene();
  private envSkyMat!: THREE.ShaderMaterial;
  private currentEnvRT: THREE.WebGLRenderTarget | null = null;

  private windowLampMat: THREE.MeshStandardMaterial;
  private elapsed = 0;

  // Live interpolated colors exposed for InteractiveWater
  public readonly liveHorizonColor = new THREE.Color('#e8f2fc');
  public readonly liveZenithColor = new THREE.Color('#6db3f2');
  public readonly liveSunColor = new THREE.Color('#fff9eb');
  public readonly liveSunDir = new THREE.Vector3(0.5, 0.7, -0.4).normalize();

  constructor(
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
    windowLampMat: THREE.MeshStandardMaterial
  ) {
    this.scene = scene;
    this.renderer = renderer;
    this.windowLampMat = windowLampMat;
    this.fromPreset = PRESETS.day;
    this.toPreset = PRESETS.day;

    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = PRESETS.day.exposure;

    this.scene.fog = new THREE.FogExp2(PRESETS.day.fogColor.getHex(), PRESETS.day.fogDensity);

    // 4-Light Analytical Global Illumination Rig (Instant boot, zero startup stall!)
    this.hemiLight = new THREE.HemisphereLight(
      PRESETS.day.hemiSky,
      PRESETS.day.hemiGround,
      PRESETS.day.hemiIntensity
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(PRESETS.day.sunColor, PRESETS.day.sunIntensity);
    this.sunLight.position.copy(PRESETS.day.sunPos);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.03;
    this.sunLight.shadow.camera.left = -62;
    this.sunLight.shadow.camera.right = 62;
    this.sunLight.shadow.camera.top = 62;
    this.sunLight.shadow.camera.bottom = -62;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 190;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(PRESETS.day.rimColor, PRESETS.day.rimIntensity);
    this.rimLight.position.set(-40, 28, 48);
    this.scene.add(this.rimLight);

    this.bounceLight = new THREE.DirectionalLight(PRESETS.day.groundBounce, 0.36);
    this.bounceLight.position.set(18, -24, 24);
    this.scene.add(this.bounceLight);

    this.buildSkyDomeAndIBL();
    this.buildDistantMountainsAndClouds();
    this.buildStarfield();
    this.buildFireflies();

    this.applyInterpolated(1.0, false);
  }

  /**
   * User-controlled toggle for hardware-GPU PMREM sky-dome IBL reflections.
   */
  public setPmremIblEnabled(enabled: boolean): void {
    this.usePmremIbl = enabled;
    if (enabled) {
      if (!this.pmrem) {
        this.pmrem = new THREE.PMREMGenerator(this.renderer);
      }
      this.refreshPMREM();
    } else {
      this.scene.environment = null;
    }
  }

  private buildSkyDomeAndIBL(): void {
    const makeSkyMat = () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uZenith: { value: PRESETS.day.zenith.clone() },
          uHorizon: { value: PRESETS.day.horizon.clone() },
          uGround: { value: PRESETS.day.groundBounce.clone() },
          uSunDir: { value: PRESETS.day.sunPos.clone().normalize() },
          uSunColor: { value: PRESETS.day.sunColor.clone() },
        },
        vertexShader: `
          varying vec3 vWorldDir;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldDir = normalize(position);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform vec3 uZenith;
          uniform vec3 uHorizon;
          uniform vec3 uGround;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          varying vec3 vWorldDir;
          void main() {
            vec3 d = normalize(vWorldDir);
            float h = d.y;
            vec3 sky = h >= 0.0
              ? mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.52))
              : mix(uHorizon, uGround, pow(clamp(-h, 0.0, 1.0), 0.45));
            float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
            sky += uSunColor * (pow(sunDot, 16.0) * 0.28 + pow(sunDot, 180.0) * 1.1);
            gl_FragColor = vec4(sky, 1.0);
          }
        `,
      });

    this.skyMat = makeSkyMat();
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(190, 16, 10), this.skyMat);
    this.scene.add(skyDome);

    this.envSkyMat = makeSkyMat();
    const envDome = new THREE.Mesh(new THREE.SphereGeometry(20, 12, 8), this.envSkyMat);
    this.envScene.add(envDome);
  }

  private refreshPMREM(): void {
    if (!this.pmrem || !this.usePmremIbl) return;
    const nextRT = this.pmrem.fromScene(this.envScene, 0.03);
    this.scene.environment = nextRT.texture;
    this.scene.environmentIntensity = 0.72;
    if (this.currentEnvRT) {
      this.currentEnvRT.dispose();
    }
    this.currentEnvRT = nextRT;
  }

  private buildDistantMountainsAndClouds(): void {
    // Low-contrast distant Terra snow mountain silhouette ring (lightweight Lambert!)
    const mountainGroup = new THREE.Group();
    const rockMat = new THREE.MeshLambertMaterial({ color: 0x8ea3bd });
    const snowMat = new THREE.MeshLambertMaterial({ color: 0xeaf2fb });

    const peakCount = 18;
    for (let i = 0; i < peakCount; i++) {
      const angle = (i / peakCount) * Math.PI * 2;
      const dist = 108 + (i % 3) * 14;
      const h = 24 + ((i * 19) % 26);
      const r = 20 + ((i * 11) % 14);

      const peak = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), rockMat);
      peak.position.set(Math.cos(angle) * dist, h * 0.42 - 4, Math.sin(angle) * dist);
      peak.rotation.y = i * 0.7;
      mountainGroup.add(peak);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.46, h * 0.46, 5), snowMat);
      cap.position.set(Math.cos(angle) * dist, h * 0.69 - 4, Math.sin(angle) * dist);
      cap.rotation.y = i * 0.7;
      mountainGroup.add(cap);
    }
    this.scene.add(mountainGroup);

    // Drifting mountain mist clouds (lightweight Lambert!)
    this.cloudMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.75,
    }) as unknown as THREE.MeshStandardMaterial;
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2;
      const dist = 78 + (i % 3) * 16;
      const cloud = new THREE.Mesh(
        new THREE.SphereGeometry(7 + (i % 3) * 2.5, 8, 6),
        this.cloudMat
      );
      cloud.scale.set(2.4, 0.48, 1.25);
      cloud.position.set(Math.cos(angle) * dist, 19 + (i % 4) * 5, Math.sin(angle) * dist);
      cloud.userData = { angle, dist, speed: 0.008 + (i % 3) * 0.003 };
      this.scene.add(cloud);
      this.clouds.push(cloud);
    }
  }

  private buildStarfield(): void {
    const count = 650;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.12 + Math.random() * 0.88); // upper hemisphere
      const r = 188;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      phases[i] = Math.random() * 6.283;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.starMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
      vertexShader: `
        attribute float aPhase;
        varying float vPhase;
        void main() {
          vPhase = aPhase;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = 2.6 + sin(aPhase * 3.0) * 1.1;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOpacity;
        varying float vPhase;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float twinkle = 0.55 + 0.45 * sin(uTime * 2.8 + vPhase * 5.0);
          float alpha = smoothstep(0.5, 0.05, d) * twinkle * uOpacity;
          gl_FragColor = vec4(0.92, 0.96, 1.0, alpha);
        }
      `,
    });
    this.starPoints = new THREE.Points(geo, this.starMat);
    this.starPoints.visible = false;
    this.scene.add(this.starPoints);
  }

  private buildFireflies(): void {
    // Staggered warm-gold & Rhodes-cyan fireflies/originium motes hovering over grass tips at dusk/night
    const count = 120;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 86;
      positions[i * 3 + 1] = 0.7 + Math.random() * 3.2;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 86;
      seeds[i * 3] = Math.random() * 6.28;
      seeds[i * 3 + 1] = 0.6 + Math.random() * 1.4;
      seeds[i * 3 + 2] = i % 3 === 0 ? 1.0 : 0.0;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));

    this.fireflyMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
      vertexShader: `
        attribute vec3 aSeed;
        uniform float uTime;
        varying vec3 vSeed;
        void main() {
          vSeed = aSeed;
          vec3 p = position;
          p.x += sin(uTime * 0.7 * aSeed.y + aSeed.x) * 1.2;
          p.y += sin(uTime * 1.1 * aSeed.y + aSeed.x * 2.0) * 0.45;
          p.z += cos(uTime * 0.65 * aSeed.y + aSeed.x) * 1.2;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(90.0 / max(1.0, -mv.z), 3.0, 11.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOpacity;
        varying vec3 vSeed;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float blink = smoothstep(-0.2, 0.9, sin(uTime * 2.2 * vSeed.y + vSeed.x * 3.7));
          vec3 col = mix(vec3(1.0, 0.85, 0.35), vec3(0.32, 0.86, 1.0), vSeed.z);
          float alpha = smoothstep(0.5, 0.0, d) * blink * uOpacity;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    this.fireflyPoints = new THREE.Points(geo, this.fireflyMat);
    this.fireflyPoints.visible = false;
    this.scene.add(this.fireflyPoints);
  }

  public setMode(mode: TimeOfDayMode): void {
    if (mode === this.currentMode && this.transitionProgress >= 1) return;
    // Snapshot current live values as starting preset for seamless mid-transition switching
    const t = this.smoothstep(this.transitionProgress);
    this.fromPreset = this.lerpPreset(this.fromPreset, this.toPreset, t);
    this.toPreset = PRESETS[mode];
    this.currentMode = mode;
    this.transitionProgress = 0;
  }

  public cycleMode(): TimeOfDayMode {
    const order: TimeOfDayMode[] = ['day', 'dusk', 'night'];
    const next = order[(order.indexOf(this.currentMode) + 1) % order.length];
    this.setMode(next);
    return next;
  }

  private smoothstep(x: number): number {
    const c = Math.max(0, Math.min(1, x));
    return c * c * (3 - 2 * c);
  }

  private lerpPreset(a: AtmospherePreset, b: AtmospherePreset, t: number): AtmospherePreset {
    return {
      zenith: a.zenith.clone().lerp(b.zenith, t),
      horizon: a.horizon.clone().lerp(b.horizon, t),
      groundBounce: a.groundBounce.clone().lerp(b.groundBounce, t),
      fogColor: a.fogColor.clone().lerp(b.fogColor, t),
      fogDensity: THREE.MathUtils.lerp(a.fogDensity, b.fogDensity, t),
      sunColor: a.sunColor.clone().lerp(b.sunColor, t),
      sunIntensity: THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, t),
      sunPos: a.sunPos.clone().lerp(b.sunPos, t),
      hemiSky: a.hemiSky.clone().lerp(b.hemiSky, t),
      hemiGround: a.hemiGround.clone().lerp(b.hemiGround, t),
      hemiIntensity: THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, t),
      rimColor: a.rimColor.clone().lerp(b.rimColor, t),
      rimIntensity: THREE.MathUtils.lerp(a.rimIntensity, b.rimIntensity, t),
      exposure: THREE.MathUtils.lerp(a.exposure, b.exposure, t),
      starOpacity: THREE.MathUtils.lerp(a.starOpacity, b.starOpacity, t),
      nightGlow: THREE.MathUtils.lerp(a.nightGlow, b.nightGlow, t),
      fireflyOpacity: THREE.MathUtils.lerp(a.fireflyOpacity, b.fireflyOpacity, t),
      cloudTint: a.cloudTint.clone().lerp(b.cloudTint, t),
    };
  }

  private applyInterpolated(tRaw: number, forcePmrem: boolean): void {
    const t = this.smoothstep(tRaw);
    const p = this.lerpPreset(this.fromPreset, this.toPreset, t);

    this.liveZenithColor.copy(p.zenith);
    this.liveHorizonColor.copy(p.horizon);
    this.liveSunColor.copy(p.sunColor);
    this.liveSunDir.copy(p.sunPos).normalize();

    for (const mat of [this.skyMat, this.envSkyMat]) {
      mat.uniforms.uZenith.value.copy(p.zenith);
      mat.uniforms.uHorizon.value.copy(p.horizon);
      mat.uniforms.uGround.value.copy(p.groundBounce);
      mat.uniforms.uSunDir.value.copy(this.liveSunDir);
      mat.uniforms.uSunColor.value.copy(p.sunColor);
    }

    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(p.fogColor);
    fog.density = p.fogDensity;

    this.sunLight.color.copy(p.sunColor);
    this.sunLight.intensity = p.sunIntensity;
    this.sunLight.position.copy(p.sunPos);

    this.hemiLight.color.copy(p.hemiSky);
    this.hemiLight.groundColor.copy(p.hemiGround);
    this.hemiLight.intensity = p.hemiIntensity;

    this.rimLight.color.copy(p.rimColor);
    this.rimLight.intensity = p.rimIntensity;
    this.bounceLight.color.copy(p.groundBounce);

    this.renderer.toneMappingExposure = p.exposure;
    this.starMat.uniforms.uOpacity.value = p.starOpacity;
    this.starPoints.visible = p.starOpacity > 0.01;
    this.fireflyMat.uniforms.uOpacity.value = p.fireflyOpacity;
    this.fireflyPoints.visible = p.fireflyOpacity > 0.01;
    this.cloudMat.color.copy(p.cloudTint);

    // Night warm glowing windows on observation tower & sky aerie
    this.windowLampMat.emissiveIntensity = 0.15 + p.nightGlow * 2.1;

    if (forcePmrem && this.usePmremIbl) {
      this.refreshPMREM();
    }
  }

  public update(dt: number): void {
    this.elapsed += dt;
    this.starMat.uniforms.uTime.value = this.elapsed;
    this.fireflyMat.uniforms.uTime.value = this.elapsed;

    // Drift distant mountain clouds gently around the horizon
    for (const c of this.clouds) {
      c.userData.angle += c.userData.speed * dt;
      c.position.x = Math.cos(c.userData.angle) * c.userData.dist;
      c.position.z = Math.sin(c.userData.angle) * c.userData.dist;
    }

    if (this.transitionProgress < 1) {
      this.transitionProgress = Math.min(1, this.transitionProgress + dt / this.transitionDuration);
      const finished = this.transitionProgress >= 1;
      this.applyInterpolated(this.transitionProgress, finished);
    }
  }
}
