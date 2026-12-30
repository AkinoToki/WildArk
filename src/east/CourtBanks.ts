import {SurfacePaint as Paint} from '../visuals/Weathering';
import {CanyonBatch,rot} from './CanyonBatch';

export const courtBlocks = [
  [97.5,62,16,16,73],[110,64,7,10,43],[119,70,10,9,73],[135,58,9,10,55],[145,60,12,14,83],
] as const;

// The back of the aqueduct sits beyond the southern retaining wall.
// Carry the roof water supply back into the old utility district. These
// narrow buildings interrupt the gap without closing the bay sightline.
export function courtBanks(shell:CanyonBatch,details:CanyonBatch,plain:boolean) {
  const steel=0x33404a, stone=0x748085;
  for(const [x,z,w,d,h] of courtBlocks){
    const front=z-d/2;
    shell.box([x,(h-9)/2,z],[w,h+9,d],plain?0xcdd1d1:steel,rot(),Paint.Steel);
    shell.box([x+w*.21,h+1.12,z],[w*.54,2.24,d*.74],stone);
    if(plain)continue;
    for(const side of [-1,1]){
      const edge=x+side*w*.5;
      for(let j=0;j<=4;j++){
        shell.box([edge,h/2,front+j*d/4],[.49,h,.39],stone);
        if(side>0) shell.box([x-w/2+j*w/4,h/2,front],[.31,h+.48,.63],stone);
      }
      for(let y=2;y<h-2.8;y+=3.25){
        const a=x-w/2,b=x+w/2,p=front-.035;
        const seed=(y*.39+x*.74)%1;
        if(side>0)details.pane([[a,y,p],[b,y,p],[a,y+2.2,p],[b,y+2.2,p]],seed,0);
        const u=edge+side*.036;
        details.pane([[u,y,z-d*.5],[u,y,z+d*.5],[u,y+2.2,z-d*.5],[u,y+2.2,z+d*.5]],seed,0);
        if(side>0 && y%13<3.25) shell.box([x,y-.39,z],[w+.8,.48,d+.8],stone);
      }
    }
    shell.tire([x-.31*w,h*.46,front-.43],[.38,.38,h*.92],0x596368,rot(Math.PI/2));
    shell.box([x+.28*w,h+4,z],[.14,6,.14],steel,rot(),Paint.Steel);
  }
  for(const y of [20.6,22.8])shell.rod([110,y,60],[132,y,56],.34,steel);
  if(!plain)for(let i=0;i<10;i++){
    details.rod([110+2.2*i,20.6,60-i*.4],[112.2+2.2*i,22.8,59.6-i*.4],.16,steel);
  }
}
