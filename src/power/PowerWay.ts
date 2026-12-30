import { Mesh, type Material } from 'three';
import { PaintedBatch } from '../recovery/world/PaintedBatch';
import { sampleWorldBiome, sampleWorldHeight } from '../world/WorldTerrain';
import { LINE_MARKERS, PUMP_POS } from './PowerSites';

const dark=0x293541, steel=0x63707a, pale=0xe1dfcd, safety=0xffba23;

// A single static service strip. Survey markers count off possible spans
// in both directions. They have independent collision and no power sockets.
export function serviceWay(paint:Material) {
  const b=new PaintedBatch();
  LINE_MARKERS.forEach(([x,y,z],i)=>{
    b.add('box',steel,x,y+.08,z,.76,.95,1.12);
    b.add('box',dark,x,y+.52,z,.66,.2,1.03);
    b.add('box',safety,x,y+1.19,z,.28,1.74,.44);
    b.add('box',dark,x,y+1.15,z,.3,.25,.47);
    b.add('box',dark,x,y+2.11,z,.34,1.42,1.29);
    b.add('box',safety,x,y+2.78,z,.39,.18,1.35);
    for (const side of [-1,1]) {
      for(let j=0;j<=i;j++) b.add('box',pale,x+side*.18,y+1.68,z+(j-i/2)*.26,.046,.23,.17);
      for(const k of [-1,1]) b.add('box',safety,x+side*.19,y+2.22,z+k*.185,.052,.148,.58,0,k*.73);
    }
  });

  const [px,py,pz]=PUMP_POS;
  // Low concrete apron, paint and twin scuppers at the intake.
  b.add('box',steel,px,py-.19,pz,4.46,.49,6.2);
  for(const side of [-1,1]) {
    b.add('box',dark,px,py+.045,pz+side*2.55,3.96,.055,.5);
    for(let i=-6;i<=6;i++) b.add('box',steel,px+i*.29,py+.075,pz+side*2.55,.12,.026,.49);
    b.add('box',safety,px,py+.068,pz+side*2.94,4.25,.031,.125);
    for(let i=0;i<4;i++) b.add('box',safety,px-1.94,py+.07,pz+side*(1.13+i*.29),.35,.048,.152,.44*side);
  }

  // Broad low clumps leave the whole playable lane and the sight line to
  // the receiver clear. Seed once in absolute coordinates, including banks.
  let seed=479;
  const rand=()=>(seed=seed*16807%2147483647)/2147483647;
  for (const side of [-1,1]) {
    for(let j=0;j<43;j++) {
      const bank=j>=31;
      const x=bank ? 112+rand()*7 : -93+j*6.41+rand()*2;
      const z=pz+side*(bank ? 4.15+(j-31)*1.12 : 6+rand()*8);
      const s=sampleWorldBiome(x,z);
      if(s.waterY!==null || s.slope>.55)continue;
      const autumn=rand()<.23;
      const base=bank ? .8 : .86+rand()*.86;
      for(let k=0;k<5;k++) {
        const u=x+(rand()-.5)*4, v=z+rand()*2.3*side;
        const h=sampleWorldHeight(u,v);
        const w=base*(.55+rand()*.68);
        b.add('rock',k===0 ? 0x7d847e : autumn ? [0xb25134,0xe39440][k%2] : [0x6e863f,0xa3ab52][k%2],
          u,h+.12*w,v,w*1.94,w*(.57+rand()*.4),w*1.43,rand()*5,.14);
        if(k===2 || bank) for(let f=0;f<3;f++)
          b.add('bud',bank ? 0x9aad65 : 0xe0c26a,u+f*.24,h+w*.43,v-.5*side,
            .19,(.6+.7*rand())*w,.2,0,.32*side,(1-f)*.48);
      }
    }
  }
  const strip=new Mesh(b.bake(),paint);
  strip.name='07 survey markers and intake apron';
  strip.castShadow=strip.receiveShadow=true;
  return strip;
}
