import * as THREE from 'three';
import type { SurfacePatch } from '../physics/PhysicsWorld';
import { vfxMasks } from './VfxMasks';

// Keep a crisp outside reading of the active radius. Turbulence and the
// broken inner strokes can travel freely without moving that boundary.
function plate(kind: SurfacePatch['kind'], clock: THREE.IUniform<number>) {
  return new THREE.ShaderMaterial({
    uniforms: { ...vfxMasks, uClock: clock },
    defines: { [kind.toUpperCase()]: 1 },
    transparent:true, depthWrite:false, side:THREE.DoubleSide, forceSinglePass:true,
    vertexShader: `
      varying vec2 at;
      void main() {
        at = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 at;
      uniform sampler2D uFbm;
      uniform float uMasksReady, uClock;
      void main() {
        float r = length(at);
        float aa = clamp(fwidth(r),.003,.064);
        float edge = 1.-smoothstep(.005,.014+aa,abs(r-.97));
        float angle = atan(at.y,at.x+.00001);
        vec2 uv = at * .71;
        float wash = texture2D(uFbm,uv + vec2(.02,.03)*uClock).r;
        float roll = texture2D(uFbm,uv*1.65 - vec2(.037,.01)*uClock).r;
        float n = mix(.5,.63*wash+.37*roll,uMasksReady);
        float tick = smoothstep(.91,.98,cos(8.*angle));
        float ring = 1.-smoothstep(.003,.014+aa,abs(r-.83));
        float arc = ring * smoothstep(.18,.47,cos(3.*angle-uClock*.57));
        vec3 color;
        float a;
        #ifdef BURNING_ZONE
          float flame = smoothstep(.41,.75,n+.07*sin(11.*r-2.*uClock));
          color = mix(vec3(.18,.022,.006),vec3(2.4,.33,.016),flame);
          color += vec3(2.1,.75,.13) * (edge + arc*.67);
          a = (.35+.51*flame)*(1.-smoothstep(.56,1.,r))+.87*edge+.62*arc;
        #elif defined(ICE_SLIDE)
          color = mix(vec3(.012,.22,.48),vec3(.19,.78,1.1),n);
          color += vec3(.74,.99,1.4) * (edge+.54*arc);
          a = .36+.21*wash*uMasksReady+.38*edge+.13*arc;
        #else
          float spokes = tick * smoothstep(.6,.73,r) * (1.-smoothstep(.84,.89,r));
          float pulse = 1.-smoothstep(.01,.11,abs(r-fract(uClock*.82)));
          color = vec3(1.,.50,.016) + vec3(1.4,1.12,.39)*(edge+spokes+arc+.34*pulse);
          a = .21+.18*n+.85*edge+.67*spokes+.55*arc+.24*pulse;
        #endif
        gl_FragColor = vec4(color,min(.98,a));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export class FieldPlates {
  readonly clock = { value: 0 };
  private readonly geometry = new THREE.CircleGeometry(1,48);
  private readonly materials: Partial<Record<SurfacePatch['kind'], THREE.ShaderMaterial>> = {};
  private readonly pointer = new THREE.Mesh(new THREE.ConeGeometry(.28,.52,4),
    new THREE.MeshBasicMaterial({color:0xffdc53}));

  make(kind: SurfacePatch['kind'], radius: number) {
    const group = new THREE.Group();
    const material = this.materials[kind] ??= plate(kind,this.clock);
    const disc = new THREE.Mesh(this.geometry,material);
    disc.rotation.x = -Math.PI / 2;
    disc.scale.setScalar(radius);
    disc.renderOrder = 1;
    group.add(disc);
    if (kind === 'repulsion_pad') {
      const direction = this.pointer.clone();
      direction.position.y = .40;
      group.add(direction);
    }
    return group;
  }
}
