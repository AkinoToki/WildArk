import {bowls,counter,neighborsFed} from '../sim/market';
import {phaseIndex} from '../sim/climate';
import {team} from '../sim/district';
import * as T from 'three';
import {PaintedBatch} from './PaintedBatch';
import {projects} from '../sim/district';
import type {RecoverySnapshot} from '../sim/types';

// Placed on the north verge, beyond the moving cart and the crossing.
export function districtView(scene:T.Scene){
  const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.82});
  const glow=new T.MeshBasicMaterial({vertexColors:true});
  const iron=0x283b43,wood=0xad6137,cream=0xffe0ac,teal=0x287977;
  const meshes:T.Mesh[]=[];
  function put(b:PaintedBatch,name:string,x:number,z:number,lit=false){
    const m=new T.Mesh(b.bake(),lit?glow:paint);
    m.name=name;m.position.set(x,0,z);
    m.castShadow=m.receiveShadow=!lit;
    scene.add(m);meshes.push(m);
  }
  const bench=new PaintedBatch();
  for(const x of [-.88,.88]){
    bench.add('box',iron,x,.24,0,.12,.48,.59);
    bench.add('box',iron,x,.78,-.3,.11,.68,.094);
    bench.add('box',cream,x,.29,.3,.075,.08,.018);
  }
  for(const i of [-1,0,1]){
    bench.add('box',wood,0,.48,.2*i,2.25,.085,.18);
    bench.add('box',i===1?teal:wood,0,.871+i*.18,-.231,2.25,.153,.066);
  }
  bench.add('box',0x9c3826,.7,.614,0,.44,.18,.31);
  bench.add('box',cream,.7,.715,0,.46,.035,.33);
  bench.add('box',iron,.7,.744,0,.066,.027,.34);
  put(bench,projects[0].name,106,19.25);
  const lights=new PaintedBatch(),lit=new PaintedBatch();
  for(const x of [-7,0,7]){
    lights.add('round',iron,x,1.52,0,.125,3.04,.125);
    lights.add('round',teal,x,.33,0,.24,.66,.24);
    lights.add('box',iron,x+.29,3,0,.79,.12,.18);
    lights.add('spire',teal,x+.52,2.85,0,.58,.25,.58);
    lit.add('round',0xffce73,x+.52,2.6,0,.34,.34,.34);
    lights.add('round',iron,x+.52,2.41,0,.35,.055,.35);
    if(x===7)continue;
    const point=(i:number)=>[x+i,2.94-.28*Math.sin(Math.PI*i/7),0] as const;
    for(let i=1;i<=7;i++){
      lights.limb(point(i-1),point(i),.028,iron,'round');
      if(i%2===0)lit.add('canopy',cream,x+i,point(i)[1]-.1,0,.14,.22,.14);
    }
  }
  put(lights,projects[1].name,110,18.96);put(lit,'灯列 · 暖光',110,18.96,true);
  const stall=new PaintedBatch();
  stall.add('box',teal,0,.43,0,2,.86,.88);
  stall.add('box',wood,0,.88,0,2.14,.11,.98);
  for(const x of [-.94,.94]){
    stall.add('box',iron,x,1.1,0,.086,2.2,.096);
    stall.add('round',iron,x,.21,.45,.24,.16,.24);
    stall.add('box',cream,x,.64,.45,.073,.22,.04);
  }
  for(let i=-3;i<=3;i++){
    const c=i%2?0xaf482c:cream;
    stall.add('box',c,i*.335,2.11,0,.335,.1,1.29,0,.17);
    stall.add('box',c,i*.335,1.91,.63,.335,.2,.05);
  }
  stall.add('round',iron,.48,1.12,0,.6,.37,.6);
  stall.add('round',cream,.48,1.325,0,.64,.06,.64);
  stall.add('round',wood,.48,1.39,0,.12,.075,.12);
  stall.add('box',0xffbe52,0,.58,.45,1.49,.071,.025);
  put(stall,projects[2].name,113.5,19.34);
  for(const x of [-.55,-.18]){
    const bowl=new PaintedBatch();
    bowl.add('round',cream,x,1.01,.22,.3,.152,.3);
    bowl.add('canopy',0xf2ac55,x,1.09,.22,.28,.13,.26);
    bowl.add('box',iron,x,1.13,.32,.36,.02,.024,.42);
    put(bowl,'留碗',113.5,19.34);
  }
  const flag=new PaintedBatch();
  flag.add('round',iron,0,1.57,0,.055,3.14,.055);
  flag.add('box',0xa33728,.36,2.45,0,.69,1.17,.062);
  for(const y of [1.96,2.94])flag.add('box',cream,.36,y,0,.66,.05,.082);
  flag.add('canopy',cream,.36,2.4,.04,.46,.24,.04);
  for(const x of [.25,.36,.47])flag.add('box',cream,x,2.66,.04,.043,.176,.02,0,0,-.24);
  put(flag,'暖窗开市旗',114.66,19.4);
  const stove=new PaintedBatch();
  for(let i=-1;i<2;i++)stove.add('round',0xffb84b,.48+i*.14,1,.303,.068,.094,.05);
  put(stove,'开火',113.5,19.34,true);
  const lamp=new T.PointLight(0xffb965,0,6.4,2);
  lamp.name='早餐摊 · 檐灯';lamp.position.set(113.45,1.82,20.02);scene.add(lamp);
  return (s?:RecoverySnapshot)=>{
    const n=s?.district?.built??0;
    for(let i=0;i<4;i++)meshes[i].visible=n>[0,1,1,2][i];
    const m=s&&n===3?counter(s):undefined;
    meshes[4].visible=bowls(m)>0;meshes[5].visible=bowls(m)>1;
    meshes[6].visible=neighborsFed(m)>=3;
    meshes[7].visible=!!(m?.work&&s&&team(s));
    lamp.visible=!!(n===3&&s?.climate&&phaseIndex(s.climate)>0);
    lamp.intensity=lamp.visible?4.5:0;
  };
}
