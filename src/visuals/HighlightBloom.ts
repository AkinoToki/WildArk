import { speedFringe } from './SpeedFringe';
import * as THREE from 'three';
import { getBrushField } from './BrushField';
import { cloudLight, cloudUniforms } from './CloudLight';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

function pass(fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `varying vec2 vUv;
      uniform sampler2D source;
      uniform vec2 stepUV;
      ${fragmentShader}`,
  });
}

/**
 * Optional GI+ path. The main pass also supplies contact depth. Blur the
 * highlights and shaft visibility together at quarter width/height.
 * ACES + sRGB conversion happen once,
 * on the final canvas pass. The DOM HUD stays outside the glow buffer.
 */
export class HighlightBloom {
  private readonly sceneRT = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(1, 1),
  });
  private readonly glow = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private readonly temp = this.glow.clone();
  private readonly size = new THREE.Vector2();

  private readonly bright = pass(`
    #include <packing>
    ${cloudLight}
    uniform sampler2D zBuffer, lightDepth, uCloudField;
    uniform mat4 clipToWorld, worldToSun;
    uniform vec3 eye, lightDir;
    // Integrate the lower air between the camera and the first surface.
    // The directional shadow map is orthographic, so the steps stay linear.
    float sunlitAir() {
      float depth = texture2D(zBuffer, vUv).r;
      vec4 end = clipToWorld * vec4(vUv * 2. - 1., depth * 2. - 1., 1.);
      vec3 ray = end.xyz / end.w - eye;
      float distanceToSurface = max(length(ray), .001);
      ray /= distanceToSurface;
      float path = min(52., distanceToSurface);
      vec3 origin = (worldToSun * vec4(eye, 1.)).xyz;
      vec3 delta = mat3(worldToSun) * (ray * path);
      // One cloud sample per half of the ray. Interpolate these broad bands
      // across the finer steps used to resolve silhouettes in the shadow map.
      float nearGap = cloudVisibility(uCloudField, eye + ray * (path * .25));
      float farGap = cloudVisibility(uCloudField, eye + ray * (path * .75));
      // Static interleaved gradient noise breaks up the steps without flicker.
      float jitter = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711,.005837))));
      float sum = 0.;
      for (int i = 0; i < 10; i++) {
        float t = (float(i) + jitter) * .1;
        vec3 uvz = origin + delta * t;
        float z = unpackRGBAToDepth(texture2D(lightDepth, uvz.xy));
        vec3 edge = abs(uvz * 2. - 1.);
        float inside = 1. - smoothstep(.87, 1., max(max(edge.x, edge.y), edge.z));
        float visibility = mix(1., step(uvz.z - .0002, z), inside);
        float gap = mix(nearGap, farGap, clamp(2. * t - .5, 0., 1.));
        sum += visibility * gap * gap * (1. - smoothstep(3., 22., eye.y + ray.y * path * t));
      }
      float facing = clamp(dot(ray, lightDir), 0., 1.);
      return sum * (path / 520.) * (.029 + .971 * pow(facing, 5.));
    }
    vec3 highlight(vec2 uv) {
      vec3 c = texture2D(source, uv).rgb;
      float peak = max(c.r, max(c.g, c.b));
      return min(c, vec3(5.)) * smoothstep(1.10, 1.85, peak);
    }
    void main() {
      vec2 d = stepUV * vec2(1., -1.);
      gl_FragColor = vec4(.25 * (highlight(vUv + stepUV) + highlight(vUv - stepUV)
                         + highlight(vUv + d) + highlight(vUv - d)), sunlitAir());
    }`, { source: { value: this.sceneRT.texture }, stepUV: { value: new THREE.Vector2() },
      ...cloudUniforms, uCloudField: { value: getBrushField() },
      zBuffer: { value: this.sceneRT.depthTexture }, lightDepth: { value: null },
      clipToWorld: { value: new THREE.Matrix4() }, worldToSun: { value: new THREE.Matrix4() },
      eye: { value: new THREE.Vector3() }, lightDir: { value: new THREE.Vector3() } });

  private readonly blur = pass(`
    void main() {
      vec2 a = stepUV * 1.384615, b = stepUV * 3.230769;
      vec4 c = texture2D(source, vUv) * .227027;
      c += (texture2D(source, vUv + a) + texture2D(source, vUv - a)) * .316216;
      c += (texture2D(source, vUv + b) + texture2D(source, vUv - b)) * .070270;
      gl_FragColor = c;
    }`, { source: { value: this.glow.texture }, stepUV: { value: new THREE.Vector2() } });

  private readonly combine = pass(`
    uniform sampler2D bloom;
    uniform float speedFeel;
    uniform vec3 airTint;
    uniform sampler2D zBuffer;
    uniform vec2 projectionZ;
    float eyeDepth(vec2 uv) {
      return projectionZ.y / (2.*texture2D(zBuffer,uv).r - 1. + projectionZ.x);
    }
    // Compare opposite taps. A flat tilted surface cancels, a nearby
    // occluder darkens contact, and a distant silhouette contributes zero.
    float cavity(float z, vec2 delta) {
      vec2 gap = z - vec2(eyeDepth(vUv+delta),eyeDepth(vUv-delta));
      float proximity = 1. - smoothstep(.22,.94,max(abs(gap.x),abs(gap.y)));
      return proximity*smoothstep(.012,.17,gap.x+gap.y);
    }
    void main() {
      vec3 c = texture2D(source, vUv).rgb;
      ${speedFringe}
      float z = eyeDepth(vUv);
      if (z < 39.) {
        vec2 stepSize = stepUV * clamp(.067 / (stepUV.y*z), 1., 9.);
        float occlusion = cavity(z,vec2(stepSize.x,0.)) + cavity(z,vec2(0.,stepSize.y))
                        + cavity(z,stepSize*.47) + cavity(z,stepSize*vec2(.47,-.47));
        c *= 1. - .072*occlusion*(1.-smoothstep(23.,39.,z));
      }
      vec4 glow = texture2D(bloom, vUv);
      c += .42 * glow.rgb + airTint * glow.a * smoothstep(1., 9., z);
      gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`, { source: { value: this.sceneRT.texture }, bloom: { value: this.glow.texture },
      zBuffer: { value: this.sceneRT.depthTexture }, projectionZ: { value: new THREE.Vector2() },
      speedFeel: { value: 0 }, airTint: { value: new THREE.Color() }, stepUV: { value: new THREE.Vector2() } });

  private readonly quad = new FullScreenQuad(this.bright);

  public render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera,
                sun: THREE.DirectionalLight, speedFeel = 0): void {
    const { x, y } = renderer.getDrawingBufferSize(this.size);
    const w = Math.ceil(x / 4), h = Math.ceil(y / 4);
    this.sceneRT.setSize(x, y);
    this.glow.setSize(w, h);
    this.temp.setSize(w, h);

    renderer.setRenderTarget(this.sceneRT);
    renderer.render(scene, camera);

    renderer.setRenderTarget(this.glow);
    const u = this.bright.uniforms;
    u.stepUV.value.set(1 / x, 1 / y);
    u.lightDepth.value = sun.shadow.map?.texture ?? null;
    u.clipToWorld.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    u.worldToSun.value.copy(sun.shadow.matrix);
    u.eye.value.setFromMatrixPosition(camera.matrixWorld);
    u.lightDir.value.subVectors(sun.position,sun.target.position).normalize();
    this.combine.uniforms.airTint.value.copy(sun.color).multiplyScalar(
      sun.shadow.map ? .176 * Math.min(1, sun.intensity / 4) * (1-cloudUniforms.waDeck.value.w*.86) * (1-cloudUniforms.waDeck.value.z*.81) : 0);
    this.quad.material = this.bright;
    this.quad.render(renderer);

    this.quad.material = this.blur;
    renderer.setRenderTarget(this.temp);
    this.blur.uniforms.source.value = this.glow.texture;
    this.blur.uniforms.stepUV.value.set(1 / w, 0);
    this.quad.render(renderer);
    renderer.setRenderTarget(this.glow);
    this.blur.uniforms.source.value = this.temp.texture;
    this.blur.uniforms.stepUV.value.set(0, 1 / h);
    this.quad.render(renderer);

    renderer.setRenderTarget(null);
    const p = camera.projectionMatrix.elements;
    this.combine.uniforms.projectionZ.value.set(p[10],p[14]);
    this.combine.uniforms.stepUV.value.set(1/x,1/y);
    this.combine.uniforms.speedFeel.value = THREE.MathUtils.clamp(speedFeel,0,1);
    this.quad.material = this.combine;
    this.quad.render(renderer);
  }

  public dispose(): void {
    this.sceneRT.dispose();
    this.glow.dispose();
    this.temp.dispose();
    this.bright.dispose();
    this.blur.dispose();
    this.combine.dispose();
    this.quad.dispose();
  }
}
