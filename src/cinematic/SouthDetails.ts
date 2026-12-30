import type { PaintedBatch } from '../recovery/world/PaintedBatch';
import type { RegionId } from '../world/WorldRegistry';

const slate=0x33455a, steel=0x596c80, ash=0x9daebf, chalk=0xd9ddd7;
const ochre=0xe6a536, warm=0xffd693, ice=0x9befff, blue=0x2897ef;
const sides=[-1,1];

// Local frames match the slabs of Landmarks.ruin. Gravity, unlike the
// mullions and exposed floor plates, stays vertical on both leaning faces.
function facade(b:PaintedBatch,x:number,z:number,h:number,tilt:number,width:number) {
  const c=Math.cos(tilt), s=Math.sin(tilt);
  function panel(color:number,u:number,v:number,w:number,height:number,dz:number,d:number) {
    b.add('box',color,x+u*width*c-v*s,v*c+u*width*s,z+dz,w*Math.abs(width),height,d,0,0,tilt);
  }
  for(let i=0;i<8;i++){
    const y=(.19+.09*i)*h;
    panel(i%3===2 ? 0x67869e : 0x496782,-3,y,7,h*.075,9.22,.48);
    panel(ash,-3,y+.042*h,7.8,.52,9.5,.62);
    if(i<6) panel(i===2 ? 0xcaab7f : 0x344f6b,4.9,y,4.7,h*.067,7.3,.68);
  }
  for(const u of [-6.6,-3.9,.4]) panel(steel,u,.505*h,.44,h*.736,9.6,.7);
  panel(chalk,-8.5,.51*h,1.6,h*.89,8.8,1);
  panel(slate,-2,.93*h,8.4,2.7,8.6,.6);
  panel(ash,-2,.96*h,9.1,.7,8.9,1.1);
  panel(steel,-8,h+7,1.2,6,-2,1.5);
  panel(chalk,-8,h+9,1.4,.8,-2,1.7);
  for(const [u,v,n] of [[-5,.98,11],[8,.735,7],[4,.577,5]]){
    const px=x+u*width*c-v*h*s, py=v*h*c+u*width*s;
    b.add('canopy',0x738d60,px,py,z+9,8,3.5,6);
    for(const side of sides){
      const length=n+side*2*width;
      b.add('spire',0x465f52,px+side,py-length/2,z+10.8,2,length,2,0,0,Math.PI);
      b.add('canopy',0x627e53,px+side*1.5,py-length*.3,z+11,2.5,length*.62,2.4);
      b.add('canopy',0x879e64,px+side*2,py+1,z+9.5,4.3,2.6,3.7);
    }
  }
}

// A narrow exposed truss under a solid deck, with railing against the sky.
function gantry(b:PaintedBatch,x1:number,x2:number,y:number,z:number) {
  const centre=(x1+x2)*.5, span=x2-x1, bays=Math.ceil(span/5);
  b.add('box',ash,centre,y,z,span,1.6,5);
  b.add('box',slate,centre,y-3.1,z,span,.66,3.7);
  b.add('box',steel,centre,y+2.6,z+2,span,.42,.42);
  b.add('box',steel,x2,y+1.6,z+2,.38,2,.38);
  for(let i=0;i<bays;i++){
    const x=x1+i*span/bays;
    b.limb([x,y-(i%2 ? 3.1 : .7),z+1.6],[x+span/bays,y-(i%2 ? .7 : 3.1),z+1.6],.66,slate,'box');
    b.add('box',steel,x,y+1.6,z+2,.38,2,.38);
  }
}

