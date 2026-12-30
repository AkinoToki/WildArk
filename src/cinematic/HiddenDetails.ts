import { LatheGeometry, TorusGeometry, Vector2 } from 'three';
import type { PaintedBatch } from '../recovery/world/PaintedBatch';

const shell=0xd9dcd3, slate=0x405461, iron=0x243544, glass=0x447b94;
const signal=0xeaa53c, amber=0xffda85, ice=0x8fe5ea;
const sides=[-1,1], tau=2*Math.PI;

// Broken research hull. The exposed cross-section carries a pale stone
// inscription: a four-pointed star threaded through an unbroken loop.
function skyStation(b:PaintedBatch) {
  b.add('box',iron,-1,11,-1,33,5,17);
  b.add('box',slate,-1,8,-1,27,2.5,14);
  b.add('box',shell,-1,14.1,-1,34,1.5,19);
  b.add('box',slate,-1,14.9,-1,33,.26,18);
  for(const s of sides) {
    const x=s*12;
    b.add('box',shell,x,11,-1,9,4.3,18.4,0,0,s*.09);
    b.add('box',iron,x,11.6,8.22,8,1.8,.5);
    b.add('box',ice,x,11.6,8.5,6.9,.26,.22);
    for(const dx of [-2.8,0,2.8]) b.add('box',slate,x+dx,11.4,8.65,.33,2.3,.46);
    b.add('box',signal,x-s*3.5,12,8.45,1.1,5,.74);
    for(const z of [-5,4]) {
      b.add('hex',iron,x,7,z,7,4.2,7);
      b.add('hex',shell,x,7.4,z,7.4,1.3,7.4);
      b.add('hex',ice,x,5,z,6.8,.8,6.8);
      b.add('trunk',slate,x,4.25,z,6,1.1,6,0,0,Math.PI);
      b.add('hex',ice,x,3.55,z,3.5,.6,3.5);
      b.limb([x,6,z],[s*17,11,z],1.5,slate,'box');
    }
    for(let i=0;i<4;i++) {
      const z=i*3.8-6;
      b.limb([s*15,12,z],[s*(18+i%3),12-i*.9,z+.5],.8,i%2?shell:iron,'box');
    }
    for(let i=0;i<7;i++) b.add('box',iron,s*(3+i*2.2),15.6,7.95,.13,1.25,.13);
    b.add('box',shell,s*9.6,16.2,7.95,13.5,.13,.13);
  }

  // Broken-off panels, a torn underside and a few rocks caught in the field.
  b.add('box',shell,20.3,10,1,4,3.4,15,.14,0,-.43);
  b.add('box',slate,20.5,10.5,1,4.3,.47,15.5,.14,0,-.43);
  for(const z of [-4,0,4]) {
    b.add('box',iron,20,8.8,z+1,4.7,.72,1.45,.14,0,-.43);
    b.limb([15,11,z],[22,8,z+1],.53,slate,'box');
  }
  // Torn port wing. Gaps between its spars show the sky through the metal.
  for(const z of [-4,3]) {
    b.limb([-15,12,z],[-27,17,z-1],.9,shell,'box');
    b.limb([-15,9,z],[-26,16,z-1],.8,iron,'box');
    for(let i=0;i<4;i++) {
      const x=-16-2.5*i;
      b.limb([x,12.4+i,z],[x-1.7,10.5+1.55*i,z-.5],.39,slate,'box');
    }
  }
  b.add('box',signal,-24.5,15.8,-1,.85,.93,8.8,0,0,-.47);
  b.add('box',slate,-26,17.45,-4,4,.4,3,.03,0,-.48);
  b.add('box',shell,-19,12,-.5,3.6,.66,9,0,.05,-.55);
  for(const [x,z,length] of [[-16,5,8],[-14.7,5,6],[17,1,7],[8,2,6]]) {
    b.limb([x,10,z],[x-.4,8,z+1],.17,iron,'hex');
    b.limb([x-.4,8,z+1],[x+.34,10-length,z+2],.13,iron,'hex');
    b.add('box',signal,x+.34,10-length,z+2,.28,.49,.28);
  }
  for(let i=0;i<13;i++) {
    const x=i*1.22-7.3, h=2.7+3.2*Math.sin(i*.67)**2;
    b.add('rock',i%2?slate:0x74808a,x,8.3,4+Math.sin(i*2),3,h*1.6,6,i*.4,.12,x*.05);
  }
  for(const [x,y,z,size] of [[-24,10,-4,3],[-21,7,1,1.5],[-27,13,-9,1],[-18,4,7,.7],
    [19,5,4,2],[26,9,-3,2.4],[28,12,0,1],[24,6,0,.6],[6,2,1,1.2],[-4,1,2,.9]]) {
    b.add('rock',slate,x,y,z,size,size*1.4,size*.85,.24*x,.3,.55);
  }
  b.add('box',0x959fa3,0,11,8.3,10,8.2,2,.04,0,-.08);
  for(const s of sides) {
    b.add('box',shell,s*5.1,11.3,8.7,.6,7.4,1.3,0,0,-.08);
    b.add('box',iron,s*5.7,10.3,8.3,.55,6.5,.7,0,0,-.08);
    for(const y of [8,13]) b.add('box',signal,s*5.4,y,9.4,1,.35,.45);
    for(let i=0;i<6;i++) b.add('box',slate,s*(11.5+i*.68),13.34,8.56,.39,.62,.33);
    b.add('box',iron,s*12,9.5,8.31,6,.28,.3);
    for(const dx of [-2,2]) b.add('box',amber,s*12+dx,9.5,8.54,.72,.31,.23);
  }
  b.add('box',iron,0,11.3,9.55,6.9,6.9,.64,0,0,Math.PI/4);
  for(const s of sides) for(const t of sides) {
    b.limb([0,11.3+3.8*s,10],[t*.74,11.3+s*.84,10],.25,shell,'box');
    b.limb([t*.74,11.3+s*.84,10],[t*3.8,11.3,10],.25,shell,'box');
  }
  const loop=(a:number)=>[2.75*Math.sin(a),11.3+.92*Math.sin(2*a),10.21] as const;
  for(let i=0;i<32;i++) b.limb(loop(i*tau/32),loop((i+1)*tau/32),.22,ice,'hex');
  b.add('bud',0xb3aeff,0,11.3,10.42,.94,1.7,.84);

  // Windward glazed watch room with a mast, aerials and guy wires.
  b.add('box',slate,-7,18,-2,9,7,9);
  b.add('box',shell,-7,20,-2,13,1.5,11);
  b.add('box',glass,-7,22,-2,12,3.5,10);
  b.add('box',shell,-7,24,-2,14,1.4,12);
  b.add('box',slate,-7,24.8,-2,12,.45,10);
  for(let i=0;i<6;i++) b.add('box',iron,-12.9+2.36*i,22,3,.25,3,.46);
  for(const x of [-10,-4]) {
    b.add('box',shell,x,17.5,2.56,1,5,1);
    b.limb([x,18.5,2.9],[x,20,4.5],.34,slate,'box');
  }
  b.add('box',iron,-7,17.6,2.67,3.2,4,.43);
  b.add('box',amber,-7,18.8,2.92,2.7,.32,.25);
  b.add('box',slate,-11,20,4.2,6,.36,.48);
  b.add('box',iron,-3,24,4.1,4,.46,.44);
  b.add('box',shell,-4,25.55,-5,3.8,1.4,4.2);
  b.add('spire',slate,-4,28,-5,.34,4.3,.34);
  b.add('box',0xde5131,-2.8,29.34,-5.15,2.6,.87,.28,.12,0,-.17);
  b.add('box',signal,-12,23.9,4.1,2.5,1.6,.35);
  b.add('hex',iron,-9,26,-3,2.9,3,2.9);
  b.add('round',signal,-9,28.7,-3,.68,5.2,.68);
  b.add('spire',slate,-9,32,-3,.48,3,.48);
  b.add('round',amber,-9,33.5,-3,.42,.7,.42);
  for(const s of sides) {
    b.limb([-9,30,-3],[-9+s*4,25,1],.1,slate,'hex');
    b.add('box',slate,-9,27+s*.95,-3,5.4,.28,.4);
    b.add('round',slate,-9+s*2.54,27,-3,.2,3,.2);
  }

  // A shallow two-sided dish, tilted toward the open sky.
  const dish=new LatheGeometry([[0,-.14],[.25,-.085],[.5,.07],[.5,.115],[.25,-.03],[0,-.08]]
    .map(([r,y])=>new Vector2(r,y)),24);
  b.add('box',shell,8,16.5,-2,11,3,8);
  b.add('box',iron,8,16.8,2,8,1.15,.3);
  for(let i=0;i<6;i++) b.add('box',i===5?amber:glass,5+i*1.2,16.8,2.17,.94,.77,.2);
  b.add('hex',slate,8,19,-2,4.4,2.7,4.4);
  b.add('round',signal,8,20,-2,3.1,.9,3.1);
  b.add(dish,shell,8,21.5,-2,12,12,12,0,.56,-.6);
  const focus=[10.3,24.55,.38] as const;
  for(const s of sides) b.limb([8+s*3.5,21.5-s*2,-2],focus,.2,slate,'hex');
  b.add('hex',iron,...focus,1,1.8,1,0,.56,-.6);
  b.add('box',signal,10.67,25.08,.79,.7,.6,.7,0,.56,-.6);
}

