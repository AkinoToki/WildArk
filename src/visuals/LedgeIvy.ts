import * as THREE from 'three';
import { fieldWeather } from './WeatherGround';
import { SurfacePaint } from './Weathering';

type Point = [number, number, number];
const { sin, cos, hypot } = Math;
const tones = [0x52784c, 0x738d42, 0x9baa55, 0x486c54, 0xa9b965];
const mix = (a:Point,b:Point,t:number): Point =>
  [a[0]+t*(b[0]-a[0]), a[1]+t*(b[1]-a[1]), a[2]+t*(b[2]-a[2])];

// A face is sampled from left to right and from its lip down the wall.
// The tangent sets leaf orientation even on a sloping, rotated rock edge.
export class LedgeIvy {
  // Optional cut points let a large garden remove complete leaves while
  // retaining their supporting strand. Offsets are local vertex counts.
  constructor(private readonly distant = false,
    private readonly mark?:(end:number,strand:number,leafLength?:number)=>void) {}

  private points: number[] = [];
  private pigment: number[] = [];
  private bend: number[] = [];
  private tint = new THREE.Color();

  private tri(a:Point,b:Point,c:Point,hex:number,light:number,u:number,v=u,w=u) {
    this.points.push(...a,...b,...c);
    this.tint.setHex(hex).multiplyScalar(light);
    const {r,g,b:blue} = this.tint;
    this.pigment.push(r,g,blue,r,g,blue,r,g,blue);
    this.bend.push(u*255,v*255,w*255);
  }

  ledge(x:number,y:number,z:number,width:number,drop:number,side=1,tilt=0) {
    this.grow((u,t) => {
      const dx = side*(u-.5)*width;
      return [x+dx, y+dx*tilt-t*drop, z];
    });
  }

  // Follow the change in slope at a rock fracture. The inner and outer
  // corners can lean in opposite directions so a single vertical ribbon
  // would intersect the stone or float clear of the ledge.
  cliff(left:Point[],right:Point[],start:number,span:number) {
    this.grow((u,t) => {
      const x = start+u*span;
      const peak = mix(left[2],right[2],x);
      const joint = mix(left[1],right[1],x);
      const foot = mix(left[0],right[0],x);
      const k = (peak[1]-joint[1])/(peak[1]-foot[1]);
      const h = .66*t;
      return h < k ? mix(peak,joint,h/k) : mix(joint,foot,(h-k)/(1-k));
    });
  }