function harbour(b:PaintedBatch) {
  facade(b,-34,-9,48,.29,-.9);
  facade(b,0,-12,94,.27,1.42);
  facade(b,28,2,70,-.11,-.93);
  gantry(b,-38,-14,28,-7);
  gantry(b,-9,32,49,-4);
  for(const i of [-1,0,1]) b.add('box',slate,-7+i*5,17,25.2,.7,31,.9);
  for(const y of [6,14,22,30]) b.add('box',steel,-7,y,25.2,20,.54,.9);
  for(let i=0;i<5;i++){
    const x=13*i-28,y=5+i*2.5,z=35-4*(i%2);
    b.add('box',slate,x,y,z+6.3,10,2.9,.42);
    for(const dx of [-3.5,0,3.5]) b.add('box',warm,x+dx,y,z+6.6,2.6,1.8,.3);
    b.add('box',steel,x+4,y+5.6,z,1.7,5,1.8);
    for(let floor=y-4;floor>4;floor-=4) {
      b.add('box',ash,x,floor-1.3,z+6.4,12,.54,1.2);
      for(const side of sides) b.add('box',steel,x+side*2.8,floor,z+6.1,3.8,1.8,.48);
    }
  }
  b.add('box',steel,0,.9,42,84,3.6,7);
  b.add('box',ash,0,2.7,42,86,.65,7.8);
  for(const side of sides){
    const x=side*32;
    b.add('box',steel,x,1.6,53,6,1.5,23);
    for(const dx of [-2,2]) for(const z of [46,54,63]){
      b.add('round',slate,x+dx,1,z,1.25,6,1.25);
      b.add('round',ochre,x+dx,4,z,1.3,.54,1.3);
    }
  }
  // Returning pilot boat and two narrow strokes of foam at the waterline.
  const x=-17,z=103;
  b.add('box',slate,x,.6,z,18,2.5,5);
  b.add('box',slate,x+9,1.3,z,4,2.4,4.9,0,0,.37);
  b.add('box',chalk,x,2,z,20,.8,5.2);
  b.add('box',chalk,x+2,3.8,z,6.7,3.2,4);
  b.add('box',slate,x+2,4.5,z,7,1.2,4.3);
  b.add('box',ochre,x+2,5.5,z,7.6,.8,4.7);
  b.add('round',steel,x-3,5.3,z,.54,6,.54);
  b.add('box',ochre,x-4.5,7.7,z,3,1,.4);
  for(const s of sides) {
    b.add('box',chalk,x+2+s,4.5,z+2.2,.35,1.4,.4);
    b.add('box',0xb4d9dd,x-13,.24,z+s*3.7,16,.16,1.1,s*.18);
  }
}

function singularity(b:PaintedBatch) {
  facade(b,-28,3,79,.19,1);
  facade(b,29,-2,63,-.26,-1.24);
  // Keep the core clear of the standing crystal. Offset the dark rim
  // in depth so the ring reads against clouds as well as the ruined bridge.
  const point=(a:number,r:number,z:number) =>
    [r*Math.cos(a),48+r*Math.sin(a),z+4*Math.sin(a)] as const;
  const step=Math.PI/20;
  for(let i=0;i<40;i++){
    const a=i*step;
    b.limb(point(a,17,6),point(a+step,17,6),2.2,0x2567d3,'hex');
    b.limb(point(a,16.5,7.5),point(a+step,16.5,7.5),1.28,0xd4ffff,'hex');
    if(i%10<7) b.limb(point(a,11,8),point(a+step,11,8),.67,0x4ddcff,'hex');
    if(i%3===0){
      const [x,y,z]=point(a,22+i%5,9);
      b.add(i%2 ? 'box' : 'rock',i%2 ? steel : ash,x,y,z,2+i%4,3+i%5,3,.4,.32,a);
      if(i%2) b.add('box',ice,x,y,z,2.3+i%4,.65,3.3,.4,.32,a);
      b.add('bud',blue,x+2.8,y+2,z+1,1.5,4,1.8,0,0,a);
    }
  }
  b.add('bud',0x135aca,0,48,7,15,21,13,0,0,.16);
  b.add('bud',blue,0,48,11,12,18,9,0,0,.16);
  b.add('bud',ice,0,48,14,6.6,13,6,0,0,.16);
  b.add('bud',0xe4ffff,0,48,17,3,10,2,0,0,.16);
  for(const s of sides){
    for(let i=0;i<4;i++){
      const x=s*(22+10*i),h=16+(i%3)*5;
      b.add('box',i%2 ? slate : steel,x,h/2-2,14,9,h+4,13,0,0,.12*s);
      b.add('box',ash,x-s,h,14,10,3,15,0,0,.12*s);
      b.add('box',slate,x,h-4,21,6,2.3,1);
      b.add('rock',steel,x+5*s,2,24,13,11,15);
    }
    for(const [x,y,z] of [[13,19,15],[29,12,25],[48,16,20]]){
      b.add('bud',0x2464af,x*s,y*.4,z,8,y*1.6,8,.16,.27,-s*.41);
      b.add('bud',blue,(x+3)*s,y*.29,z+3,4.5,y*1.22,6,0,.1,-s*.61);
      b.add('bud',ice,(x-3)*s,y*.23,z+3,2.5,y*.95,3,0,.24,-s*.13);
    }
  }
}

