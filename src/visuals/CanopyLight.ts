import * as THREE from 'three';
import { cloudLight } from './CloudLight';

// Openings at the western windbreak, the intake, the two broken spans and
// the north grove. Each entry is a point on the rim and a radius in metres.
// The sun's shadow supplies the gaps within each opening, including leaves.
const openings = [
  [-52,14,-14,4.9], [-47,10,-7.9,3.7], [-47,18,7,3.3], [-51,18,4.4,2.2],
  [-48,14,-18,2.3], [-48,18,-52,3.8], [-31,18,-52,4.1],
  [-28,10,-50,2.6], [-16,18,-52,2.4], [-40,10,-50,3.3],
  [-45,14,6,2.8], [-46,12,-12,3.2],
] as const;

export function canopyLight(uniforms:Record<string,THREE.IUniform>) {
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(2,2);
  geo.setAttribute('position',quad.attributes.position);
  geo.setIndex(quad.index);
  geo.setAttribute('opening',new THREE.InstancedBufferAttribute(new Float32Array(openings.flat()),4));
  geo.instanceCount = openings.length;
  // Cover the full sweep of the moving key, including the sunset angle.
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(),95);
  const air = new THREE.ShaderMaterial({
    uniforms, side:THREE.DoubleSide, forceSinglePass:true, transparent:true, depthWrite:false,
    vertexShader:`
      uniform vec3 uSunDir;
      attribute vec4 opening;
      varying vec2 vSpan;
      varying vec3 vWorld;
      void main() {
        float t = .5-.5*position.y;
        float reach = min(39.,opening.y/max(.1,uSunDir.y));
        vec3 eye = cameraPosition-opening.xyz;
        vec3 side = cross(eye,uSunDir);
        float width = opening.w*(.74+.39*t);
        vWorld = opening.xyz - t*reach*uSunDir + side/max(.01,length(side))*position.x*width;
        vSpan = vec2(position.x,t);
        gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }`,
    fragmentShader:`
      #include <packing>
      ${cloudLight}
      uniform sampler2D uSunDepth, uPigment, uNoise;
      uniform mat4 uWorldToSun;
      uniform vec3 uSunDir, uSunColor;
      uniform vec4 uWeather;
      uniform float uHazeShadow, uTime;
      varying vec2 vSpan;
      varying vec3 vWorld;
      float lit(vec3 p) {
        return smoothstep(p.z-.005,p.z+.001,unpackRGBAToDepth(texture2D(uSunDepth,p.xy)));
      }
      void main() {
        vec3 view = vWorld-cameraPosition;
        float d = length(view);
        float forward = max(0.,dot(uSunDir,view/max(d,.001)));
        float fall = smoothstep(.0,.22,vSpan.y)*(1.-smoothstep(.54,1.,vSpan.y));
        float fade = smoothstep(2.,8.,d)*(1.-smoothstep(36.,69.,d));
        vec3 q = (uWorldToSun*vec4(vWorld,1.)).xyz;
        vec3 edge = abs(q*2.-1.);
        fade *= 1.-smoothstep(.88,.99,max(edge.x,max(edge.y,edge.z)));
        // Integrate a short stretch along the line of sight. Shadowing a
        // column from the actual sky opening prevents glowing closed walls.
        vec3 stepSun = mat3(uWorldToSun)*view*(.46/max(d,.01));
        vec3 across = vec3(.00079,-.00063,0.);
        float sun = .24*lit(q)+.16*(lit(q-stepSun)+lit(q+stepSun))
                    +.08*(lit(q-stepSun*2.)+lit(q+stepSun*2.))
                    +.14*(lit(q-across)+lit(q+across));
        vec2 uv = (cloudColumn(vWorld)-cloudDrift()*.12)*.083;
        float wisp = texture2D(uNoise,uv+uTime*.0006).r;
        float fringe = 1.-smoothstep(.08,1.,abs(vSpan.x)+.26*(wisp-.5));
        float light = cloudVisibility(uPigment,vWorld);
        float day = smoothstep(.1,.85,uHazeShadow);
        float amount = fade*fall*fringe*sun*day*(.46+.54*light);
        amount *= (.13+.87*forward*forward)*(.66+.63*wisp+.22*uWeather.y);
        #ifdef TONE_MAPPING
          amount *= .365;
        #else
          amount *= .103;
        #endif
        gl_FragColor = vec4(uSunColor*vec3(1.18,1.14,1.04),amount);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const shafts = new THREE.Mesh(geo,air);
  shafts.name = 'Canopy light';
  shafts.renderOrder = -23;
  return shafts;
}

// Soft single-scattering approximation shared by the plateau canopies and
// the blue crystal facets. Use view space for both terms, no light volumes.
export function satinWrap(material:THREE.MeshStandardMaterial, sun:THREE.Vector3, daylight:THREE.IUniform<number>,ice=false) {
  material.customProgramCacheKey=()=>ice?'plateau-crystal-v1':'plateau-maple-v1';
  material.onBeforeCompile=shader=>{
    shader.uniforms.uWrapSun={value:sun};
    shader.uniforms.uWrapDay=daylight;
    shader.fragmentShader='uniform vec3 uWrapSun; uniform float uWrapDay;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
        vec3 sunEye=normalize(mat3(viewMatrix)*uWrapSun);
        vec3 eye=normalize(vViewPosition);
        float rim=1.-clamp(dot(normal,eye),0.,1.);
        float behind=smoothstep(-.4,.92,-dot(eye,sunEye));
        float side=smoothstep(-.34,.86,-dot(normal,sunEye));
        float wrap=(.085+.18*side+.25*behind*rim)*uWrapDay;
        outgoingLight+=diffuseColor.rgb * wrap * ${ice?'vec3(.62,1.25,1.58)':'vec3(1.12,.88,.62)'};
        #include <opaque_fragment>`);
  };
  return material;
}
