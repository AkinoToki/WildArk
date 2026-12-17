import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export const speedFringe = `
      // The center remains an exact scene sample. Only draw the four
      // trailing taps in the outer annulus, without another scene target.
      if (speedFeel > 0.) {
        vec2 radius = vUv - .5;
        float amount = speedFeel * smoothstep(.45,1.21,2.*length(radius));
        if (amount > 0.) {
          vec2 deltaUV = radius * (.0075*amount);
          vec3 trail = .40 * texture2D(source,vUv - deltaUV).rgb
                     + .30 * texture2D(source,vUv - 2.*deltaUV).rgb
                     + .20 * texture2D(source,vUv - 3.*deltaUV).rgb
                     + .10 * texture2D(source,vUv - 4.*deltaUV).rgb;
          c = mix(c,trail,.74*amount) * (1.-.12*amount);
        }
      }
`;

/** Direct output has no scene texture. Only copy while moving, never on the
 * title screen. Framebuffer samples are already display encoded. */
export class SpeedFringe {
  private copy?: THREE.FramebufferTexture;
  private material = new THREE.ShaderMaterial({
    uniforms: { source: { value: null }, speedFeel: { value: 0 } },
    depthTest: false, depthWrite: false,
    vertexShader: `varying vec2 vUv;
      void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader: `uniform sampler2D source;
      uniform float speedFeel;
      varying vec2 vUv;
      void main(){
        if (length(vUv-.5) <= .225) discard;
        vec3 c = texture2D(source, vUv).rgb;
        ${speedFringe}
        gl_FragColor = vec4(c,1.);
      }`,
  });
  private quad = new FullScreenQuad(this.material);

  render(renderer: THREE.WebGLRenderer, amount: number) {
    if (amount < .01) return;
    const { width, height } = renderer.domElement;
    if (!this.copy || width !== this.copy.image.width || height !== this.copy.image.height) {
      this.copy?.dispose();
      this.copy = new THREE.FramebufferTexture(width,height);
      this.copy.magFilter = this.copy.minFilter = THREE.LinearFilter;
      this.material.uniforms.source.value = this.copy;
    }
    renderer.copyFramebufferToTexture(this.copy);
    this.material.uniforms.speedFeel.value = amount;
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    try { this.quad.render(renderer); }
    finally { renderer.autoClear = auto; }
  }

  dispose() {
    this.copy?.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}