function quarry(b:PaintedBatch) {
  // Anchor the exposed service rail and transverse ribs to the two boom chords.
  b.limb([-9,35,4],[41,71,4],.74,ochre,'box');
  for(let i=0;i<=7;i++){
    const x=50*i/7,y=36*i/7;
    b.limb([x-9,y+34,-4],[x-9,y+34,4],1.18,steel,'box');
    b.limb([x-5,y+28,-4],[x-5,y+28,4],1.42,slate,'box');
    if(i%2===0) b.limb([x-5,y+28,4.5],[x-9,y+34,4.5],1.68,ochre,'box');
  }
  b.add('box',steel,-5,26.6,8.4,41,1,1);
  b.add('box',ash,11,33.8,0,14,1,13);
  for(const x of [6,10,14]) b.add('box',slate,x,30,6.3,.72,6,.8);
  for(let i=0;i<4;i++) b.add('box',slate,-27+i*2.3,29.3,8.55,1.4,3.8,.7);
  for(const [x,y] of [[0,54],[45,64],[44,32]]){
    b.add('round',slate,x,y,5.6,4.5,1.4,4.5,0,Math.PI/2);
    b.add('round',ash,x,y,6.5,2.2,1,2.2,0,Math.PI/2);
  }
  for(const s of sides){
    b.limb([44,32,4*s],[44,32,0],1.7,steel);
    b.limb([44,31,0],[44+s*4,26,0],1.7,ochre,'box');
    b.add('box',slate,44+s*2.5,25,0,5,2.8,9,0,0,.54*s);
  }
  gantry(b,-48,33,16,13);
  for(const x of [-15,-5,5,15]){
    b.add('box',steel,x,2,14.5,2,5,1);
    b.add('box',ochre,x,3.3,15,2.2,1.1,.5);
  }
  for(const x of [-43,-25,24,32]){
    b.add('box',ash,x,2,13,5,6,6);
    b.add('box',steel,x,9,13,2.3,13,3);
    for(const s of sides) b.limb([x,10,13],[x+s*4,15,13],1,slate,'box');
  }
  for(const x of [-44,-34]){
    b.add('round',ash,x,20,5,9,20,9);
    b.add('round',slate,x,28,5,9.3,2,9.3);
    b.add('round',ochre,x,26,5,9.3,1,9.3);
    b.add('trunk',steel,x,31,5,9,2,9);
    b.add('spire',steel,x,7,5,9,7,9,0,0,Math.PI);
    for(const dx of [-3,3]) b.add('box',slate,x+dx,5,5,1.4,11,6);
  }
  for(const [x,y,tint] of [[27,2.4,slate],[39,2.4,steel],[31,7.3,0xb56d43]]){
    b.add('box',tint,x,y,24,11.8,4.8,6);
    for(const dx of [-5,5]) b.add('box',ash,x+dx,y,27,.6,4.8,.6);
  }
}

export function southDetails(batch:PaintedBatch,id:RegionId):void {
  if(id==='whitecove') harbour(batch);
  if(id==='singularity') singularity(batch);
  if(id==='quarry04') quarry(batch);
}