function excavator(b:PaintedBatch) {
  const rust=0xb66c31, steel=0x6b7981;
  for(const z of [-8,-2]) {
    b.add('box',iron,-23,2.3,z,17,4.6,4);
    for(const x of [-29,-25,-21,-17]) {
      b.add('round',steel,x,2,z+2,3,.5,3,0,Math.PI/2);
      b.add('round',iron,x,2,z+2.26,1.82,.45,1.82,0,Math.PI/2);
    }
    for(const y of [.3,3.8]) b.add('box',slate,-23,y,z+2.12,17.5,.53,.44);
    for(const s of sides) {
      b.limb([-23+s*7,4,z],[-23+s*4,14,z],1.65,steel,'box');
      b.limb([-23-s*7,4,z],[-23+s*4,14,z],.72,rust,'box');
      b.limb([-23+s*8,15,z],[-21,32,z],1.25,s===1?signal:steel,'box');
    }
    b.limb([-21,32,z],[-40,16,z],.23,iron,'hex');
    for(const x of [-4,3]) b.limb([-21,32,z],[x,15,z],.24,iron,'hex');
    for(const y of [12,16]) b.limb([-23,y,z],[4,y-1,z],1.2,rust,'box');
    for(let i=0;i<9;i++) {
      const x=-23+i*3, y=12-i/9;
      b.limb([x,y+4*(i%2),z],[x+3,y+4*(1-i%2)-1/9,z],.55,steel,'box');
    }
  }
  b.add('box',rust,-29,14,-5,23,4.6,9);
  b.add('box',iron,-37,13.6,-5,9,9.5,10);
  b.add('box',signal,-37,16.7,-5,9.7,1.8,10.7);
  // Stencilled unit number on the counterweight.
  for(const x of [-40,-37.8]) b.add('box',shell,x,13,.2,.58,3.94,.38);
  for(const y of [11.1,14.9]) b.add('box',shell,-38.9,y,.2,2.7,.58,.38);
  b.add('box',shell,-34.2,13,.2,.64,4.3,.38);
  b.add('box',shell,-35,12.4,.2,3,.58,.38);
  b.limb([-36.35,12.4,.2],[-35.13,14.97,.2],.57,shell,'box');
  b.add('box',shell,-21,31.6,-5,4.7,2,8);
  b.add('box',signal,-21,32.8,-5,4.2,.73,7);
  b.add('box',0xb5b8af,-16,14.8,2,7,5,5);
  b.add('box',glass,-16,15.6,2.22,7.2,2.3,5.2);
  for(const x of [-19,-16,-13.1]) b.add('box',iron,x,15.63,4.89,.36,2.28,.42);
  b.add('box',iron,-16,16.99,2,7.8,.39,6.5);
  b.add('box',slate,-16,12.05,2,8,.57,7.2);
  b.add('box',signal,-16,13.46,5.48,8.2,.16,.21);
  for(const x of [-20,-17.3,-14.6,-12]) b.add('box',slate,x,12.77,5.48,.18,1.45,.21);
  for(const x of [-18,-15]) b.add('box',amber,x,13.3,4.6,1.2,.66,.28);

  // The idle bucket wheel is seen against the cool far wall of the shaft.
  const ring=new TorusGeometry(1,.06,6,36);
  const x=4,y=13.8,z=1;
  for(const s of sides) {
    b.add(ring,s===1?0xb48653:steel,x,y,z+s*1.8,11,11,11);
    b.add('round',iron,x,y,z+s*2.4,5,2,5,0,Math.PI/2);
  }
  for(let i=0;i<12;i++) {
    const a=tau*i/12, c=Math.cos(a), s=Math.sin(a);
    b.limb([x,y,z+1.8],[x+11*c,y+11*s,z+1.8],.9,steel,'box');
    b.limb([x+4*c,y+4*s,z+1.8],[x+11*Math.cos(a+.52),y+11*Math.sin(a+.52),z+1.8],.4,iron,'box');
    b.add('box',iron,x+11.9*c,y+11.9*s,z,2.9,3.45,5.7,0,0,a+.3);
    b.add('box',slate,x+12.2*c,y+12.2*s,z+2.96,2.1,3.25,.28,0,0,a+.3);
    b.add('box',rust,x+13*c,y+13*s,z,.79,3.8,6.5,0,0,a+.3);
    b.add('box',signal,x+13.46*c,y+13.46*s,z,.25,3.9,6.8,0,0,a+.3);
    b.add('box',iron,x+11.69*c,y+11.69*s,z+3.14,1.12,1.96,.3,0,0,a+.3);
    b.add('hex',steel,x+9.5*c,y+9.5*s,z+2.45,.81,.52,.81,0,Math.PI/2);
  }
  b.add('round',rust,x,y,z+3.5,4,.65,4,0,Math.PI/2);
  b.add('hex',iron,x,y,z+4.1,2.6,.65,2.6,0,Math.PI/2);
  b.add('hex',steel,x,y,z+4.58,1.57,.48,1.57,0,Math.PI/2);
}

