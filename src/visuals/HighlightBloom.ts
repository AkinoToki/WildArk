import * as THREE from 'three';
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
 * highlights at quarter width/height. ACES + sRGB conversion happen once,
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
    vec3 highlight(vec2 uv) {
      vec3 c = texture2D(source, uv).rgb;
      float peak = max(c.r, max(c.g, c.b));
      return min(c, vec3(5.)) * smoothstep(1.10, 1.85, peak);
    }
    void main() {
      vec2 d = stepUV * vec2(1., -1.);
      gl_FragColor = vec4(.25 * (highlight(vUv + stepUV) + highlight(vUv - stepUV)
                         + highlight(vUv + d) + highlight(vUv - d)), 1.);
    }`, { source: { value: this.sceneRT.texture }, stepUV: { value: new THREE.Vector2() } });

  private readonly blur = pass(`
    void main() {
      vec2 a = stepUV * 1.384615, b = stepUV * 3.230769;
      vec3 c = texture2D(source, vUv).rgb * .227027;
      c += (texture2D(source, vUv + a).rgb + texture2D(source, vUv - a).rgb) * .316216;
      c += (texture2D(source, vUv + b).rgb + texture2D(source, vUv - b).rgb) * .070270;
      gl_FragColor = vec4(c, 1.);
    }`, { source: { value: this.glow.texture }, stepUV: { value: new THREE.Vector2() } });

  private readonly combine = pass(`
    uniform sampler2D bloom;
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
      float z = eyeDepth(vUv);
      if (z < 39.) {
        vec2 stepSize = stepUV * clamp(.067 / (stepUV.y*z), 1., 9.);
        float occlusion = cavity(z,vec2(stepSize.x,0.)) + cavity(z,vec2(0.,stepSize.y))
                        + cavity(z,stepSize*.47) + cavity(z,stepSize*vec2(.47,-.47));
        c *= 1. - .072*occlusion*(1.-smoothstep(23.,39.,z));
      }
      c += .42 * texture2D(bloom, vUv).rgb;
      gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`, { source: { value: this.sceneRT.texture }, bloom: { value: this.glow.texture },
      zBuffer: { value: this.sceneRT.depthTexture }, projectionZ: { value: new THREE.Vector2() },
      stepUV: { value: new THREE.Vector2() } });

  private readonly quad = new FullScreenQuad(this.bright);

  public render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    const { x, y } = renderer.getDrawingBufferSize(this.size);
    const w = Math.ceil(x / 4), h = Math.ceil(y / 4);
    this.sceneRT.setSize(x, y);
    this.glow.setSize(w, h);
    this.temp.setSize(w, h);

    renderer.setRenderTarget(this.sceneRT);
    renderer.render(scene, camera);

    renderer.setRenderTarget(this.glow);
    this.bright.uniforms.stepUV.value.set(1 / x, 1 / y);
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
