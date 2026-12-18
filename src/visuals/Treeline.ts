import * as THREE from 'three';
import { SurfacePaint } from './Weathering';
import { reflectInLake } from './LakeReflection';

// Groves run across several rock faces. Use the same gradual edge for the
// undergrowth painted into the turf and the height/density of each stand.
export function shelter(x: number, z: number) {
  const lane = Math.sin(.17*x + .11*z + 1.8*Math.sin(.09*z));
  const breakUp = Math.cos(.35*z - .19*x) + .48*Math.sin(.41*x + .56*z);
  return THREE.MathUtils.smoothstep(lane + .67*breakUp, -.8, 1.15);
}

// Sample triangles by their horizontal footprint. Keep the barycentric Y
// rather than extrapolating from a height map across neighbouring ledges.
export function treeSites(surface: THREE.BufferGeometry, spring: boolean) {
  const {position, turf, surfacePaint} = surface.attributes;
  const indices = surface.index;
  const sites: number[] = [];
  const a = new THREE.Vector3(), b = a.clone(), c = a.clone(), p = a.clone();
  let seed = spring ? 7713 : 405;
  const roll = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i=0; i<(indices?.count ?? position.count); i+=3) {
    const j = indices ? indices.getX(i) : i;
    const k = indices ? indices.getX(i+1) : i+1;
    const l = indices ? indices.getX(i+2) : i+2;
    if (spring ? surfacePaint.getX(j) !== SurfacePaint.MossySlate :
        Math.min(turf.getX(j),turf.getX(k),turf.getX(l)) <= 0) continue;
    a.fromBufferAttribute(position,j);
    b.fromBufferAttribute(position,k).sub(a);
    c.fromBufferAttribute(position,l).sub(a);
    const area = Math.abs(b.x*c.z - b.z*c.x)*.5;
    const count = Math.floor(area*(spring ? .37 : .31)+roll());
    for (let n=0; n<count; n++) {
      const u = Math.sqrt(roll()), v = u * roll();
      p.copy(a).addScaledVector(b,u-v).addScaledVector(c,v);
      // Leave the stream and the open splash pool completely clear.
      if (spring && Math.abs(p.x+32) < (p.y < 16 ? 10 : 5)) continue;
      const grove = shelter(p.x,p.z);
      if (roll() > .045+.94*grove) continue;
      const stature = (.56+.66*roll())*(.91+grove*3.72);
      const brush = roll() < .42 || stature < 1.7;
      const h = brush ? Math.min(stature,1.2+roll()) : stature;
      const w = h * (brush ? 1.72 : .42+.4*roll());
      sites.push(p.x,p.y,p.z, h,w,brush ? 3 : Math.floor(roll()*3),roll());
    }
  }
  return sites;
}

// One channel of a small, local atlas encodes broad light planes. The foot
// and tips of adjacent species are separated by gutters for mip filtering.
function canopyAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  let seed = 910;
  const roll = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  function dab(x:number,y:number,w:number,h:number,tone:number) {
    ctx.fillStyle = 'rgb('+Math.round(tone*255)+',0,0)';
    ctx.beginPath();
    for (let i=0;i<18;i++) {
      const a = i*Math.PI/9;
      const r = .65+.35*roll();
      const dx = Math.cos(a)*w*r;
      ctx.lineTo(x+dx,y+Math.sin(a)*h*r-.16*dx);
    }
    ctx.fill();
  }
  for (let type=0;type<4;type++) {
    const shrub = type===3;
    const x = type*128+64;
    ctx.fillStyle = '#1f0000';
    ctx.fillRect(x-2,40,4,148);
    const tiers = shrub ? 6 : 10;
    for (let i=0; i<tiers; i++) {
      const t = i/(tiers-1);
      const spread = shrub ? 52-24*t : (type===2 ? 17+34*Math.sin(3*t) : 54-46*t);
      const y = (shrub ? 165 : 148)*(1-t) + (shrub ? 52 : type===2 ? 32 : 16)*t;
      const axis = x + t*(type===0 ? -13 : 7);
      const level = .13+.34*t;
      dab(axis,y,spread,25,level);
      for (const side of [-1,1]) {
        const dx = side*spread*(.28+.29*roll());
        const dy = y+roll()*14-9;
        dab(axis+dx,dy,spread*.58,15,level+.18*roll());
        dab(axis+dx,dy-8,spread*.5,7,level+.19+.24*roll());
      }
    }
  }
  return new THREE.CanvasTexture(canvas);
}

export function treeline(ledges: THREE.BufferGeometry, spring: THREE.BufferGeometry,
  sky: Record<string, THREE.IUniform>, atmosphere: string) {
  const trees = treeSites(ledges,false).concat(treeSites(spring,true));
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute([-.5,0,0,.5,0,0,-.5,1,0,.5,1,0],3));
  geo.setIndex([0,1,2,2,1,3]);
  const data = new THREE.InstancedInterleavedBuffer(Float32Array.from(trees),7);
  geo.setAttribute('root',new THREE.InterleavedBufferAttribute(data,3,0));
  geo.setAttribute('crown',new THREE.InterleavedBufferAttribute(data,4,3));
  geo.instanceCount = data.count;
  // Root positions are instanced in world space, including the eastern shelves.
  const sites = new THREE.Box3(), site = new THREE.Vector3();
  for (let i=0; i<trees.length; i+=7) sites.expandByPoint(site.fromArray(trees,i));
  geo.boundingSphere = sites.getBoundingSphere(new THREE.Sphere());
  geo.boundingSphere.radius += 8;
  const shader = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {...sky, uGrove:{value:canopyAtlas()}},
    vertexShader: atmosphere + `
      attribute vec3 root;
      attribute vec4 crown;
      varying vec2 vUv;
      varying vec3 vTop, vShade;
      void main() {
        vec3 right = normalize(vec3(cameraPosition.z-root.z,0.,root.x-cameraPosition.x));
        float h = position.y;
        float gust = .026*sin(dot(root.xz,vec2(.26,-.16)) - uTime*1.66);
        vec3 p = root + right*position.x*crown.y;
        p.y += crown.x*(h-.138);
        p.xz += vec2(.8,-.6) * h*h*crown.x*(.055+gust+uWeather.z*(.09+gust));
        float u = position.x * sign(crown.w-.5);
        vUv = vec2((crown.z+.5+u*.94)*.25,h);
        float sun = cloudVisibility(uPigment,root) * (.74+.36*crown.w);
        vec3 shadow = vec3(.006,.021,.022);
        vec3 lit = mix(vec3(.048,.117,.098),vec3(.235,.392,.092),sun) * (.45+.55*h);
        vec3 warm = mix(vec3(1.),vec3(.98,.50,.32),uDusk);
        vec3 moon = mix(warm,vec3(.036,.083,.21),uNight);
        vShade = mix(shadow*moon,throughValley(shadow*moon,p,.17),.65+.28*h);
        vTop = mix(lit*moon,throughValley(lit*moon,p,.17),.8+.16*h);
        gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vTop, vShade;
      uniform sampler2D uGrove;
      void main() {
        vec4 tree = texture2D(uGrove,vUv);
        if (tree.a < .41) discard;
        gl_FragColor = vec4(mix(vShade,vTop,tree.r),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo,shader);
  mesh.name = 'Highland groves';
  reflectInLake(mesh);
  return mesh;
}
