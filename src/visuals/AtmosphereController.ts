import { paintedDeck } from './SkyField';
import { planet } from './Planet';
import { cloudLight, cloudUniforms } from './CloudLight';
import { getBrushField } from './BrushField';
import * as THREE from 'three';
import { DRY, type WeatherState } from '../core/Weather';
import { EnvironmentBackdrop, type SkyPalette } from './EnvironmentBackdrop';

export type TimeOfDayMode = 'day' | 'dusk' | 'night';

interface AtmospherePreset extends SkyPalette {
  fogColor: THREE.Color;
  fogDensity: number;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  rimColor: THREE.Color;
  rimIntensity: number;
  exposure: number;
  starOpacity: number;
  nightGlow: number;
  fireflyOpacity: number;
}

const PROBE_INTENSITY = 0.34;
const STAR_COUNT = 1150;
const ASTRA_STARS = 192;
const starlight = {
  zenith: new THREE.Color('#071b70'), horizon: new THREE.Color('#537cce'),
  cloud: new THREE.Color('#6076b5'), fog: new THREE.Color('#48679e'),
  sun: new THREE.Color('#a7c9ff'), rim: new THREE.Color('#58d6ff'),
};

const PRESETS: Record<TimeOfDayMode, AtmospherePreset> = {
  day: {
    dusk: 0, night: 0,
    zenith: new THREE.Color('#478bd9'),
    horizon: new THREE.Color('#c2dcf3'),
    groundBounce: new THREE.Color('#afba91'),
    fogColor: new THREE.Color('#a7c2dc'),
    fogDensity: 0.01275,
    sunColor: new THREE.Color('#fff1d5'),
    sunIntensity: 5.40,
    // Side light grazes the bridge piers and south-facing village walls.
    sunPos: new THREE.Vector3(-72, 39, 25),
    hemiSky: new THREE.Color('#bcd8ef'),
    hemiGround: new THREE.Color('#8495ae'),
    hemiIntensity: 1.35,
    rimColor: new THREE.Color('#c6e4ff'),
    rimIntensity: 0.62,
    exposure: 1.03,
    starOpacity: 0.0,
    nightGlow: 0,
    fireflyOpacity: 0.0,
    cloudTint: new THREE.Color('#fffdf5'),
  },
  dusk: {
    dusk: 1, night: 0,
    zenith: new THREE.Color('#515f93'),
    horizon: new THREE.Color('#ffb981'),
    groundBounce: new THREE.Color('#6d4c41'),
    fogColor: new THREE.Color('#c1a1a5'),
    fogDensity: 0.0095,
    sunColor: new THREE.Color('#ffb26c'),
    sunIntensity: 3.25,
    sunPos: new THREE.Vector3(-38, 19, -68),
    hemiSky: new THREE.Color('#b2b3da'),
    hemiGround: new THREE.Color('#644859'),
    hemiIntensity: 1.04,
    rimColor: new THREE.Color('#ffb676'),
    rimIntensity: 0.68,
    exposure: 1.04,
    starOpacity: 0.08,
    nightGlow: 0.65,
    fireflyOpacity: 0.35,
    cloudTint: new THREE.Color('#ffc289'),
  },
  night: {
    dusk: 0, night: 1,
    zenith: new THREE.Color('#101945'),
    horizon: new THREE.Color('#37678d'),
    groundBounce: new THREE.Color('#132238'),
    fogColor: new THREE.Color('#244263'),
    fogDensity: 0.011,
    sunColor: new THREE.Color('#87bafa'),
    sunIntensity: 1.22,
    sunPos: new THREE.Vector3(29, 20, -72),
    hemiSky: new THREE.Color('#729fce'),
    hemiGround: new THREE.Color('#49597f'),
    hemiIntensity: 1.15,
    rimColor: new THREE.Color('#66aaff'),
    rimIntensity: 0.86,
    exposure: 1.11,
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

  private readonly shadowRight = new THREE.Vector3();
  private readonly shadowUp = new THREE.Vector3();
  private readonly backdrop: EnvironmentBackdrop;
  setCloudDetail(fine: boolean) { this.backdrop.setCloudDetail(fine); }
  addTreeline(spring: THREE.BufferGeometry) { this.scene.add(this.backdrop.treeline(spring)); }
  get skyUniforms() { return this.backdrop.uniforms; }
  get optics() { return this.backdrop.optics; }
  get windbreak() { return this.backdrop.windbreak; }
  get skyline() { return this.backdrop.skyline; }
  private starMat!: THREE.ShaderMaterial;
  private starPoints!: THREE.Points;
  private fireflyMat!: THREE.ShaderMaterial;
  private fireflyPoints!: THREE.Points;
  private probeStartIntensity = PROBE_INTENSITY;
  private probeMode?: TimeOfDayMode;
  private pmrem?: THREE.PMREMGenerator;
  private readonly reflections = new Map<TimeOfDayMode, THREE.WebGLRenderTarget>();
  private windowLampMat: THREE.MeshStandardMaterial;
  private elapsed = 0;
  private readonly weather = { ...DRY };
  private readonly frame = this.lerpPreset(PRESETS.day, PRESETS.day, 1);
  // Keep visual adaptation separate from time-of-day interpolation, so
  // a sunset or a PMREM refresh cannot snap the mine back to daylight.
  private mineGain = 1;
  private astra = 0;
  private astraFrom = 0;
  private astraTarget = 0;
  private astraElapsed = 0;

  // Live interpolated colors exposed for InteractiveWater
  public readonly liveHorizonColor = new THREE.Color('#d7e9f7');
  public readonly liveZenithColor = new THREE.Color('#3682c1');
  public readonly liveSunColor = new THREE.Color('#fff0cf');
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
    this.sunLight.shadow.mapSize.set(1536, 1536);
    this.sunLight.shadow.bias = -0.00015;
    this.sunLight.shadow.normalBias = 0.022;
    this.sunLight.shadow.camera.left = -62;
    this.sunLight.shadow.camera.right = 62;
    this.sunLight.shadow.camera.top = 62;
    this.sunLight.shadow.camera.bottom = -62;
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 170;
    this.scene.add(this.sunLight,this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(PRESETS.day.rimColor, PRESETS.day.rimIntensity);
    this.rimLight.position.set(-40, 28, 48);
    this.scene.add(this.rimLight);

    this.bounceLight = new THREE.DirectionalLight(PRESETS.day.groundBounce, 0.26);
    this.bounceLight.position.set(18, -24, 24);
    this.scene.add(this.bounceLight);

    this.backdrop = new EnvironmentBackdrop(scene, this.sunLight);
    this.buildStarfield();
    this.buildFireflies();

    this.applyInterpolated(1.0);
  }

  /**
   * User-controlled toggle for hardware-GPU PMREM sky-dome IBL reflections.
   */
  public setPmremIblEnabled(enabled: boolean): void {
    if (this.usePmremIbl === enabled) return;
    this.usePmremIbl = enabled;
    if (enabled) {
      this.refreshPMREM();
    } else {
      this.scene.environment = null;
    }
    this.applyInterpolated(this.transitionProgress);
  }

  // No convolution until explicit opt-in. Cache only three small sky probes,
  // independent of cloud drift; interpolate direct lighting during each change.
  private refreshPMREM(): void {
    const mode = this.currentMode;
    let rt = this.reflections.get(mode);
    if (!rt) {
      this.pmrem ??= new THREE.PMREMGenerator(this.renderer);
      this.backdrop.setLight(PRESETS[mode]);
      rt = this.pmrem.fromScene(this.backdrop.reflectionScene, 0, 0.1, 100, { size: 64 });
      this.reflections.set(mode, rt);
      // Only a dry sky is ever baked into the three cached probes.
      this.backdrop.setLight(this.frame, this.weather);
    }
    this.probeMode = mode;
    this.scene.environment = rt.texture;
    this.scene.environmentIntensity = PROBE_INTENSITY;
  }

  private buildStarfield(): void {
    const count = STAR_COUNT + ASTRA_STARS;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    // Keep the same landmarks across visits. Bake brightness, tint and
    // scintillation amplitude once; low, faint stars vary the most.
    const stars = new Uint8Array(count * 3);
    let seed = 7051;
    const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < STAR_COUNT; i++) {
      const theta = random() * Math.PI * 2;
      const y = .12 + random() * .88;
      const r = Math.sqrt(1 - y*y);
      positions[i * 3] = r * Math.cos(theta);
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = r * Math.sin(theta);
      phases[i] = random() * Math.PI * 2;
      const bright = random() ** 6;
      const low = 1 - THREE.MathUtils.smoothstep(y, .12, .70);
      stars[i * 3] = 255 * bright;
      stars[i * 3 + 1] = 255 * random() ** 2;
      stars[i * 3 + 2] = 255 * (.05 + .24 * low) * (1 - .5 * bright);
    }
    // A northern constellation in the same draw as the ordinary stars.
    // Negative phases identify the two loops and their eight bright anchors.
    for (let i = 0; i < ASTRA_STARS; i++) {
      const n = STAR_COUNT + i, a = i * Math.PI * 2 / ASTRA_STARS;
      positions[n * 3] = .47 * Math.cos(a);
      positions[n * 3 + 1] = .26 + .11 * Math.sin(2 * a) + .025 * Math.cos(a);
      positions[n * 3 + 2] = -1;
      phases[n] = (i % (ASTRA_STARS / 8) === 0 ? -10 : -1) - a;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aStar', new THREE.BufferAttribute(stars, 3, true));

    this.starMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uAstra: { value: 0 },
        uSunDir: { value: this.liveSunDir },
        ...cloudUniforms,
        waSky: { value: getBrushField() },
        uPlanet: planet,
        uBanks: this.backdrop.uniforms.uBanks,
      },
      vertexShader: `
        attribute float aPhase;
        attribute vec3 aStar;
        ${cloudLight}
        ${paintedDeck}
        uniform sampler2D waSky;
        uniform vec4 uPlanet;
        uniform float uTime;
        uniform vec3 uSunDir;
        varying vec4 vStar;
        varying float vPhase;
        void main() {
          vPhase = aPhase;
          vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
          gl_Position = clip.xyww;
          if (aPhase < 0.) {
            gl_PointSize = aPhase <= -10. ? 16. : 3.;
            vStar = vec4(0.);
            return;
          }
          // Feather outside the 1.6-degree disc. Stars fade into its aureole.
          float visible = 1. - smoothstep(.9975, .99955, dot(position,uSunDir));
          visible *= 1.-smoothstep(uPlanet.w-.001,uPlanet.w,dot(position,uPlanet.xyz));
          visible *= cloudSkyGap(waSky,cameraPosition,position);
          if(position.y<.535)visible*=1.-.75*bankPaint(position,waCloudTime,vec2(0.)).r;
          float flutter = .62*sin(uTime*(1.8+.33*aPhase)+aPhase*4.)
                        + .38*sin(uTime*(8.+4.*aStar.y)+aPhase);
          float intensity = (.42+.58*aStar.x) * (1.+aStar.z*flutter);
          vec3 tint = mix(vec3(.79,.91,1.),vec3(1.,.88,.73),aStar.y);
          vStar = vec4(tint, visible*intensity);
          gl_PointSize = 1.75 + 2.45*aStar.x;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOpacity;
        uniform float uAstra;
        varying vec4 vStar;
        varying float vPhase;
        void main() {
          if (vPhase < 0.) {
            vec2 q = abs(gl_PointCoord - .5);
            float rays = q.x + q.y + 17. * q.x * q.y;
            float shape = vPhase <= -10. ? rays : length(q);
            float shimmer = .68 + .32 * sin(uTime * 1.7 + vPhase * 2.);
            float alpha = (1. - smoothstep(.06, .5, shape)) * shimmer * uAstra;
            gl_FragColor = vec4(.34, .68, 1., alpha);
            return;
          }
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float alpha = (1.0 - smoothstep(0.04, 0.5, d)) * uOpacity * vStar.a;
          gl_FragColor = vec4(vStar.rgb, min(1.,alpha));
        }
      `,
    });
    this.starPoints = new THREE.Points(geo, this.starMat);
    this.starPoints.frustumCulled = false;
    this.starPoints.renderOrder = -999;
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
      positions[i * 3 + 1] = 0.55 + Math.random() ** 2 * 2.0;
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
          gl_PointSize = clamp(155.0 / max(1.0, -mv.z), 4.0, 17.0);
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
          float alpha = (exp(-d * d * 180.0) + 0.24 * exp(-d * d * 18.0)) * blink * uOpacity;
          gl_FragColor = vec4(col * 2.6, min(alpha, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.fireflyPoints = new THREE.Points(geo, this.fireflyMat);
    this.fireflyPoints.visible = false;
    this.scene.add(this.fireflyPoints);
  }

  /** Follow the eastern route without sliding the light's texel grid across
   * static buildings. Quantise in the shadow camera's two axes, not world X. */
  focusShadows(x: number, z?: number, y=0) {
    const sun = this.sunLight;
    const {camera, mapSize} = sun.shadow;
    // The R47 street only supplies X. A streamed world supplies both
    // axes, including negative local coordinates immediately after a rebase.
    const target = z===undefined ? sun.target.position.set(Math.max(0,x-23),0,0)
      : sun.target.position.set(x,THREE.MathUtils.clamp(y-3,-18,24),z);
    if (target.lengthSq()>0) {
      const right = this.shadowRight.crossVectors(camera.up,this.liveSunDir).normalize();
      const up = this.shadowUp.crossVectors(this.liveSunDir,right);
      const dx = (camera.right-camera.left) / mapSize.x;
      const dy = (camera.top-camera.bottom) / mapSize.y;
      const u = right.dot(target), v = up.dot(target);
      target.addScaledVector(right, Math.round(u/dx)*dx-u);
      target.addScaledVector(up, Math.round(v/dy)*dy-v);
    }
    sun.position.copy(this.liveSunDir).multiplyScalar(85).add(target);
  }

  public setMode(mode: TimeOfDayMode): void {
    if (mode === this.currentMode) return;
    // Snapshot current live values as starting preset for seamless mid-transition switching
    const t = this.smoothstep(this.transitionProgress);
    this.probeStartIntensity = this.usePmremIbl ? this.scene.environmentIntensity : PROBE_INTENSITY;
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

  // Reuse the per-frame palette as weather blends. Keep snapshots of the
  // dry cycle independent so an interrupted sunset never applies rain twice.
  private lerpPreset(a: AtmospherePreset, b: AtmospherePreset, t: number, out: AtmospherePreset = {
    ...a, zenith: a.zenith.clone(), horizon: a.horizon.clone(), groundBounce: a.groundBounce.clone(),
    fogColor: a.fogColor.clone(), sunColor: a.sunColor.clone(), sunPos: a.sunPos.clone(),
    hemiSky: a.hemiSky.clone(), hemiGround: a.hemiGround.clone(), rimColor: a.rimColor.clone(),
    cloudTint: a.cloudTint.clone()
  }): AtmospherePreset {
    out.dusk = THREE.MathUtils.lerp(a.dusk, b.dusk, t);
    out.night = THREE.MathUtils.lerp(a.night, b.night, t);
    out.zenith.lerpColors(a.zenith, b.zenith, t);
    out.horizon.lerpColors(a.horizon, b.horizon, t);
    out.groundBounce.lerpColors(a.groundBounce, b.groundBounce, t);
    out.fogColor.lerpColors(a.fogColor, b.fogColor, t);
    out.fogDensity = THREE.MathUtils.lerp(a.fogDensity, b.fogDensity, t);
    out.sunColor.lerpColors(a.sunColor, b.sunColor, t);
    out.sunIntensity = THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, t);
    out.sunPos.lerpVectors(a.sunPos, b.sunPos, t);
    out.hemiSky.lerpColors(a.hemiSky, b.hemiSky, t);
    out.hemiGround.lerpColors(a.hemiGround, b.hemiGround, t);
    out.hemiIntensity = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, t);
    out.rimColor.lerpColors(a.rimColor, b.rimColor, t);
    out.rimIntensity = THREE.MathUtils.lerp(a.rimIntensity, b.rimIntensity, t);
    out.exposure = THREE.MathUtils.lerp(a.exposure, b.exposure, t);
    out.starOpacity = THREE.MathUtils.lerp(a.starOpacity, b.starOpacity, t);
    out.nightGlow = THREE.MathUtils.lerp(a.nightGlow, b.nightGlow, t);
    out.fireflyOpacity = THREE.MathUtils.lerp(a.fireflyOpacity, b.fireflyOpacity, t);
    out.cloudTint.lerpColors(a.cloudTint, b.cloudTint, t);
    return out;
  }

  private applyInterpolated(tRaw: number): void {
    const t = this.smoothstep(tRaw);
    const p = this.lerpPreset(this.fromPreset, this.toPreset, t, this.frame);
    const { rain, mist, wet } = this.weather;
    // Tint the fresh frame before weather. Dry snapshots and the three cached
    // GI probes remain reusable if time of day changes during a fight.
    const w = this.astra;
    if (w > 0) {
      p.zenith.lerp(starlight.zenith, .98 * w);
      p.horizon.lerp(starlight.horizon, .89 * w);
      p.cloudTint.lerp(starlight.cloud, .98 * w);
      p.fogColor.lerp(starlight.fog, .8 * w);
      p.sunColor.lerp(starlight.sun, .55 * w);
      p.sunIntensity *= 1 - .61 * w * (1 - p.night);
      p.rimColor.lerp(starlight.rim, .85 * w);
      p.rimIntensity += .66 * w;
      p.starOpacity += (1 - p.starOpacity) * w;
      p.nightGlow += (1 - p.nightGlow) * .65 * w;
      p.dusk *= 1 - .94 * w;
      p.night += (1 - p.night) * .92 * w;
    }
    // A passing bank takes away direct light, while the open part of
    // the sky continues to fill the operator, the water and the ruins.
    // A bright overcast gap above the wet street, while the same front
    // at night still darkens the sky. Use continuous weights at sunset.
    const daylight = Math.max(0, 1-p.night-p.dusk);
    const overcast = daylight*rain;
    p.zenith.lerp(p.horizon, .19*mist+.05*wet+.48*overcast).multiplyScalar(1-.53*rain+.20*overcast);
    p.horizon.lerp(p.hemiSky, .27*rain).multiplyScalar(1-.32*rain+.19*overcast);
    p.cloudTint.lerp(p.horizon, .32*rain-.08*overcast);
    p.fogColor.lerp(p.horizon, .47*mist+.23*rain+.105*overcast);
    // Split the cooler shadows from the silver haze instead of tinting
    // every unlit wall and shirt with the same blue.
    p.hemiSky.b *= 1-.08*overcast;
    p.fogColor.r *= 1+.079*overcast;
    p.fogDensity += .0011*rain + .0031*mist + .00024*overcast;
    p.sunIntensity *= 1-.40*rain-.06*mist+.058*overcast;
    p.sunColor.r *= 1-.26*rain;
    p.sunColor.g *= 1-.18*rain;
    p.sunColor.b *= 1-.08*rain;
    p.hemiIntensity *= 1+.23*rain+.07*mist;
    p.hemiGround.multiplyScalar(1-.17*wet);
    p.groundBounce.multiplyScalar(1-.18*wet);
    p.rimIntensity *= 1+.19*mist;
    p.starOpacity *= 1-.95*rain;
    p.fireflyOpacity *= 1-.68*rain;
    p.nightGlow += .1*(1-p.nightGlow)*rain;

    this.liveZenithColor.copy(p.zenith);
    this.liveHorizonColor.copy(p.horizon);
    this.liveSunColor.copy(p.sunColor);
    this.liveSunDir.copy(p.sunPos).normalize();

    this.backdrop.setLight(p, this.weather);

    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(p.fogColor);
    // HDR targets mix fog in linear light before the final ACES conversion.
    // Match the direct path's contrast on the abutments and shadowed cliff feet.
    fog.density = p.fogDensity * (this.scene.userData.openWorld ? .29 : 1) * (this.usePmremIbl ? .61 + .24 * p.night : 1);

    this.sunLight.color.copy(p.sunColor);
    this.sunLight.intensity = p.sunIntensity;
    this.sunLight.position.copy(this.liveSunDir).multiplyScalar(85).add(this.sunLight.target.position);

    this.hemiLight.color.copy(p.hemiSky);
    this.hemiLight.groundColor.copy(p.hemiGround);
    this.hemiLight.intensity = p.hemiIntensity;

    this.rimLight.color.copy(p.rimColor);
    this.rimLight.intensity = p.rimIntensity;
    this.bounceLight.color.copy(p.groundBounce);

    this.renderer.toneMappingExposure = p.exposure * this.mineGain;
    this.starMat.uniforms.uOpacity.value = p.starOpacity;
    this.starMat.uniforms.uAstra.value = w * (1 - .64 * rain);
    this.starPoints.geometry.setDrawRange(0, STAR_COUNT + (w > 0 ? ASTRA_STARS : 0));
    this.starPoints.visible = p.starOpacity > 0.01 || w > .01;
    this.fireflyMat.uniforms.uOpacity.value = p.fireflyOpacity;
    this.fireflyPoints.visible = p.fireflyOpacity > 0.01;

    // Night warm glowing windows on observation tower & sky aerie
    this.windowLampMat.emissiveIntensity = 0.1 + p.nightGlow * 3.1;
    this.windowLampMat.emissive.setRGB(1.0, 0.51 - 0.19 * p.nightGlow, 0.06 - 0.04 * p.nightGlow);

    // Fade only indirect reflections around the hand-off. Leave the four
    // lights interpolating continuously even if a transition is interrupted.
    if (this.usePmremIbl) {
      if (t >= 0.5 && this.probeMode !== this.currentMode) this.refreshPMREM();
      const intensity = t < 0.5 ? this.probeStartIntensity : PROBE_INTENSITY;
      this.scene.environmentIntensity = intensity * THREE.MathUtils.smoothstep(Math.abs(t - 0.5), 0, 0.36);
    }
  }

  public update(dt: number, weather: Readonly<WeatherState> = DRY, astraStrength = 0, shaftY = 0): void {
    this.elapsed += dt;
    this.starMat.uniforms.uTime.value = this.elapsed;
    this.fireflyMat.uniforms.uTime.value = this.elapsed;

    const { rain, mist, wet, wind } = weather;
    const prev = this.weather;
    const target = THREE.MathUtils.clamp(astraStrength, 0, 1);
    if (target !== this.astraTarget) {
      this.astraFrom = this.astra;
      this.astraTarget = target;
      this.astraElapsed = 0;
    }
    const changing = target !== this.astra;
    if (changing) {
      this.astraElapsed += dt;
      const duration = target > this.astraFrom ? 2.2 : 2.6;
      this.astra = this.astraElapsed >= duration ? target :
        THREE.MathUtils.lerp(this.astraFrom, target, this.smoothstep(this.astraElapsed / duration));
    }
    if (changing || this.transitionProgress < 1 || rain !== prev.rain || mist !== prev.mist ||
        wet !== prev.wet || wind !== prev.wind) {
      Object.assign(prev, weather);
      this.transitionProgress = Math.min(1, this.transitionProgress + dt / this.transitionDuration);
      this.applyInterpolated(this.transitionProgress);
    }
    const deep = THREE.MathUtils.smoothstep(-shaftY, .85, 9.4);
    this.mineGain = THREE.MathUtils.damp(this.mineGain,1+.48*deep,2.2,Math.max(0,dt));
    this.renderer.toneMappingExposure = this.frame.exposure * this.mineGain;
    this.backdrop.update(this.elapsed);
  }
}
