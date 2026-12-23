import * as THREE from 'three';
import { bankGrowth } from './ChannelCourse';
import { PlantRange, plantDetail } from './PlantRange';
import { isGrass, meadowHeight, roadX } from '../physics/MeadowReactions';
import { cloudUniforms } from './CloudLight';
import { highlandWind } from './HighlandWind';
import { fieldWeather } from './WeatherGround';
import { meadowReactions, meadowShade, meadowWave } from './MeadowShade';
import { getBrushField } from './BrushField';
import type { WaterBounds } from './InteractiveWater';

type Species = 'fern' | 'shrub' | 'plume';

// Each row is one fold of the leaf, measured outwards from the crown.
// The two faces share a lifted midrib with a lighter stroke along it.
function spray(species: Species): THREE.BufferGeometry {
  const pos: number[] = [], ink: number[] = [], indices: number[] = [];
  type Row = [reach: number, height: number, halfWidth: number];
  function leaf(yaw: number, tint: number, rows: Row[], plume = false, x0 = 0, z0 = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    rows.forEach(([r, y, width], i) => {
      const v = pos.length / 3;
      for (let j = -1; j <= 1; j++) {
        const x = r - (j === 0 ? 0 : width*.24);
        pos.push(x0 + c*x - s*j*width, y + width*(.19*j + (j === 0 ? .26 : 0)), z0 + s*x + c*j*width);
        ink.push(tint*(j < 0 ? .59 : j === 0 ? 1.24 : .88), plume ? 1 : 0, j, i/(rows.length-1));
      }
      if (i) indices.push(v-3,v,v+1, v-3,v+1,v-2, v-2,v+1,v+2, v-2,v+2,v-1);
    });
  }
  if (species === 'fern') {
    for (let i=0; i<7; i++) {
      const extent = 1 - i*.077, h = .41 + i*.079;
      leaf(i*2.4, .74 + .15*Math.sin(i*4), [
        [0,0,.012], [.24*extent,.74*h,.057], [.53*extent,h+.14,.134],
        [.81*extent,h+.08,.091], [extent,h-.06,.002],
      ]);
    }
  } else if (species === 'shrub') {
    for (let i=0; i<4; i++) {
      const yaw = i*2.4, h = .56 + i*.126, r = .44 - i*.085;
      leaf(yaw,.47,[[0,0,.025],[r*.4,h*.67,.018],[r,h,.009]]);
      // Opposing leaf pairs open out from the joint of each arching shoot.
      for (const side of [-1,1]) {
        for (const t of [.67,1]) {
          const root = t < 1 ? .4*r : r;
          leaf(yaw + side*.88,.89*t,[[0,t*h,.006],[.19,t*h+.14,.112],[.37,t*h+.17,.002]],
            false, root*Math.cos(yaw), root*Math.sin(yaw));
        }
      }
    }
  } else {
    for (let i=0;i<4;i++) {
      const h = .46 + .061*i;
      leaf(i*2.4,.89,[[0,0,.013],[.08,.45*h,.052],[.23,h,.043],[.45,h+.07,.001]]);
    }
    for (const side of [-1,1]) {
      const h = .95 + .1*side;
      // Cross the plume and stalk to keep a fine silhouette at grazing angles.
      for (const a of [0,Math.PI/2]) {
        const start = pos.length;
        leaf(a,.76,[[0,0,.014],[0,.55,.011],[0,h,.008]]);
        leaf(a,1,[[0,h,.006],[0,h+.085,.041],[0,h+.14,.032],[0,h+.28,.002]],true);
        for (let j=start; j<pos.length; j+=3) pos[j] += side*.23*pos[j+1]**2;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('ink', new THREE.Float32BufferAttribute(ink, 4));
  g.setIndex(indices);
  return g;
}

function plantMaterial(uniforms: Record<string,THREE.IUniform>) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, lights: true, fog: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      ...uniforms, ...cloudUniforms, uPigment: { value: getBrushField() },
    },
    vertexShader: `
      uniform float uTime;
      uniform vec3 uPlayer, uSun, uAmbient, uLight;
      attribute vec4 ink;
      varying vec3 stroke;
      varying vec3 paint, glow;
      ${plantDetail}
      ${highlandWind}
      ${meadowWave}
      ${meadowShade}
      ${meadowReactions}
      #include <common>
      #include <lights_pars_begin>
      #include <shadowmap_pars_vertex>
      #include <fog_pars_vertex>
      void main() {
        vec3 root = instanceMatrix[3].xyz;
        stroke = ink.yzw;
        vec4 field = meadowAt(root.xz);
        float ash = smoothstep(.09,.76,field.g);
        float ice = smoothstep(.23,.72,field.b);
        vec3 delta = root - uPlayer;
        float push = 1. - smoothstep(.18,1.2,length(delta));
        vec2 wave = windFront(root.xz);
        float ripple = sin(6.*position.x + 3.*root.z - 1.3*uTime - 1.7*uFieldWeather.w);
        vec2 wind = vec2(.8,-.6)*(.06 + .19*wave.x + .05*wave.y + .03*ripple);
        wind += vec2(.8,-.6) * uFieldWeather.x * (.12 + .29*wave.x + .04*wave.y);
        vec2 lean = leanAt(root.xz);
        lean += push * delta.xz / max(.1,length(delta.xz));
        float press = min(1.,length(lean)) * (1.-ice);
        vec3 branch = mat3(instanceMatrix) * position;
        float bend = branch.y*min(position.y,1.);
        branch.xz += (wind + lean*.38) * bend * (1.-ice);
        branch.y -= .54 * uFieldWeather.x * dot(wind,wind) * bend * (1. - ice);
        branch.y *= 1. - .68*press;
        vec4 worldPosition = vec4(root + branch*((1.-.96*ash)*plantDetail(root)),1.);
        vec4 mvPosition = viewMatrix*worldPosition;

        // Use the same cloud wash as the grass, but let the broad leaves
        // keep a cooler blue-green note underneath the lime ridges.
        vec4 pigment = meadowPigment(root);
        vec3 light = uSun * (.34 + .55*pigment.x) + uAmbient * .48;
        float moon = waDeck.w;
        float tip = smoothstep(.08,1.,position.y);
        float rim = smoothstep(.1,.95,dot(normalize(root-cameraPosition),uLight));
        vec3 leaf = mix(vec3(.019,.082,.07),vec3(.068,.213,.048),pigment.x);
        leaf += smoothstep(.3,.95,ink.w)*mix(vec3(.048,.094,.034),vec3(.31,.37,.062),pigment.x);
        leaf *= ink.x*(.43+tip)*(.67+.53*pigment.y);
        leaf += .11*tip*rim*ink.x*vec3(.75,1.,.22);
        paint = mix(leaf,vec3(.98,.79,.41)*(.46+.56*ink.x),ink.y);
        paint *= mix(light,vec3(.12,.20,.32),moon)*(1.-.4*press);
        paint *= mix(vec3(1.), vec3(.71,.78,.86), uFieldWeather.y * (1. - .66 * tip));
        paint += uFieldWeather.y * uAmbient * tip * (.052 * wave.x + .076 * rim);
        paint = mix(paint, vec3(.012,.008,.004),ash);
        paint = mix(paint, vec3(.4,1.2,1.54)*tip*light,ice);
        glow = vec3(1.8,.31,.017)*field.r*tip + vec3(.16,1.11,.34)*field.a*tip;
        vec3 transformedNormal = mat3(viewMatrix)*vec3(0.,1.,0.);
        #include <shadowmap_vertex>
        gl_Position = projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform bool receiveShadow;
      uniform sampler2D uPigment;
      varying vec3 stroke;
      varying vec3 paint, glow;
      #include <common>
      #include <packing>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      #include <fog_pars_fragment>
      void main() {
        // A paler midrib, dry feathering on the edges and short broken cuts.
        vec2 uv = stroke.yz;
        vec2 brush = texture2D(uPigment,vec2(uv.y*.31,uv.x*.09)).gb;
        float vane = abs(uv.x);
        float tooth = fract(uv.y*12. - .75*vane + .38*brush.g);
        float cut = smoothstep(.58,1.,tooth) * mix(.22,.52,stroke.x);
        if (vane > .82 + .26*brush.r - cut) discard;
        float vein = 1.-smoothstep(.015,.068,vane);
        vec3 pigment = paint * (.71 + .36*brush.r + .19*brush.g + .26*vein);
        gl_FragColor = vec4(pigment*mix(vec3(.29,.49,.63),vec3(1.),getShadowMask())+glow,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
}

// Loose seeds leave the bright tips in small groups and fade before looping.
// A world-space path and the meadow clock keep them moving through camera cuts.
function drift(uniforms: Record<string,THREE.IUniform>, plumes: THREE.InstancedMesh) {
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `
      uniform vec4 uFieldWeather;
      uniform vec3 uSun, uAmbient;
      varying vec2 coord;
      varying vec4 tint;
      ${plantDetail}
      ${highlandWind}
      ${meadowReactions}
      void main(){
        vec3 root = instanceMatrix[3].xyz;
        float seed = float(gl_InstanceID) * 11.73;
        float driftTime = uFieldWeather.w;
        float t = fract(seed + driftTime*(.068+.021*sin(seed)));
        float d = t*(8.+5.*sin(seed));
        vec3 p = root;
        p.xz += vec2(.8,-.6)*d + vec2(.6,.8)*sin(seed+t*8.)*t;
        p.y += instanceMatrix[1].y*1.15 + t*(1.4+sin(seed)) + .38*sin(seed+t*14.)*t;
        vec4 mv = viewMatrix*vec4(p,1.);
        vec4 state = meadowAt(root.xz);
        float fade = smoothstep(0.,.14,t)*(1.-smoothstep(.54,1.,t));
        fade *= (1.-smoothstep(11.,24.,-mv.z))*smoothstep(.8,3.,-mv.z);
        fade *= 1.-smoothstep(.06,.55,max(max(state.r,state.g),state.b));
        float a = .9 + sin(seed + .97*driftTime) + .5*sin(gustLane(p.xz,driftTime));
        coord = uv*2.-1.;
        mv.xy += mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy*vec2(.086,.129);
        gl_Position = projectionMatrix*mv;
        tint = vec4(uSun*1.34 + uAmbient*.48,fade*.82*(1. - .95*uFieldWeather.z)*plantDetail(root));
      }
    `,
    fragmentShader: `
      varying vec2 coord;
      varying vec4 tint;
      void main(){
        float head = 1.-smoothstep(.13,1.,length((coord-vec2(0.,.28))*vec2(1.,1.63)));
        float tail = (1.-smoothstep(.01,.18,abs(coord.x))) * (1.-smoothstep(.08,.72,abs(coord.y+.25)));
        gl_FragColor = vec4(tint.rgb,tint.a*max(head,tail));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const seeds = new THREE.InstancedMesh(new THREE.PlaneGeometry(),mat,plumes.count*2);
  const matrix = new THREE.Matrix4();
  for (let i=0; i<seeds.count; i++) {
    plumes.getMatrixAt(i%plumes.count,matrix);
    seeds.setMatrixAt(i,matrix);
  }
  seeds.frustumCulled = false;
  seeds.name = 'Drifting seeds';
  return seeds;
}

export class ValleyPlants {
  readonly group = new THREE.Group();
  private readonly range = new PlantRange();
  private readonly time = {value:0};
  private readonly player = new THREE.Vector3();
  private readonly light = new THREE.Vector3();
  private readonly sun = new THREE.Color();
  private readonly ambient = new THREE.Color();

  constructor(water: WaterBounds, reactions: THREE.DataTexture, lean: THREE.DataTexture) {
    const uniforms = {
      uFieldWeather: fieldWeather,
      uTime: this.time, uPlayer:{value:this.player}, uSun:{value:this.sun}, uLight:{value:this.light},
      uAmbient:{value:this.ambient}, uMeadow:{value:reactions}, uLean:{value:lean},
    };
    const mat = plantMaterial(uniforms);
    // Place short, overlapping drifts around the bridge footings and outside
    // bends. Leave the shore's centre open for ice, floating boxes and aiming.
    const {minX:l, maxX:r, minZ:n, maxZ:s} = water;
    const beds: Record<Species,number[][]> = {
      fern: [
        [-4.96,19.87],[3.6,16.9],[6,20.1],[-6.7,11.8],[-10.5,4.6],[-9.6,-3.3],[4.1,8.2],
        [-6.3,-3.1],[6.1,.5],[-4.6,25],[5.5,26.5],[-14,15.4],[-25,15.3],[-30,18.5],
        [-42,-3],[-43,14],[-42,-14],[-22,-21],[12,-9],[15,14],[20,21],[25,25],[35,-1],
      ],
      shrub: [
        [-7.3,9.5],[-6.2,16.7],[6.8,17.8],[9.4,4.5],[14.3,16.1],[2.6,-7.4],
        [-19.6,-23.5],[-22,-30],[6,29],[-18,35],[-34,18],[-42,-5],[-42,-20],[-19,-36],
        [37,18],[29,34],[23,22.5],[13,-31],[37,-12],[22,-44],[-44,5],
      ],
      plume: [
        [r+1.5,5.7],[r+1.5,-7.8],[r+1.5,-13.5],[r+1.5,12.5],[r-2.1,s+1.48],
        [r-10.7,s+1.54],[l+5.1,s+1.46],[l-1.48,4.4],[l-1.48,-7],
        [l+7,n-1.58],[r-9,n-1.45],[r-2.7,n-1.49],
        [roadX(16.3)-3.5,16.3],[roadX(7)+3.5,7],[5.2,19.7],[-7.4,1.8],
      ],
    };
    let seed = 4815;
    const rand = () => (seed = seed*16807%2147483647)/2147483647;
    const pose = new THREE.Object3D();
    for (const type of ['fern','shrub','plume'] as const) {
      const count = type==='plume' ? 4 : 3;
      const plants = new THREE.InstancedMesh(spray(type),mat,beds[type].length*count);
      plants.userData.groundPlant = true;
      plants.name = type;
      plants.receiveShadow = true;
      plants.count = 0;
      for (const [cx,cz] of beds[type]) {
        const angle = rand()*Math.PI;
        for (let i=0;i<count;i++) {
          const d = i*.45, a = angle + i*2.65;
          const x = cx + Math.cos(a)*d, z = cz + Math.sin(a)*d;
          if (!isGrass(x,z,water) || (z>-10 && z<19 && Math.abs(x-roadX(z))<2.85)) continue;
          // Preserve the title's low lakeside sightline and both spawn refill nodes.
          if (Math.hypot(x+6.64,z-5.65)<2.1 || Math.hypot(Math.abs(x)-6,z-18)<1.5) continue;
          const size = (1.08 - .14*i + .17*rand()) * (type==='plume' ? .91 : 1);
          pose.rotation.y = rand()*Math.PI*2;
          pose.position.set(x,meadowHeight(x,z)-.024,z);
          pose.scale.set(size,size*(.83 + .21*rand()),size).multiplyScalar(bankGrowth(x,z));
          this.range.add(pose.position);
          pose.updateMatrix();
          plants.setMatrixAt(plants.count++,pose.matrix);
        }
      }
      plants.computeBoundingSphere();
      plants.boundingSphere!.radius += 1.36;
      this.group.add(plants);
      if (type==='plume') this.group.add(drift(uniforms,plants));
    }
  }

  focusView(eye: THREE.Vector3): void {
    this.group.visible = this.range.inView(eye);
  }

  update(time: number, player: THREE.Vector3, sun: THREE.Color, ambient: THREE.Color, light: THREE.Vector3) {
    this.time.value = time;
    this.player.copy(player);
    this.sun.copy(sun);
    this.ambient.copy(ambient);
    this.light.copy(light);
  }
}