function mineHall(b:PaintedBatch) {
  const basalt=0x1d2c39, rock=0x364953, steel=0x657781;
  // Leave a recessed trench behind the level machine bed so it never
  // covers the lookout's thin floor plates or the contact shadows.
  b.add('box',basalt,0,-2,-38,244,4,144);
  b.add('box',basalt,0,-6,72,244,6,80);
  b.add('box',basalt,0,73,0,244,6,220);
  for(const s of sides) {
    b.add('box',basalt,120*s,35,0,5,72,220);
    b.add('box',basalt,0,35,106*s,244,72,7);
  }
  for(let i=0;i<14;i++) {
    const x=-113+i*17, z=-82+11*Math.sin(i*2.2);
    b.add('rock',rock,x,26,z,48,112,46,i*.65,.25,Math.sin(i)*.23);
    b.add('rock',0x567484,x,5,z+13,41,45,34,i,.18,.28);
    b.add('rock',basalt,x,66,z+8,44,42,69,i*.3);
  }
  for(const s of sides) for(let i=0;i<9;i++) {
    const z=-74+19*i;
    b.add('rock',rock,s*103,24,z,49,125,57,i*.36);
    b.add('rock',basalt,s*68,70,z,126,34,64,i*.36);
  }

  // Two elevated galleries frame the travelling crane and stagger the depth.
  for(const [z,y] of [[-54,22],[-21,34]]) {
    b.add('box',iron,0,y,z,232,1.7,8);
    b.add('box',steel,0,y-5,z,232,1,6);
    b.add('box',signal,0,y+.87,z+3.9,232,.22,.33);
    b.add('box',slate,0,y+2.35,z+3.9,232,.21,.3);
    for(let i=0;i<24;i++) {
      const x=i*7-84;
      b.limb([x,y-5,z+2.6],[x+7,y,z+2.6],.7,steel,'box');
      b.add('box',slate,x,y-2,z+2.6,.68,6,.7);
      b.add('box',slate,x,y+1.5,z+3.9,.22,1.7,.24);
      if(i%2===0) b.add('box',amber,x,y-.2,z+4.26,2.5,.62,.5);
    }
    for(const x of [-67,-32,20,52,78]) {
      b.add('box',slate,x,y/2-2,z,5,y-3,8);
      b.add('box',steel,x,y-6,z,8,3,9);
      b.add('box',signal,x,y-8,z,5.5,.85,8.4);
    }
  }
  for(const x of [-64,-43,23,48]) {
    b.add('box',iron,x,30,-38,8,60,9);
    for(const k of [-2,2]) b.add('box',steel,x+k,30,-33,1.6,60,2);
    for(let i=0;i<6;i++) {
      b.add('box',slate,x,5+i*9,-38,9,2,12);
      b.add('box',amber,x,5+i*9,-31.9,4,.54,.34);
    }
  }
  b.add('box',signal,27,28.4,-15.5,12,5.4,7);
  b.add('box',iron,27,30.5,-16,13,1.5,9);
  b.add('box',slate,30,27.2,-11.5,5.5,4,3);
  b.add('box',glass,30,27.8,-10,4,1.75,.45);
  for(const x of [23,27]) {
    b.add('box',amber,x,26.6,-11.8,1.25,.55,.48);
    for(const dx of [-.4,.4]) b.limb([x+dx,26,-14],[x+dx,17,-14],.17,iron,'hex');
  }
  b.add('box',signal,25,17,-14,6,1.8,3.3);
  for(const s of sides) b.limb([25+s*2,16,-14],[25+s*4,13,-14],.49,steel,'box');
  b.add('box',iron,25,12.2,-14,9,3.2,5);
  b.add('box',signal,25,13.7,-14,9.35,.66,5.4);

  for(const z of [13,18]) {
    b.add('box',iron,-5,.16,z,144,.37,.82);
    b.add('box',steel,-5,.42,z,144,.23,.51);
  }
  for(let i=0;i<24;i++) b.add('box',slate,-54+i*4,.07,15.5,1.6,.23,8);
  for(const x of [-36,-20,-4,12]) {
    b.add('box',iron,x,1.27,9,.66,2.54,.66);
    b.add('box',amber,x,2.25,9,.79,.72,.79);
    b.add('box',slate,x,2.72,9,1.13,.21,1.13);
  }

  excavator(b);
  // Low facets catch blue skylight at the ore seams. Keep the centre clear.
  for(const [x,z,h] of [[-66,-18,18],[-55,0,9],[-47,15,7],[-38,21,4],[-31,-32,13],
    [15,-40,12],[39,-18,11],[27,2,7],[22,18,5],[9,21,3]]) {
    b.add('rock',rock,x,0,z,h*1.8,h*1.3,h*1.5,.66);
    for(const s of [-1,0,1]) {
      const tint=s===0?0x64cbea:s===1?0x4c88a8:0x369ac3;
      b.add('bud',tint,x+s*h*.32,h*.72,z+.7*s,h*.4,h*(s===0?1.8:1.16),h*.42,.4,0,-s*.39+.13);
    }
    b.add('rock',basalt,x-h*.15,h*.12,z+h*.47,h*1.54,h*.71,h*.85,.47);
  }
}

/** Scenic geometry only. The camera, foreground, lighting and material are
 * shared with the seven surface vistas and owned by the showcase. */
export function hiddenDetails(batch:PaintedBatch,id:'skyPlus'|'deepMine04'):void {
  if(id==='skyPlus') skyStation(batch);
  else mineHall(batch);
}
