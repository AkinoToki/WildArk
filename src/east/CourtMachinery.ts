import { SurfacePaint as Paint } from '../visuals/Weathering';
import { CanyonBatch, rot, type P } from './CanyonBatch';

const zinc=0x99a49e, steel=0x465457, shade=0x1a2b32, rust=0x76543f;
const enamel=0x52685e, cream=0xfaf3ce, brass=0xd2a268;
const metal=Paint.Steel;

// Real flared rims around a dark plenum. Only the radial blades and hubs
// belong to the fine batch. Stagger the stopped vanes on each wheel.
function extractor(shell:CanyonBatch,detail:CanyonBatch,x:number,phase:number) {
  const y=44.56;
  const point=(angle:number,r:number,z:number):P=>[x+Math.cos(angle)*r,y+Math.sin(angle)*r,z];
  const quad=(batch:CanyonBatch,a:P,b:P,c:P,d:P,tint:number)=>{
    batch.flake(a,b,c,tint,metal);
    batch.flake(a,c,d,tint,metal);
  };
  for(let i=0;i<20;i++){
    const a=i*Math.PI/10,b=(i+1)*Math.PI/10;
    quad(shell,point(a,.94,30.48),point(b,.94,30.48),point(b,.885,30.33),point(a,.885,30.33),zinc);
    quad(shell,point(a,.885,30.33),point(b,.885,30.33),point(b,.785,30.33),point(a,.785,30.33),0xd0cfb9);
    quad(shell,point(a,.785,30.33),point(b,.785,30.33),point(b,.74,30.46),point(a,.74,30.46),0x667773);
  }
  shell.tire([x,y,30.47],[1.59,1.59,.04],0x101b21,rot());
  for(let i=0;i<7;i++){
    const t=phase+2*Math.PI*i/7;
    const tip=point(t+.54,.72,30.41),heel=point(t+.08,.21,30.35);
    quad(detail,point(t-.14,.17,30.41),point(t+.13,.71,30.43),tip,heel,0x71827f);
    detail.flake(heel,tip,point(t+.69,.52,30.37),0xa9afa2,metal);
  }
  detail.tire([x,y,30.355],[.47,.47,.12],steel,rot());
  detail.tire([x,y,30.284],[.28,.28,.058],zinc,rot());
}

function numberBoard(shell:CanyonBatch,detail:CanyonBatch) {
  // Facing -Z. The board projects beyond the right corner, clear of the spillway.
  const x=114.29,y=46.84;
  shell.box([x,y,30.43],[1.66,3.93,.29],shade,rot(),metal);
  shell.box([x,y,30.245],[1.55,3.83,.108],enamel,rot(),Paint.Enamel);
  for(const s of [-1,1]){
    detail.box([x,y+s*1.44,30.18],[1.55,.066,.03],brass,rot(),Paint.Enamel);
    detail.box([x+s*.46,y+1.96,30.63],[.095,.12,.88],zinc,rot(),metal);
    for(const v of [-1,1])detail.box([x+s*.64,y+v*1.75,30.18],[.074,.074,.06],zinc,rot(),metal);
  }
  const stroke=(path:number[][])=>{
    const p=([u,v]:number[]):P=>[x-u,y+v,30.15];
    for(let i=1;i<path.length;i++)detail.rod(p(path[i-1]),p(path[i]),.105,cream);
  };
  stroke([[-.59,.34],[-.45,.53],[-.23,.53],[-.11,.34],[-.11,-.34],[-.23,-.53],[-.45,-.53],[-.59,-.34],[-.59,.34]]);
  stroke([[.09,.53],[.63,.53],[.22,-.54]]);
}

/** Lower pump house. The impeller band, broken clerestory and two pipe
 * stacks all sit outside the existing window ribbons of the street tower. */
