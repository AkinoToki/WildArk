import { collapseFlash } from './FieldLights';
import { vfxMasks } from './VfxMasks';
import * as THREE from 'three';

const { smoothstep, clamp } = THREE.MathUtils;
const tau = 2 * Math.PI;
const voidBlue = new THREE.Color(0x03050c);
const whiteGold = new THREE.Color(0xffecbc).multiplyScalar(3);

export { collapseFlash };

// The disk lives in world space. Its lensed image follows the apparent limb
// of the sphere, with the far half stretched into an arch above the disk.
function band(lens: boolean, uniforms: Record<string, THREE.IUniform>) {
  const geometry = new THREE.RingGeometry(lens ? .99 : 1.12, 2.9, 96);
  const material = new THREE.ShaderMaterial({
    uniforms, defines: { LENS: lens ? 1 : 0 },
    side: THREE.DoubleSide, transparent: true, forceSinglePass: true, depthWrite: false, toneMapped: false,
    vertexShader: `
      varying vec2 polar;
      void main() {
        polar = position.xy;
        vec4 point = modelViewMatrix * vec4(position, 1.);
        #if LENS
          vec3 center = modelViewMatrix[3].xyz;
          float radius = length(modelViewMatrix[0].xyz);
          vec3 eye = -center / max(.001, length(center));
          vec3 axis = normalize(modelViewMatrix[2].xyz);
          vec3 tangent = cross(axis, eye);
          if (length(tangent) < .001) tangent = modelViewMatrix[0].xyz;
          vec3 x = normalize(tangent);
          vec3 y = cross(eye, x);
          vec2 ray = normalize(polar);
          float warp = .075 + max(.0, ray.y) * .19;
          float r = 1. + (length(polar) - 1.) * warp;
          // Exact tangent circle, even on a close overhead pass.
          float depth = min(.95, radius / max(.001, length(center)));
          point.xyz = center + radius * (depth * eye +
            r * sqrt(1. - depth * depth) * (ray.x * x + ray.y * y));
        #endif
        gl_Position = projectionMatrix * point;
      }`,
    fragmentShader: `
      varying vec2 polar;
      uniform float time, flash, fade, uMasksReady;
      uniform sampler2D uFbm;
      void main() {
        float r = length(polar);
        float a = atan(polar.y, polar.x);
        // Integer angular harmonics join seamlessly across atan's branch cut.
        float spin = a - time * 1.9 / r;
        float spiral = 25. * log(r) + 3. * spin + .8 * sin(6. * spin + 3. * r);
        // Remove subpixel filaments before the band turns edge-on.
        float detail = 1. - smoothstep(.05, .22, fwidth(r));
        // Advect the ridges in polar space, returning to Cartesian
        // coordinates before sampling to avoid a visible seam at +/- pi.
        float theta = a + 2.7*log(r) - .93*time;
        vec2 flow = vec2(cos(theta),sin(theta))*r;
        float warp = texture2D(uFbm,.44*flow).r-.5;
        float grain = texture2D(uFbm,1.56*flow+vec2(.14*time,warp*.39)).r-.5;
        float mask = uMasksReady*detail;
        spiral += mask * (7.2*warp + 2.35*grain);
        float filament = .5 + .5 * detail * sin(spiral);
        float thread = .5 + .5 * detail * detail * sin(spiral * 2. + 2. * a - time);
        float gas = clamp(.62*filament + .38*thread + mask*(.84*grain+.39*warp),0.,1.);
        filament *= 1. + mask * (.42*warp+.35*grain);
        float inner = 1. - smoothstep(1.16, 2.05, r);
        float heat = smoothstep(.72, .94, gas) * inner;
        float edge = 1. - smoothstep(1.13, 1.18, r);
        #if LENS
          edge = 1. - smoothstep(1.04, 1.23, r);
        #endif
        vec3 blue = mix(vec3(.001, .006, .11), vec3(.006, .071, 1.5), gas);
        vec3 light = mix(blue, vec3(.055, .55, 2.45), inner * filament * filament);
        light += vec3(1.1, 1.6, 2.4) * max(heat, edge);
        light = mix(light, vec3(4., 3., 1.7), flash);
        float alpha = (1.-smoothstep(1.72,2.79,r+mask*.36*warp)) * (.56+.44*gas);
        gl_FragColor = vec4(light, max(alpha, inner) * fade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = lens ? 1 : 2;
  return mesh;
}

// An independent front survives the inward contraction of the disk.
// The direction of each fracture stays fixed as the shell expands.
function fracture(uniforms: Record<string, THREE.IUniform>) {
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1,3), new THREE.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, toneMapped:false,
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D uVoronoi;
      uniform float shellStrength, uMasksReady;
      varying vec3 direction;
      void main() {
        vec3 n = normalize(direction);
        vec3 w = n*n;
        w *= w;
        vec3 p = n*.68;
        vec3 cracks = vec3(texture2D(uVoronoi,p.yz).r,texture2D(uVoronoi,p.zx).r,
                           texture2D(uVoronoi,p.xy).r);
        float vein = dot(cracks,w) / dot(w,vec3(1.));
        float light = smoothstep(.08,.82,vein);
        gl_FragColor = vec4(mix(vec3(.22,.56,1.7),vec3(3.7,2.62,1.18),light),
                            shellStrength*uMasksReady*(.24*vein+.72*light));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.name = 'Astra · overload shell';
  mesh.renderOrder = 4;
  mesh.visible = false;
  return mesh;
}

// Two crossed four-point stars stay legible even when the orbit is edge-on.
function dust() {
  const vertices: number[] = [];
  for (let i = 0; i < 8; i++) {
    const a = i * tau / 8, b = (i + 1) * tau / 8;
    const u = i % 2 ? .24 : 1, v = i % 2 ? 1 : .24;
    const x = u * Math.cos(a), y = u * Math.sin(a), z = v * Math.cos(b), w = v * Math.sin(b);
    vertices.push(0,0,0, x,y,0, z,w,0, 0,0,0, x,0,y, z,0,w);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial({
    transparent: true, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true, toneMapped: false,
  }), 76);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return mesh;
}

/** Reusable, local-space effect. The encounter owns the root's position and visibility. */
export class SingularityVfx {
  readonly root = new THREE.Group();
  private readonly uniforms = { ...vfxMasks, shellStrength:{value:0}, time: { value: 0 }, flash: { value: 0 }, fade: { value: 1 } };
  private readonly field = new THREE.Group();
  private readonly shell = fracture(this.uniforms);
  private readonly core = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24),
    new THREE.MeshBasicMaterial({color: voidBlue, toneMapped: false, transparent: true}));
  private readonly stars = dust();
  private readonly pose = new THREE.Object3D();
  private readonly tint = new THREE.Color();

  constructor() {
    this.root.name = 'Astra · Singularity';
    this.field.add(this.core, band(true, this.uniforms), band(false, this.uniforms));
    this.field.rotation.set(-1.55, -.13, -.29, 'ZYX');
    this.stars.rotation.copy(this.field.rotation);
    this.root.add(this.field, this.stars, this.shell);
    this.field.visible = this.stars.visible = false;
  }

  update(age: number, duration: number, radius: number, highEffects: boolean, collapse = 0, opacity = 1) {
    const c = clamp(collapse, 0, 1);
    const pull = smoothstep(c, 0, .36);
    const flash = collapseFlash(c);
    const burst = 1 - (1 - smoothstep(c, .35, 1)) ** 3;
    const danger = smoothstep(age / Math.max(duration, .001), .7, 1);
    this.root.scale.setScalar(radius);
    this.uniforms.time.value = age + .28 * danger + .8 * pull;
    this.uniforms.flash.value = flash;
    const strength = smoothstep(c,.235,.40) * (1-smoothstep(c,.41,.81)) * opacity;
    this.uniforms.shellStrength.value = strength;
    this.shell.visible = highEffects && strength > 0 && vfxMasks.uMasksReady.value > 0;
    this.shell.scale.setScalar(.6+1.64*smoothstep(c,.27,.81));
    this.uniforms.fade.value = (1 - smoothstep(c, .4, .75)) * opacity;
    this.core.material.opacity = opacity;
    this.field.visible = c < .75;
    this.field.scale.setScalar(1 - .93 * pull + 1.4 * burst);
    this.core.visible = c < .43;
    this.core.material.color.copy(voidBlue).lerp(whiteGold, flash);

    this.stars.visible = c < 1;
    if (!this.stars.visible) return;
    this.stars.count = highEffects ? 76 : 20;
    this.stars.material.opacity = 1 - smoothstep(c, .65, 1);
    for (let i = 0; i < this.stars.count; i++) {
      const seed = (i * .618034) % 1;
      const t = (age * (.42 + seed * .29) + i * .3531) % 1;
      const orbit = 1 + 2.6 * Math.sqrt(1 - t);
      const angle = i * 2.4 - 4 * Math.log(orbit) + pull;
      const r = orbit * (1 - .96 * pull) + (1.4 + seed * 3.4) * burst;
      const tilt = Math.sin(i * 23.7) * (.34 + .49 * burst);
      this.pose.position.set(r * Math.cos(angle), r * Math.sin(angle), r * tilt + 1.3 * burst - 2 * burst ** 2);
      this.pose.rotation.z = angle + 1.82 * (1 - burst);
      const size = i < 5 ? .081 : .027 + .03 * seed;
      const width = size * (Math.sin(Math.PI * t) * (1 - pull) + flash + burst);
      this.pose.scale.set(width * (1.6 + 2.1 * t * (1 - pull)), width, width);
      this.pose.updateMatrix();
      this.stars.setMatrixAt(i, this.pose.matrix);
      this.tint.setRGB(.01 + 1.8 * (1 - t) ** 3, .055 + 2 * (1 - t) ** 2, 1.8 - .8 * t).lerp(whiteGold, flash);
      this.stars.setColorAt(i, this.tint);
    }
    this.stars.instanceMatrix.needsUpdate = true;
    this.stars.instanceColor!.needsUpdate = true;
  }
}
