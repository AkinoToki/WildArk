import * as T from 'three';
import { PaintedBatch } from './PaintedBatch';

// Fit the planters on the existing ledge. This is dressing only; the flowers
// must never count as agricultural pollinators or obstruct a delivery.
const bronze = 0xd89448, frame = 0x253c43, jade = 0x307166;
function sillFlowers(b: PaintedBatch, x: number, y: number, z: number) {
  b.add('box', jade, x, y, z, .52, .16, .23);
  b.add('box', bronze, x, y+.063, z, .54, .045, .256);
  for (let j = 0; j < 9; j++) {
    const u = x + (j-4)*.059, v = z + .06*Math.sin(j*4);
    const h = y + .2 + Math.cos(j*2)*.08;
    b.limb([u,y+.045,v], [u,h,v], .018, 0x41652f, 'box');
    b.add('bud', j%2 ? 0x8cb53e : 0x539443, u, y+.122, v, .23,.084,.12, j*2.4,0,.5);
    if (j%4 === 3) continue;
    b.add('rock', [0xffc137,0xfff3c5,0xf89250][j%3], u,h,v, .104,.118,.11);
    b.add('bud', 0xef9e34, u,h+.018,v+.046,.043,.06,.045);
  }
}

type Point = [number,number,number];
// The old trolley line runs across the restored canteen at z=23. The new
// insulated strands terminate on the actual wall faces at z=11.3 and 33.5.
// Positions here are relative to the booth at (110,0,24).
export function lightTheStreet(group: T.Group, b: PaintedBatch, glow: PaintedBatch) {
  sillFlowers(b,-.82,1.34,.105);
  sillFlowers(b, .82,1.34,.105);
  const flares: Point[] = [[-.85,2.33,.73],[.85,2.33,.73]];
  // Two copper stops and a saffron lantern distinguish the apex at a distance.
  b.add('hex',frame,0,4.1,0,.124,.84,.124);
  for (const y of [3.91,4.49]) b.add('hex',bronze,0,y,0,.54,.08,.54);
  b.add('spire',jade,0,4.59,0,.63,.21,.63);
  glow.add('hex',0xffcd70,0,4.2,0,.45,.54,.45);
  flares.push([0,4.2,0]);
  for (let i=0;i<6;i++) {
    const a = i*Math.PI/3;
    b.add('box',frame,.232*Math.sin(a),4.2,.232*Math.cos(a),.029,.53,.029,a);
  }
  for (const [endX,endY,endZ] of [[-7.5,6.83,-12.7],[-3.6,7,9.5]]) {
    const samples = endZ<0 ? 14 : 10;
    b.add('box',frame,endX,endY,endZ,.27,.28,1.2);
    let previous: Point = [0,4.49,0];
    for(let i=1;i<=samples;i++){
      const s = i/samples;
      const here: Point = [endX*s,4.49+(endY-4.49)*s-4.45*s*(1-s),endZ*s];
      b.limb(previous,here,.033,frame,'box');
      previous = here;
      if (i%2 === 0) continue;
      const [x,y,z] = here;
      b.add('hex',frame,x,y-.062,z,.087,.15,.087);
      b.add('spire',bronze,x,y-.14,z,.229,.083,.229);
      glow.add('hex',i%4===1 ? 0xffdc83 : 0xff9e48,x,y-.258,z,.154,.201,.154);
      flares.push([x,y-.258,z]);
    }
  }
  // Set into the paving, not raised posts in the player's walking lane.
  for(let i=0;i<4;i++){
    const x = -10.8 + i*2.4;
    for (const z of [-1.98,.02]){
      b.add('box',frame,x,.041,z,.72,.036,.15);
      glow.add('box',0xffb13d,x,.062,z,.52,.014,.067);
    }
  }

  // One draw for the haze around the lenses. It is depth-tested against the
  // street, unlike a screen-space overlay, and does not require GI+ or bloom.
  const quad = new T.PlaneGeometry();
  const halo = new T.InstancedMesh(quad, new T.ShaderMaterial({
    transparent:true, depthWrite:false, blending:T.AdditiveBlending,
    uniforms:{power:{value:.42}},
    vertexShader:`varying vec2 p;
      void main(){
        p=uv*2.-1.;
        vec4 eye=modelViewMatrix*instanceMatrix[3];
        eye.xy+=position.xy*instanceMatrix[0].x;
        eye.z+=.11;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`varying vec2 p;
      uniform float power;
      void main(){
        float f=max(0.,1.-dot(p,p));
        gl_FragColor=vec4(1.,.49,.14,power*f*f*f);
      }`,
  }),flares.length);
  flares.forEach(([x,y,z],i)=>{
    const size = i===2 ? 2.75 : i<2 ? 1.82 : 1.23;
    halo.setMatrixAt(i,new T.Matrix4().makeScale(size,size,size).setPosition(x,y,z));
  });
  halo.name='暖窗 · 雾光';
  group.add(halo);
}

export function postSky(post: T.Group, day: number, rain: number) {
  const night = 1-T.MathUtils.smoothstep(day,.05,.95);
  for (const child of post.children) {
    if (child.name==='暖窗 · 雾光' && child instanceof T.InstancedMesh) {
      child.material.uniforms.power.value = .08+.36*night+.13*rain;
    } else if (child.name==='暖窗 · 投影' && child instanceof T.Mesh) {
      child.material.uniforms.power.value = .18+.82*night+.24*rain;
    } else if (child.name==='暖窗 · 灯芯' && child instanceof T.Mesh) {
      child.material.color.setScalar(.75 + 1.15*night);
    }
  }
}

export function postBeacon(b: PaintedBatch, glow: PaintedBatch, shore: boolean) {
  // Restored valves echo the lake relay rings. The hoist has a three-level
  // signal instead to stay distinct among the angular rocks on the terrace.
  if (shore) {
    const rim = new T.TorusGeometry(.285,.052,6,18);
    b.add(rim,bronze,.84,2.88,-.32,1,1,1);
    for (let j=0; j<6; j++) {
      const a = j*Math.PI/3;
      b.limb([.84,2.88,-.32],[.84+.285*Math.sin(a),2.88+.285*Math.cos(a),-.32],.04,jade,'box');
    }
    b.add('box',frame,.84,2.55,-.36,.151,.45,.13);
    glow.add('hex',0x80ffe1,.84,2.88,-.315,.17,.22,.17,0,Math.PI/2);
    for (const x of [-.91,.91]) glow.add('box',0x9aeee4,x,2.06,.86,.27,.05,.036);
  } else {
    b.add('box',frame,-.83,3.3,-.36,.16,.64,.17);
    for(let j=0;j<3;j++){
      b.add('hex',frame,-.83,3.4+j*.21,-.36,.34,.044,.34);
      glow.add('hex',j===2 ? 0x8be6ef : 0xffc76c,-.83,3.505+j*.21,-.36,.286,.168,.286);
    }
    b.add('spire',bronze,-.83,4.065,-.36,.42,.18,.42);
    glow.add('box',0xffd970,0,2.854,-.352,1.9,.069,.21);
  }
}
