import * as THREE from 'three';
import { vfxMasks } from './VfxMasks';

export const enum Plume { Spark, Flame, Spore, Frost }
const capacity = 768;

function instances() {
  return new THREE.InstancedBufferAttribute(new Float32Array(4*capacity),4).setUsage(THREE.DynamicDrawUsage);
}

// The three moving brushes face the camera. The frozen field lies in its
// actual contact plane, including when a cast lands on a steep embankment.
function brushes(time: THREE.IUniform<number>) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    uniforms: { ...vfxMasks, uTime: time },
    vertexShader: `
      attribute vec4 place, flow, ink, cycle;
      varying vec2 p;
      varying vec4 paint;
      varying vec3 life;
      void main() {
        p = position.xy;
        paint = ink;
        life = cycle.xyz;
        vec4 q = viewMatrix * vec4(place.xyz,1.);
        if (ink.w > 2.5) {
          vec3 n = flow.xyz;
          vec3 a = normalize(cross(abs(n.y) < .9 ? vec3(0,1,0) : vec3(0,0,1),n));
          q.xyz += mat3(viewMatrix) * (a*p.x + cross(n,a)*p.y) * place.w;
        } else {
          // Project the tangent of the trajectory, including perspective
          // away from the optical axis. Head-on sparks shrink to a bead.
          vec3 v = mat3(viewMatrix) * flow.xyz;
          vec2 d = v.xy - q.xy * (v.z/min(-.01,q.z));
          float speed = length(d);
          vec2 up = speed < .001 ? vec2(0,1) : d/speed;
          float stretch = mix(1.,flow.w,smoothstep(.02,.55,speed));
          q.xy += mat2(vec2(up.y,-up.x),up) * vec2(p.x,p.y*stretch) * place.w;
        }
        gl_Position = projectionMatrix*q;
      }`,
    fragmentShader: `
      uniform sampler2D uFbm, uVoronoi, uSoft, uStreak;
      uniform float uMasksReady, uTime;
      varying vec2 p;
      varying vec4 paint;
      varying vec3 life;
      void main() {
        vec2 st = .5 + .5*p;
        float d = dot(p,p);
        float a = life.y;
        vec3 col = paint.rgb;
        if (paint.w < .5) {
          // Cancel the 3.7:1 shape baked into the mask. The projected
          // velocity in the vertex shader sets the full stretch instead.
          float tip = texture2D(uStreak,vec2(.5+.135*p.x,st.y)).r;
          tip = mix(1.-smoothstep(.03,.92,d),tip,uMasksReady);
          col = mix(col*2.1,vec3(3.,2.4,1.4),.66*tip*st.y);
          a *= tip * (1.-smoothstep(.69,1.,abs(p.x)));
        } else if (paint.w < 1.5) {
          vec2 uv = st * vec2(.33,.46) + life.z;
          float wash = texture2D(uFbm,uv + uTime*vec2(.06,-.51)).r;
          float curl = texture2D(uFbm,uv*1.71 - uTime*vec2(.13,-.28)).r;
          float noiseInk = mix(.5,.67*wash+.33*curl,uMasksReady);
          float bed = p.x+.52*(noiseInk-.5)*st.y;
          float dist = bed*bed*(1.+1.35*st.y)+p.y*p.y;
          float cut = noiseInk + .22 - .69*dist - .68*life.x;
          float body = smoothstep(.0,.18,cut);
          float lip = body*(1.-smoothstep(.18,.31,cut));
          col = mix(vec3(1.5,.065,.009),vec3(2.7,1.24,.14),smoothstep(.25,.73,cut-.27*p.y));
          col += vec3(.8,.36,.035)*lip;
          a *= body * (1.-smoothstep(.66,1.,d));
        } else if (paint.w < 2.5) {
          float glow = mix(exp(-4.*d),texture2D(uSoft,st).r,uMasksReady);
          float core = 1.-smoothstep(.009,.082,d);
          col = mix(col,vec3(1.5,2.6,.83),core);
          a *= .38*glow + .62*core;
        } else {
          float cracks = texture2D(uVoronoi,st*.84).r;
          float front = texture2D(uFbm,st*.61+.02*uTime).r;
          float pulse = smoothstep(life.x,life.x+.18,front);
          col = mix(vec3(.055,.43,.92),vec3(1.24,2.09,2.6),cracks);
          a *= cracks*(.42+.58*pulse)*(1.-smoothstep(.52,.96,d))*uMasksReady;
        }
        gl_FragColor = vec4(col,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// Reuse the rotating control cage and its compression. The existing charge
// ticks and the arrow must remain legible through the dark gaps in the net.
function shell(time: THREE.IUniform<number>) {
  return new THREE.ShaderMaterial({
    uniforms: { uVoronoi:vfxMasks.uVoronoi, uTime:time },
    transparent:true, depthWrite:false,
    vertexShader: `
      varying vec3 at;
      varying float rim;
      void main() {
        at = normalize(position);
        vec4 q = modelViewMatrix*vec4(position,1.);
        rim = 1.-clamp(dot(normalize(normalMatrix*at),normalize(-q.xyz)),0.,1.);
        gl_Position = projectionMatrix*q;
      }`,
    fragmentShader: `
      uniform sampler2D uVoronoi;
      uniform float uTime;
      varying vec3 at;
      varying float rim;
      void main() {
        vec3 n = normalize(at);
        vec3 w = n*n;
        w *= w;
        vec3 uv = n*.36;
        vec3 cells = vec3(texture2D(uVoronoi,uv.yz).r,texture2D(uVoronoi,uv.zx).r,texture2D(uVoronoi,uv.xy).r);
        float wire = dot(cells,w) / dot(w,vec3(1.));
        float sweep = .5+.5*sin(6.*n.y-4.*uTime);
        float edge = rim*rim;
        vec3 col = mix(vec3(1.6,.53,.016),vec3(2.7,2.,.42),min(1.,sweep*wire+edge*.3));
        gl_FragColor = vec4(col,.055+.26*edge+.54*wire*(.66+.34*sweep));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Built from the current simulation snapshot, without an independent
 * lifetime per particle. One draw at either density and none when idle. */
export class ArtsPlumes {
  private readonly time = { value:0 };
  private readonly cage = shell(this.time);
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly place = instances();
  private readonly flow = instances();
  private readonly ink = instances();
  private readonly cycle = instances();
  private readonly streams = [this.place,this.flow,this.ink,this.cycle];
  private readonly batch = new THREE.Mesh(this.geo,brushes(this.time));
  private readonly tint = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.geo.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
    this.geo.setIndex([0,1,2,0,2,3]);
    this.geo.setAttribute('place',this.place);
    this.geo.setAttribute('flow',this.flow);
    this.geo.setAttribute('ink',this.ink);
    this.geo.setAttribute('cycle',this.cycle);
    this.batch.frustumCulled = false;
    this.batch.visible = false;
    this.batch.name = 'Arts plumes';
    this.batch.renderOrder = 2;
    this.geo.instanceCount = 0;
    scene.add(this.batch);
  }

  begin(time: number) {
    this.time.value = time;
    this.geo.instanceCount = 0;
  }

  bindCage(mesh: THREE.Mesh) {
    // Keep the original wireframe if the optional texture set failed.
    if (vfxMasks.uMasksReady.value < 1 || !(mesh.material instanceof THREE.MeshBasicMaterial)
      || !mesh.material.wireframe) return;
    const wire = mesh.material;
    mesh.material = this.cage;
    wire.dispose();
  }

  emit(kind: Plume, point: THREE.Vector3, axis: THREE.Vector3, size: number, stretch: number,
    color: THREE.ColorRepresentation, opacity: number, age = 0, seed = 0) {
    const i = this.geo.instanceCount;
    if (i >= capacity || opacity <= 0 || size <= 0) return;
    this.geo.instanceCount++;
    this.place.setXYZW(i,point.x,point.y,point.z,size);
    this.flow.setXYZW(i,axis.x,axis.y,axis.z,stretch);
    this.tint.set(color);
    this.ink.setXYZW(i,this.tint.r,this.tint.g,this.tint.b,kind);
    this.cycle.setXYZW(i,age,opacity,seed,0);
  }

  flush() {
    const count = this.geo.instanceCount;
    this.batch.visible = count > 0;
    if (!count) return;
    for (const attr of this.streams) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,count*4);
      attr.needsUpdate = true;
    }
  }
}