export function courtMachinery(shell:CanyonBatch,detail:CanyonBatch) {
  shell.box([122.19,44.56,30.74],[6.99,2.42,.5],0x4d5e5d,rot(),metal);
  for(const y of [43.36,45.76])shell.box([122.19,y,30.63],[7.17,.14,.69],zinc,rot(),metal);
  for(let i=0;i<3;i++){
    const x=120+i*2.19;
    extractor(shell,detail,x,i*.26);
    detail.box([x-1.09,44.56,30.467],[.058,2.28,.08],shade,rot(),metal);
    detail.box([x,43.55,30.46],[.45,.071,.086],i===2 ? brass : zinc,rot(),metal);
  }
  // Shattered maintenance floor, with the middle spandrel missing.
  shell.box([122.12,47.44,30.73],[7.1,3.18,.48],shade,rot(),metal);
  for(let i=0;i<4;i++){
    const x=118.65+i*2.29;
    shell.box([x,47.48,30.5],[.32,3.32,.51],0x8b988e);
    if(i===3)break;
    const depth=i===1 ? .19 : .67;
    shell.box([x+1.14,45.81+depth/2,30.4],[2.1,depth,.26],0x697775);
    for(const dx of [.78,1.52]){
      if(i===1 && dx<1)continue;
      detail.box([x+dx,47.55,30.429],[.063,2.92,.087],steel,rot(),metal);
    }
    detail.box([x+1.15,48.29,30.408],[2.17,.077,.095],zinc,rot(),metal);
    detail.flake([x+.2,48.91,30.38],[x+1.74,48.91,30.38],[x+.41,48.31-i*.12,30.31],0x8d9282,Paint.Concrete);
  }
  detail.rod([121.08,46.65,30.28],[122.58,47.94,30.39],.106,rust);
  const cable=(t:number):P=>[120.96+4.65*t,48.91-.4*t-7.8*t*(1-t),30.31-1.1*t*(1-t)];
  for(let i=0;i<8;i++)detail.rod(cable(i/8),cable((i+1)/8),.047,shade);
  numberBoard(shell,detail);

  // One stack wraps the outside corner, the smaller return ends below the fan bank.
  for(const [x,z,bottom,top,r] of [[113.29,32.71,28.9,49.15,.3],[125.83,30.21,34.05,48.99,.21],[118.36,30.31,39.2,47.6,.155]]) {
    const side=x<114,mid=(bottom+top)*.5;
    shell.tire([x,mid,z],[r,r,top-bottom],steel,rot(-Math.PI/2));
    for(const y of [bottom,top]){
      const anchor:P=side?[113.86,y,z]:[Math.min(125.55,x),y,31.1];
      detail.rod([x,y,z],anchor,r,zinc);
    }
    for(let y=top-.58;y>bottom;y-=3.81){
      detail.box([x,y,z],[r+.084,.16,r+.084],zinc,rot(),metal);
      detail.rod([x,y,z],side?[113.84,y,z]:[Math.min(125.55,x),y,31.04],.092,rust);
    }
  }
  // The existing plant room remains walkable. Flush grilles carry the same
  // dark void and zinc trim onto the roof without adding another step.
  for(const z of [35.85,39.1]){
    detail.box([120.7,51.173,z],[3.95,.016,2.62],steel,rot(),metal);
    detail.box([120.7,51.185,z],[3.7,.012,2.38],shade,rot(),metal);
    for(let i=-4;i<=4;i++)
      detail.box([120.7,51.201,z+i*.247],[3.61,.014,.14],0x71807c,rot(-.19),metal);
    for(const x of [119.92,121.48])detail.box([x,51.217,z],[.076,.017,2.51],zinc,rot(),metal);
  }
  for(const x of [119.39,121.96]){
    detail.box([x,50.3,34.088],[2.32,1.41,.086],shade,rot(),metal);
    for(let i=0;i<6;i++)detail.box([x,49.79+i*.195,34.038],[2.21,.102,.095],steel,rot(.3),metal);
  }
}
