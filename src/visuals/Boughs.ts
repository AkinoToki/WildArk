import * as THREE from 'three';
import { cloudLight } from './CloudLight';
import { highlandWind } from './HighlandWind';
import { meadowWave } from './MeadowShade';
import { fieldWeather } from './WeatherGround';
import { leafBrush } from './LeafBrush';

// Overlapping sprays arch over the forks in world space.
// The same vertex routine drives the light's view, including gusts.
const bend = `
  attribute vec3 root;
  attribute vec4 spray;
  varying vec2 vUv;
  ${highlandWind}
  ${meadowWave}
  vec3 bough() {
    float a = spray.y;
    vec2 axis = vec2(cos(a),sin(a));
    vec2 transverse = vec2(-axis.y,axis.x);
    vec2 uv = position.xy;
    float tile = floor(4.*spray.w);
    vUv = .5 * (vec2(mod(tile,2.),floor(.5*tile)) + .5 + uv*.5);
    float rake = fract(spray.w*9.);
    float tips = dot(uv,uv);
    vec2 path = axis*uv.x*.71 + transverse*(uv.y*(.48+.14*rake)+.10*uv.x*uv.x);
    float height = .115 - (.20+.13*rake)*tips + .125*cos(5.*a)*uv.x + .51*(rake-.5)*uv.y;
    vec2 wind = windFront(root.xz);
    float flex = .025 + .10*uFieldWeather.x;
    float flutter = sin(4.4*uFieldWeather.w+a*8.+uv.x*3.)*.16;
    float sway = flex*(.62*wind.x+.23*wind.y+flutter*tips)*(.44+tips);
    path += vec2(.8,-.6)*sway;
    height += .26*sway + flex*flutter*tips;
    return root + vec3(path.x,height,path.y)*spray.x;
  }
`;

export function boughs(roots: number[], sprays: number[], light: Record<string,THREE.IUniform>,
                       atlas: THREE.Texture = leafBrush()) {
  const geo = new THREE.InstancedBufferGeometry();
  const patch = new THREE.PlaneGeometry(2,2,3,2);
  geo.setAttribute('position',patch.attributes.position);
  geo.setIndex(patch.index);
  geo.setAttribute('root',new THREE.InstancedBufferAttribute(new Float32Array(roots),3));
  geo.setAttribute('spray',new THREE.InstancedBufferAttribute(new Float32Array(sprays),4));
  geo.instanceCount = sprays.length/4;
  // The patch's own vertices say nothing about this world-space instanced grove.
  let radius = 0;
  for (let i=0; i<geo.instanceCount; ++i) {
    radius = Math.max(radius, Math.hypot(roots[i*3],roots[i*3+1],roots[i*3+2]) + 2*sprays[i*4]);
  }
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(),radius);
  const uniforms = { ...light, uBrush:{value:atlas}, uFieldWeather:fieldWeather };
  const canopy = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    side:THREE.DoubleSide, fog:true, uniforms:{...uniforms,...THREE.UniformsUtils.clone(THREE.UniformsLib.fog)},
    vertexShader:`
      ${bend}
      ${cloudLight}
      uniform sampler2D uPigment;
      uniform vec3 uSunDir;
      varying vec3 vLight;
      #include <fog_pars_vertex>
      void main(){
        vec3 p = bough();
        vec3 offset = (p-root)/spray.x;
        vec3 view = cameraPosition-p;

        float back = smoothstep(.12,.96,dot(-normalize(view),uSunDir));
        float face = dot(offset,uSunDir);
        float sky = .34*spray.z + .28*fract(spray.w*3.7) + .87*offset.y + .52*face;
        vLight = vec3(sky,cloudVisibility(uPigment,p),back);
        vec4 mvPosition=viewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      varying vec2 vUv;
      varying vec3 vLight;
      #include <fog_pars_fragment>
      uniform float uNight, uDusk;
      uniform vec3 uSunColor;
      uniform vec4 uFieldWeather;
      uniform sampler2D uBrush;
      void main(){
        vec4 dab = texture2D(uBrush,vUv);
        if (dab.a < .43) discard;
        float sky = smoothstep(.23,1.14,vLight.x+.67*dab.r);
        float facing = smoothstep(.14,.84,vLight.x);
        float sun = vLight.y;
        float glow = facing*dab.g;
        float thin = dab.b*vLight.z*(.2+.8*facing);
        vec3 leaf = mix(vec3(.008,.029,.035), vec3(.042,.122,.085), sky);
        leaf += vec3(.17,.185,.014)*sky*sky*(.24+.76*sun);
        leaf += vec3(.58,.63,.20) * (glow+.36*thin)*(.36+.64*sun);
        leaf *= mix(vec3(.68,.77,.86),vec3(1.07,1.04,1.),sun);
        leaf *= mix(vec3(1.),uSunColor,.28+.56*uDusk);
        leaf *= mix(vec3(1.), vec3(.72,.81,.86),uFieldWeather.y);
        leaf += vec3(.17,.22,.16)*uFieldWeather.y*glow*glow;
        leaf = mix(leaf,vec3(.004,.010,.022)+vec3(.011,.023,.041)*(sky+.7*glow),uNight);
        gl_FragColor=vec4(leaf,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  }));
  canopy.name = 'Highland boughs';
  canopy.castShadow = true;
  canopy.customDepthMaterial = new THREE.ShaderMaterial({
    uniforms, side:THREE.DoubleSide,
    vertexShader: bend + `
      void main(){ gl_Position = projectionMatrix*viewMatrix*vec4(bough(),1.); }
    `,
    fragmentShader: `
      #include <packing>
      varying vec2 vUv;
      uniform sampler2D uBrush;
      void main(){
        if (texture2D(uBrush,vUv).a < .52) discard;
        gl_FragColor = packDepthToRGBA(gl_FragCoord.z);
      }
    `,
  });
  return canopy;
}
