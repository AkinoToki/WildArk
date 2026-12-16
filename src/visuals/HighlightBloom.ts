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
 * Optional GI+ path. Render geometry only once, then blur just the HDR
 * highlights at quarter width/height. ACES + sRGB conversion happen once,
 * on the final canvas pass. The DOM HUD stays outside the glow buffer.
 */
export class HighlightBloom {
  private readonly sceneRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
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
    void main() {
      vec3 c = texture2D(source, vUv).rgb + .42 * texture2D(bloom, vUv).rgb;
      gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`, { source: { value: this.sceneRT.texture }, bloom: { value: this.glow.texture } });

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