  grow(face:(u:number,t:number)=>Point) {
    const a = face(0,0), b = face(1,0);
    const width = hypot(b[0]-a[0],b[2]-a[2]);
    const depth = face(.5,0)[1]-face(.5,1)[1];
    if (width < .3 || depth < .3) return;
    let seed = 1 + Math.floor(Math.abs(a[0]*731+a[1]*61+a[2]*131));
    const roll = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const dx = (b[0]-a[0])/width, dz = (b[2]-a[2])/width;
    const offset = ([x,y,z]:Point,h:number,rise:number,out:number):Point =>
      [x+dx*h-dz*out, y+rise, z+dz*h+dx*out];
    const size = Math.min(.52, .121*width+.031, .20*depth);
    const count = Math.min(12, Math.ceil((this.distant ? .74 : 1.02)*width/size));
    const long = .27+.46*roll();
    const leader = Math.floor(long*count);
    const second = leader>count*.5 ? leader-3 : leader+3;
    for (let i=0;i<count;i++) {
      const strand = this.points.length/3;
      const u = (i+.13+.74*roll())/count, phase = 6.28*roll();
      const trail = Math.max(.1,1-Math.abs(u-long)*1.39);
      const reach = i===leader ? 1 : i===second ? .43+.38*roll() : trail*(.27+.64*roll());
      const n = Math.min(20,Math.ceil(reach*depth/((this.distant ? .84 : .69)*size))+2);
      const hue = tones[Math.floor(roll()*tones.length)];
      // A dark, wide scallop runs over the rim, separating the exposed
      // leaves from the concrete without painting the entire facade green.
      const lip = face(u,0);
      const radius = .91*width/count;
      const root = offset(lip,0,.012,-size*.67);
      const l = offset(lip,-radius,.04,.04);
      const r = offset(lip,radius,.07,.055);
      const toe = offset(face(u,.20*reach),0,0,.079);
      this.tri(root,l,r,hue,.95,0);
      this.tri(l,toe,r,0x36583b,.87,0);
      let prev = offset(lip,.02,.053,-.07), tension = 0;
      for (let j=0;j<=n;j++) {
        const t = j/n, fall = t*reach;
        const lateral = (sin(6*t+phase)*.44 + .42*t)*size/width;
        const surface = face(THREE.MathUtils.clamp(u+lateral,.01,.99),fall);
        const p = offset(surface,0,j===0 ? .081 : 0,.084+size*(.32+.23*sin(5*t+phase))+.11*t);
        const flex = fall*fall;
        const w = size*(.136-.078*t);
        const h = offset(prev,w,0,0), k = offset(p,w,0,0);
        this.tri(prev,p,k,0x465733,1,tension,flex,flex);
        this.tri(prev,k,h,0x465733,1,tension,flex,tension);
        this.mark?.(this.points.length/3,strand);
        prev=p;
        tension=flex;
        if (t>.52 && roll()<.24 && j!==n) continue;
        const length = size*(.88+.5*roll())*(1.26-.87*t);
        const tone = j===n || roll()<.14 ? 0xb2c960 : hue;
        // A short, folded triangular leaf with asymmetric lobes. One
        // brighter tip separates neighbouring strands in silhouette.
        const sign = (i+j)%2 ? -1 : 1;
        const blade = (s:number,down:number,out:number) => offset(p,sign*s*length,-length*down,length*out);
        const droop = .08+.54*roll();
        const tip = blade(.82-.41*t,.72+droop,.27+.21*sin(j));
        const top = blade(.70,droop-.15,.12), low = blade(-.14,.50+droop*.31,.18);
        const value = (.75+.54*roll())*(1.17-.23*t);
        if (this.distant) {
          this.tri(p,tip,top,tone,value*1.17,flex);
          this.tri(p,low,tip,tone,value*.76,flex);
          this.mark?.(this.points.length/3,strand,length);
          continue;
        }
        const vein = offset(mix(p,tip,.51),0,.02,.15*length);
        this.tri(p,vein,top,tone,value,flex);
        if (t>.75) {
          this.tri(top,vein,tip,tone,value*1.31,flex);
          this.tri(p,low,vein,tone,value*.7,flex);
          this.tri(low,tip,vein,tone,value*.88,flex);
          this.mark?.(this.points.length/3,strand,length);
          continue;
        }
        const shoulder = blade(.86,.24+droop,.27), heel = blade(.15,.72+droop*.52,.26);
        this.tri(top,vein,shoulder,tone,value*1.21,flex);
        this.tri(shoulder,vein,tip,tone,value*1.4,flex);
        this.tri(p,low,vein,tone,value*.68,flex);
        this.tri(low,heel,vein,tone,value*.76,flex);
        this.tri(heel,tip,vein,tone,value*.91,flex);
        this.mark?.(this.points.length/3,strand,length);
      }
    }
  }

  // Append to the existing static batch. The byte weight is zero on all
  // hard surfaces. Never allocate a mesh or material per trailing strand.
  append(geo:THREE.BufferGeometry,points:number[],colors:number[],paint?:number[]) {
    if (!this.bend.length) return;
    const start = points.length/3;
    const weights = new Uint8Array(start+this.bend.length);
    weights.set(this.bend,start);
    for (let i=0; i<this.points.length; i++) {
      points.push(this.points[i]);
      colors.push(this.pigment[i]);
    }
    if (paint) for (let i=0;i<this.bend.length;i++) paint.push(SurfacePaint.Growth);
    geo.setAttribute('ivyFlex',new THREE.BufferAttribute(weights,1,true));
  }
}

const wrapped = new WeakSet<THREE.Material>();
function sway(mat: THREE.Material) {
  if (wrapped.has(mat)) return;
  wrapped.add(mat);
  const key = mat.customProgramCacheKey(), before = mat.onBeforeCompile;
  mat.customProgramCacheKey = () => key+'-ivy';
  mat.onBeforeCompile = (shader, renderer) => {
    before.call(mat,shader,renderer);
    shader.uniforms.ivyWind = fieldWeather;
    shader.vertexShader = 'attribute float ivyFlex; uniform vec4 ivyWind;\n' +
      shader.vertexShader.replace('#include <project_vertex>', `
        if (ivyFlex > 0.) {
          float wave = ivyWind.w*1.64 + dot(position,vec3(.31,.82,.21));
          float lift = ivyFlex*(.046+.115*ivyWind.x);
          transformed.xz += vec2(sin(wave)+.29*cos(2.3*wave),.4*cos(wave))*lift;
          transformed.y += lift*(.22+.22*cos(1.77*wave));
        }
        #include <project_vertex>`);
  };
}

const depth = new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});
sway(depth);

export function swayIvy(mesh:THREE.Mesh) {
  if (!mesh.geometry.hasAttribute('ivyFlex')) return;
  sway(mesh.material as THREE.Material);
  if (mesh.castShadow) mesh.customDepthMaterial = depth;
}
