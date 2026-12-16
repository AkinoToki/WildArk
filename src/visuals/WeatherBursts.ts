import * as THREE from 'three';
import type { PhaseId } from '../arts/types';
import type { WeatherState } from '../core/Weather';
import { STEAM_SECONDS } from '../physics/FieldClimate';
import { meadowHeight } from '../physics/MeadowReactions';

const slots = 8;
const budget = { thermal: 12, cryo: 18, kinetic: 24, bio: 16 };
const lifespan = { thermal: STEAM_SECONDS, cryo: 1.32, kinetic: 1.15, bio: 5.6 };
const maximum = Math.max(...Object.values(budget));
const { cos, sin } = Math;
const smooth = THREE.MathUtils.smoothstep;

function instances() {
  return new THREE.InstancedBufferAttribute(new Float32Array(slots*maximum*4),4)
    .setUsage(THREE.DynamicDrawUsage);
}

function brushMaterial() {
  return new THREE.ShaderMaterial({
    transparent:true, depthWrite:false,
    vertexShader: `
      attribute vec4 centerSize;
      attribute vec4 brush;
      varying vec2 p;
      varying vec2 ink;
      void main() {
        vec4 q = modelViewMatrix*vec4(centerSize.xyz,1.);
        p = position.xy;
        ink = brush.xy;
        ink.y *= smoothstep(.4,2.,-q.z)*(1.-smoothstep(30.,55.,-q.z));
        vec2 axis = vec2(cos(brush.z),sin(brush.z));
        float scale = brush.w;
        if (brush.x == 2.) {
          // Project the droplet tangent into this camera, including a dive.
          vec2 v = (mat3(viewMatrix)*vec3(axis.x,brush.w,axis.y)).xy;
          float len = length(v);
          axis = len < .001 ? vec2(1.,0.) : v / len;
          scale = 1./(1.+2.7*min(1.,len));
        }
        q.xy += mat2(axis,vec2(-axis.y,axis.x))*vec2(p.x,p.y*scale)*centerSize.w;
        gl_Position = projectionMatrix*q;
      }`,
    fragmentShader: `
      varying vec2 p;
      varying vec2 ink;
      void main() {
        float a = ink.y;
        vec3 col;
        if (ink.x < .5) {
          // Uneven overlapping lobes, with a cool shadow below a sunlit rim.
          float d = min(length(p+vec2(.28,.07)),length(p-vec2(.16,.16))-.045);
          d = min(d,length(p-vec2(.44,-.18))+.16);
          d += .032*sin(8.*p.x+6.*p.y);
          float lip = smoothstep(.12,.47,p.y+.38*d-.16*p.x);
          col = mix(vec3(.43,.62,.78),vec3(1.62,1.74,1.88),lip);
          a *= 1.-smoothstep(.31,.62,d);
        } else if (ink.x < 1.5) {
          // A six-sided flake with three radial facets.
          vec2 b = abs(p);
          float h = max(b.y,dot(b,vec2(.8660254,.5)));
          float seam = min(b.x,abs(b.y*.8660254-b.x*.5));
          col = mix(vec3(.02,.42,.91),vec3(.18,1.72,3.6),smoothstep(.06,.76,h));
          col += vec3(1.6)*(1.-smoothstep(.01,.11,seam));
          a *= (.46+.54*smoothstep(.5,.64,h))*(1.-smoothstep(.68,.86,h));
        } else if (ink.x < 2.5) {
          float d = length(p);
          a *= 1.-smoothstep(.54,.95,d);
          col = mix(vec3(.18,.73,1.),vec3(2.5,3.2,3.6),smoothstep(-.3,.2,p.y));
        } else if (ink.x < 3.5) {
          float y = p.y+.27*p.x*p.x;
          a *= 1.-smoothstep(.66,.98,abs(y)+p.x*p.x);
          col = y > 0. ? vec3(1.,1.28,.24) : vec3(.27,.52,.035);
        } else {
          float d = dot(p,p);
          float core = 1.-smoothstep(.012,.05,d);
          col = mix(vec3(.68,1.45,.012),vec3(2.48,3.43,.22),core);
          a *= core + (1.-core)*.47*exp(-6.*d);
        }
        gl_FragColor = vec4(col,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** A single shared draw for transient responses to the simulation. No timers
 * on gameplay entities. The fixed pool drops old wakes on rapid repeat casts. */
export class WeatherBursts {
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly centers = instances();
  private readonly brushes = instances();
  private readonly mesh = new THREE.Mesh(this.geo,brushMaterial());
  private readonly events = Array.from({length:slots}, () => ({
    point:new THREE.Vector3(), phase:'bio' as PhaseId, age:Infinity, radius:0, order:0, droplets:0,
  }));
  private next = 0;

  constructor(scene: THREE.Scene) {
    this.geo.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0],3));
    this.geo.setIndex([0,1,2,0,2,3]);
    this.geo.setAttribute('centerSize',this.centers);
    this.geo.setAttribute('brush',this.brushes);
    this.mesh.name = 'Weather bursts';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.reset();
    scene.add(this.mesh);
  }

  reset() {
    this.next = 0;
    for (const e of this.events) e.age = Infinity;
    this.geo.instanceCount = 0;
    this.mesh.visible = false;
  }

  trigger(phase: PhaseId, point: THREE.Vector3, radius: number, water = false) {
    if (!(radius > 0)) return;
    let e = this.events[0];
    for (const candidate of this.events) {
      if (candidate.age >= lifespan[candidate.phase]) {
        e = candidate;
        break;
      }
      if (candidate.order < e.order) e = candidate;
    }
    e.point.copy(point);
    e.radius = Math.min(5.5,radius);
    e.phase = phase;
    e.order = this.next++;
    e.droplets = water ? 1 : -1;
    e.age = 0;
  }

  update(dt: number, weather: Readonly<WeatherState>, high: boolean) {
    let n = 0;
    for (const e of this.events) {
      const { phase, point, radius } = e;
      // Sample once so a leaf cannot turn into a droplet in mid-air.
      if (e.droplets < 0) e.droplets = .9*weather.rain+.1*weather.wet;
      const time = (e.age += dt)/lifespan[phase];
      if (time >= 1) continue;
      const count = high ? budget[phase] : budget[phase]/2;
      for (let i=0;i<count;i++) {
        // Keep the same leading samples when switching quality mid-flight.
        const u = (i*.3571+.12)%1, v = (i*.7813+.67)%1;
        // Fresh steam keeps rising from the base while the updraft is usable.
        const delay = phase === 'thermal' ? v*.63 : phase === 'cryo' ? u*.46 :
          phase === 'kinetic' ? v*.15 : v*.32;
        const duration = phase === 'thermal' ? Math.min(.62,1-delay)-.06*u : 1-delay-.15*u;
        const t = (time-delay)/duration;
        if (t <= 0 || t >= 1) continue;
        const arc = 4*t*(1-t), alpha = smooth(t,0,.14)*(1-smooth(t,.57,1));
        const angle = i*2.39996 + e.order*1.79;
        let r = radius, lift = 0, drift = 0, size, kind, rotate, stretch, opacity;
        if (phase === 'thermal') {
          kind = 0;
          r *= .12+.49*u;
          drift = t*t*(1.25+2.35*weather.wind) + .15*sin(5*t+angle);
          lift = .19 + (2.45+1.65*u)*t;
          size = (.82+.42*v)*(.58+.9*t);
          rotate = -.18+.37*u;
          stretch = .72+.23*u;
          opacity = alpha*(.57-.24*t);
        } else if (phase === 'cryo') {
          kind = 1;
          r *= .24+.61*u+.16*t;
          lift = .12+.45*arc+.33*v*t;
          size = (.09+.09*v)*(.54+.46*arc);
          rotate = angle+1.14*t;
          stretch = .63+.37*u;
          opacity = alpha*.92;
        } else if (phase === 'kinetic') {
          const drop = u < e.droplets;
          kind = drop ? 2 : 3;
          r *= .17+(.8+.15*v)*t*(2-t);
          drift = (.3+weather.wind)*t*t;
          lift = .13 + (.48+v)*arc;
          size = drop ? .105-.056*t : .105+.07*v;
          rotate = drop ? angle : angle+8*t;
          stretch = drop ? (1-2*t)*1.6 : .1+.35*Math.abs(sin(angle+13*t));
          opacity = .95*alpha;
        } else {
          kind = 4;
          r *= .25+.44*u+.55*(1-t)**4;
          drift = .26*sin(angle+7*t);
          lift = .59+.73*v+.25*sin(angle+9*t);
          const pulse = .5+.5*sin(t*(16+14*u)+angle);
          size = .11+.14*pulse;
          rotate = 0;
          stretch = 1;
          opacity = alpha*(.18+.82*pulse);
        }
        const x = point.x+r*cos(angle)+.8*drift, z = point.z+r*sin(angle)-.6*drift;
        this.centers.setXYZW(n,x,Math.max(point.y,meadowHeight(x,z))+lift,z,size);
        this.brushes.setXYZW(n++,kind,opacity,rotate,stretch);
      }
    }
    this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    if (!n) return;
    for (const attr of [this.centers,this.brushes]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,n*4);
      attr.needsUpdate = true;
    }
  }
}
