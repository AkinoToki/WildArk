import * as THREE from 'three';
import type { WeatherState } from '../core/Weather';
import { cloudLight, cloudUniforms } from './CloudLight';
import { getBrushField } from './BrushField';
import { reflectInLake } from './LakeReflection';
import { SurfacePaint, weatherSurface } from './Weathering';

type Point = [number,number,number];

// The cleft sits behind the broken span of RuinBelt's northern viaduct.
// Keep the crown low enough to leave the distant tower's silhouette intact.
const lip = new THREE.Vector3(-32, 27, -75);

function shelf() {
  const positions:number[] = [], colors:number[] = [], surfaces:number[] = [];
  const tint = new THREE.Color();
  function face(a:Point, b:Point, c:Point, cap:boolean, value:number) {
    positions.push(...a,...b,...c);
    tint.set(cap ? 0xa7b96b : 0x455565).multiplyScalar(value);
    for (let i=0; i<3; i++) {
      colors.push(tint.r,tint.g,tint.b);
      surfaces.push(cap ? SurfacePaint.MossySlate : SurfacePaint.Slate);
    }
  }
  // The long back edge folds down into the next escarpment. A change in
  // the bedding angle creates two dark buttresses framing the bright water.
  function ledge(x:number,z:number,y:number,w:number,d:number,slope:number) {
    const rim:Point[] = [[-.72,-.25,.05],[-.41,0,0],[.32,.04,.02],[.66,-.14,.08],
      [1,-.5,.27],[.79,-3,1],[-.89,-2,.88],[-1,-.2,.25]]
      .map(([u,h,v])=>[x+w*u,y+h+u*slope,z-d*v]);
    const toe:Point[] = rim.map(([a,,b])=>[x+1.35*(a-x)+1,-4,b+3]);
    const edge:Point[] = rim.map(([a,h,b],i)=>[
      a-.08, h-.42-.55*Math.sin(i*2+x)**2, b-.14,
    ]);
    const crown:Point = [x,y+.56,z-.41*d];
    for (let i=0; i<rim.length; i++) {
      const j = (i+1)%rim.length;
      face(rim[i],rim[j],crown,true,.84+.15*Math.sin(i+x));
      if (i===5) continue; // back wall faces away from the entire playable valley
      face(edge[i],edge[j],rim[j],true,.56);
      face(edge[i],rim[j],rim[i],true,.72);
      face(toe[i],toe[j],edge[j],false,.74);
      face(toe[i],edge[j],edge[i],false,.94);
    }
  }
  ledge(lip.x,lip.z,lip.y,10,20,0);
  ledge(-32,-83,28.4,10,13,-.42); // spring hides the upstream edge in aerial views
  ledge(-48,-74,28,12,21,-3);
  ledge(-18,-76,23,10,18,-5);
  ledge(-43,-71,25,6,11,-2);
  ledge(-22,-70,19,5.5,15,-3);
  ledge(-39,-67,15,5,8,-2);
  ledge(-16,-65,12,7,13,-2);
  ledge(-55,-69,19,8,12,-3);
  ledge(-10,-72,13,8,13,-5);
  ledge(-40,-74,27,3,11,-1);
  ledge(-24,-75,27,3,9,-2);
  // A shallow basin receives the spray above the north slope.
  ledge(-31,-62,10.2,10,12,0);
  ledge(-35,-61,12,6,5,-1);
  ledge(-26,-62,11.8,5,5,.56);
  ledge(-23,-64,14,4,7,1.2);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute('surfacePaint',new THREE.Uint8BufferAttribute(surfaces,1));
  geometry.computeVertexNormals();
  const material = new THREE.MeshLambertMaterial({vertexColors:true});
  weatherSurface(material,'mixed');
  return new THREE.Mesh(geometry,material);
}

function cascade() {
  const positions:number[] = [], uv:number[] = [], data:number[] = [], indices:number[] = [];
  // v is elapsed flight time, so a constant UV speed accelerates along
  // the parabola. Negative times cover the short stream above the lip.
  function sheet(offset:number, width:number, reach:number, thin = false) {
    const first = positions.length/3;
    for (let row=-1; row<=12; row++) {
      const t = row/12;
      for (let col=0; col<=4; col++) {
        const u = col/2-1, dx = u*width*.5;
        positions.push(lip.x+offset+dx, lip.y+.17+(row<0 ? .64 : -19*t*t),
          lip.z+(row<0 ? -10 : reach*t) - u*u*.38);
        uv.push(u,t);
        data.push(dx,offset,thin ? -1 : 0);
        if (row<12 && col<4) {
          const i = first+(row+1)*5+col;
          indices.push(i,i+5,i+1,i+1,i+5,i+6);
        }
      }
    }
  }
  // Draw the pool under the transparent streams, especially when flying.
  const pool = positions.length/3;
  for (const u of [-1,1]) for (const v of [-1,1]) {
    positions.push(-31+u*8.9,10.84,-69+v*6);
    uv.push(u,v);
    data.push(0,0,-2);
  }
  indices.push(pool,pool+1,pool+2,pool+2,pool+1,pool+3);
  sheet(0,5.6,7.4);
  sheet(4.4,1.5,6.7);
  const distantCount = indices.length;
  sheet(-3.25,.5,6.9,true);
  sheet(1.5,.88,8.3,true);

  // Half-overlapping puffs, soft in both axes, batched with the ribbons.
  for (const [dx,y,z,r] of [[-1,12,-68,6],[3,12,-66,5],[1,11,-64,8],[-2,14,-66,4],[4,14,-65,4.5]]) {
    const i = positions.length/3;
    for (const u of [-1,1]) for (const v of [-1,1]) {
      positions.push(lip.x+dx,y,z);
      uv.push(u,v);
      data.push(0,dx,r);
    }
    indices.push(i,i+1,i+2,i+2,i+1,i+3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  // x = offset from flow axis, y = phase, z = spray radius or surface
  // tag (0 for main stream, -1 for minor streaks and -2 for the pool).
  geometry.setAttribute('stream',new THREE.Float32BufferAttribute(data,3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  geometry.boundingSphere!.radius += 14; // include the windward edge of the spray
  return {geometry,distantCount};
}

const vertexShader = /* glsl */`
  #include <fog_pars_vertex>
  attribute vec3 stream;
  uniform float flow, runoff, gust;
  varying vec4 vStream;
  varying vec3 world;
  void main() {
    vec3 p = position;
    float t = max(0.,uv.y);
    float phase = stream.y;
    bool spray = stream.z > 0.;
    if (!spray && stream.z > -1.5) {
      p.x += stream.x * (.32*runoff + .25*t*t);
      p.x += t*t*(.49 + 1.3*gust + .22*sin(flow*3.7 - t*7.3 + phase));
      p.z += t*(1.2*runoff + .2*sin(12.*t - flow*4. + phase));
    } else if (spray) {
      // Lift spray off the plunge pool. High wisps travel farther downwind.
      float lift = .5 + .5*sin(flow*1.2+phase);
      p.xz += vec2(.8,-.6) * (gust*(1.+.75*(p.y-10.)) + .7*lift);
      p.y += lift*(1.+runoff);
      vec2 size = stream.z*vec2(1.25,.68+.24*runoff);
      p += vec3(uv*size,0.) * mat3(viewMatrix);
    }
    vec4 mvPosition = modelViewMatrix * vec4(p,1.);
    world = p;
    vStream = vec4(uv,phase,stream.z);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const fragmentShader = /* glsl */`
  #include <fog_pars_fragment>
  ${cloudLight}
  uniform sampler2D pigment;
  uniform vec3 key;
  uniform float flow, runoff, gust, veil, detail;
  varying vec4 vStream;
  varying vec3 world;
  void main() {
    vec2 p = vStream.xy;
    float phase = vStream.z;
    // Forward scatter at grazing angles. Use the actual light slope and
    // cloud projection, including the height of each spray fragment.
    vec3 sun = normalize(vec3(waDeck.x,1.,waDeck.y));
    float mu = max(0.,dot(normalize(world-cameraPosition),sun));
    float scatter = mu*mu*mu*mu;
    float gap = cloudVisibility(pigment,world) * (1.-.7*waDeck.z);
    vec3 fill = mix(vec3(.41,.58,.76),vec3(.042,.092,.168),waDeck.w);
    vec3 beam = key * gap * (1.-.90*waDeck.w);
    vec3 light = fill + beam*(.49+.58*scatter);
    vec3 color;
    float alpha;
    if (vStream.w < -1.5) {
      vec4 wave = texture2D(pigment,p*vec2(.12,.46)+vec2(.06*flow,-.11*flow));
      float r = dot(p,p)+.19*(wave.r-.5);
      color = light*mix(vec3(.05,.26,.32),vec3(.58,.78,.83),
                        1.-smoothstep(.0,.63,r+.23*(wave.g-.5)));
      // Rings open from the impact point as the stream swells.
      // At y=10.84 the main sheet has travelled ~.93 of its flight.
      vec2 q = p - vec2(-.065+.125*gust,.143+.185*runoff);
      float d = length(q) + .09*(wave.r-.5);
      float ripple = smoothstep(.53,.94,sin(27.*d-6.*flow+wave.g));
      color += light*(.32+.44*ripple)*(1.-smoothstep(.13,.77,d));
      alpha = .97*(1.-smoothstep(.85,.94,r));
    } else if (vStream.w>0.) {
      vec2 uv = p*.36 + vec2(phase*.27-.033*waCloudTime,-.083*flow);
      float wash = texture2D(pigment,uv).r;
      float curl = texture2D(pigment,uv.yx*2.2+.12*wash-.039*flow).r;
      float front = dot(p,p)+1.08*(wash-.5)+.57*(curl-.5);
      float density = (1.-smoothstep(-.12,.86,front))*(1.-smoothstep(.68,1.,dot(p,p)));
      float airy = smoothstep(11.,18.,world.y);
      float edge = smoothstep(.14,.76,front);
      alpha = detail * density * (.42+.16*runoff+.13*veil) * (1.-.24*airy);
      color = fill*vec3(.77,.92,1.) + beam*(.23+scatter*(.62+1.85*edge+1.12*airy));
    } else {
      vec2 drift = vec2(p.y*.69-flow*.31,p.x*.19+phase*.15+.006*sin(3.*flow-7.*p.y+phase));
      vec4 brush = texture2D(pigment,drift);
      vec4 streak = texture2D(pigment,drift*vec2(.53,2.4)+vec2(-flow*.035,.62));
      float edge = abs(p.x)+.46*(brush.r-.43)+.35*(streak.g-.5);
      float foam = smoothstep(.36,.58,.66*brush.r+.34*streak.g);
      float crest = 1.-smoothstep(.0,.21,abs(p.y));
      float hit = smoothstep(.68,.95,p.y+.19*(brush.r-.5));
      float white = clamp(.66*foam+.62*crest+.58*hit+.12*edge,0.,1.);
      color = light*mix(vec3(.095,.47,.66),vec3(1.),white);
      color += beam*(.27*crest+.46*hit+.24*foam*scatter);
      alpha = (1.-smoothstep(.74,1.,edge))*(.7+.24*foam+.08*runoff);
      float upstream = smoothstep(.0,.015,-p.y);
      color = mix(color,light*vec3(.07,.28,.34)*(.78+.48*foam),upstream);
      alpha = mix(alpha,1.-smoothstep(.84,1.,edge),upstream);
      if (vStream.w < 0.) alpha *= detail;
    }
    gl_FragColor = vec4(color,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export class ValleyFalls {
  readonly root = new THREE.Group();
  readonly shelf = shelf();
  private readonly falls = cascade();
  private readonly uniforms = {
    ...cloudUniforms, key:{value:new THREE.Color()},
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    pigment:{value:getBrushField()}, flow:{value:0}, runoff:{value:0},
    gust:{value:0}, veil:{value:0}, detail:{value:1},
  };

  constructor(scene:THREE.Scene, liveSunColor?:THREE.Color) {
    if (liveSunColor) this.uniforms.key.value = liveSunColor;
    const material = new THREE.ShaderMaterial({
      uniforms:this.uniforms, vertexShader, fragmentShader, fog:true,
      transparent:true, depthWrite:false, side:THREE.DoubleSide, forceSinglePass:true,
    });
    this.root.name = 'ValleyFalls';
    this.root.add(this.shelf,new THREE.Mesh(this.falls.geometry,material));
    reflectInLake(this.root);
    scene.add(this.root);
  }

  update(dt:number,camera:THREE.Camera,weather:Readonly<WeatherState>) {
    const distance = camera.position.distanceTo(lip);
    const u = this.uniforms;
    u.runoff.value = .6*weather.rain+.4*weather.wet;
    u.flow.value += dt*(1+.3*u.runoff.value);
    u.gust.value = weather.wind;
    u.veil.value = weather.mist;
    u.detail.value = 1-THREE.MathUtils.smoothstep(distance,102,124);
    this.root.visible = distance<300;
    const {geometry,distantCount} = this.falls;
    geometry.setDrawRange(0,u.detail.value ? geometry.index!.count : distantCount);
  }
}
