import type { PaintedBatch } from '../recovery/world/PaintedBatch';
import type { RegionId } from '../world/WorldRegistry';

const steel = 0x566674, ink = 0x344450, stone = 0xa7b4b8, white = 0xd9ddd7;
const glass = 0x597d91, ice = 0x8ecbd7, signal = 0xf5b82e, lamp = 0xffda91;
const sides = [-1,1];

// The six spans of the jetty and the freight gallery share the same open web.
function truss(b: PaintedBatch, x: number, y: number, z: number,
               width: number, rise: number, bays: number, beam: number) {
  for (const h of [y,y+rise]) b.add('box',steel,x,h,z,width,beam,beam);
  for (let i=0;i<bays;i++) {
    const u=x-width/2+width*i/bays;
    b.limb([u,y+rise*(i%2),z],[u+width/bays,y+rise*(1-i%2),z],beam,ink,'box');
  }
}

function frostlake(b: PaintedBatch) {
  // Weatherproof lantern cage on the existing observation tower.
  for (const y of [7,22.7,31.7,36.5,39.1]) {
    const d = y===7 ? 14 : y===39.1 ? 13 : 11.8;
    b.add('round',steel,0,y,0,d,.55,d);
  }
  for (let i=0;i<12;i++) {
    const a=i*Math.PI/6, x=Math.sin(a), z=Math.cos(a);
    b.add('box',ink,x*5.54,34.1,z*5.54,.31,5.6,.33,a);
    b.add('box',white,x*8.37,30,z*8.37,1.85,1.4,.32,a);
    b.limb([x*5,23,z*5],[x*8.12,28.8,z*8.12],.49,steel,'box');
  }
  b.add('round',ink,0,40,0,6,2.1,6);
  b.add('round',signal,0,40.9,0,6.16,.47,6.16);
  b.add('round',steel,0,47,0,1.35,12.8,1.35);
  b.add('round',lamp,0,53.3,0,1.5,1.1,1.5);
  b.add('box',stone,0,.74,8.25,9,1.94,4.5);
  b.add('box',white,0,3.48,7.12,4.65,3.54,1.34);
  b.add('box',glass,0,3.27,7.89,4,3.14,.32);
  b.add('box',ink,0,3.27,8.09,.26,3.14,.14);
  b.add('box',steel,0,5.29,8.04,7.81,.46,4.53);
  b.add('box',signal,0,5.45,10.38,3.72,.35,.21);
  for (const s of sides) {
    b.add('box',white,s*3.5,3.4,9.89,.28,3.74,.28);
    b.add('box',ink,s*2.9,15.3,3.5,.73,16.6,.8);
    b.add('box',signal,s*2.9,19,3.96,.42,5.4,.22);
    // Survey rooms either side of the central pier.
    const x=s*29;
    for (let i=-2;i<=2;i++) b.add('box',ink,x+i*2.6,5,-1.1,.28,2.35,.42);
    b.add('box',white,x,6.4,-1.1,14.3,.45,.9);
    b.add('box',ink,x,9.4,-6,7,1.6,6);
    b.add('box',white,x,10.25,-6,7.6,.4,6.5);
    b.add('box',steel,x+1,12,-6,.32,4,.32);
    b.add('box',steel,17*s,4,2.91,21,.18,.22);
    for (let i=0;i<6;i++) b.add('box',steel,(8+3.8*i)*s,3.56,2.91,.17,1,.2);
  }

  // A cantilevered landing and a short service hut at the far end.
  b.add('box',stone,-17,1.4,8,5,2.8,13);
  b.add('box',steel,-65,1.62,10,9,3.3,17);
  b.add('box',white,-65,5.2,9,8.8,4.1,8);
  b.add('box',glass,-65,6,9,9,1.6,8.3);
  b.add('box',ink,-65,7.45,9,10,.7,9.5);
  b.add('box',signal,-65,7.58,13.82,6,.4,.26);
  for (let i=0;i<6;i++) {
    const x=-61+8*i;
    b.add('box',stone,x,1,15,1.55,4,4.1);
    b.add('box',ink,x,3.4,15,1.1,2.5,1.1);
    b.add('box',signal,x,4.61,15,1.18,.5,1.18);
    b.add('box',white,x+4,2.85,15,7.86,.38,3.6);
    truss(b,x+4,1.46,16.65,7.8,1.2,4,.23);
    b.add('box',steel,x+4,4,16.6,7.6,.12,.13);
    for (const dx of [.45,4,7.55]) b.add('box',steel,x+dx,3.5,16.6,.13,1,.13);
  }
  // The water plane is at 0.15 m. Keep the centre of the reflection clear.
  for (const [x,z] of [[-52,34],[-36,26],[-30,45],[14,34],[22,18]]) {
    b.add('round',ink,x,.23,z,2.1,.58,2.1);
    b.add('trunk',0xb6523c,x,.81,z,1.75,.96,1.75);
    b.add('round',white,x,1.21,z,1.21,.3,1.21);
    b.add('round',steel,x,1.9,z,.2,1.3,.2);
    b.add('round',lamp,x,2.53,z,.55,.45,.55);
  }
}

function outpost(b: PaintedBatch) {
  // Recess the yellow trunk line between dark cable trays.
  for (const s of sides) {
    b.add('box',ink,s*2.17,51,8.3,1.25,31,1.2);
    b.add('box',steel,s*6.42,53,8.15,.78,29,.84);
    b.add('box',steel,8.14,53,s*6.42,.84,29,.78);
    for (const h of [39,66]) {
      b.add('box',ink,s*7.6,h,0,4.6,4,19.1);
      b.add('box',stone,s*7.6,h,9.65,3.3,2.7,.55);
    }
    b.add('box',ink,s*5.4,77.1,8.34,3.3,7,.84);
    b.add('box',signal,s*5.4,76.2,8.8,1.15,3,.4);
    b.add('box',ink,s*7.5,9.79,12.59,7.52,9.18,1.37);
    b.add('box',glass,s*7.5,9.27,13.33,6.52,7.58,.47);
    b.add('box',signal,s*7.5,13.56,13.39,6.52,.94,.53);
    for (const y of [27,30]) b.add('box',ink,s*8,y,10.61,3.69,1.52,.32);
    b.add('box',steel,s*5.4,84.4,4,.85,10,.86);
    b.add('box',white,s*5.4,87.3,4,1.63,6.55,1.6);
    for (const y of [84,89]) b.limb([0,y,3],[s*5.4,y,4],.44,steel,'box');
  }
  b.add('box',lamp,0,51,8.54,.88,29.5,.24);
  b.add('box',glass,0,77,8.33,7,3,.49);
  b.add('box',ice,0,76.1,8.6,7,.47,.24);
  for (const y of [85,90,94]) b.add('hex',ink,0,y,0,3,.97,3);
  b.add('round',signal,0,95,0,2.1,1.25,2.1);

  for (const s of sides) {
    const silo=s*29;
    for (const y of [3,16,23]) b.add('round',steel,silo,y,6,8.55,.85,8.55);
    b.add('round',ink,silo,23.8,6,6.8,1.6,6.8);
    for (const y of [6,10]) {
      b.limb([s*13,y,6],[silo,y,6],1.55,steel,'round');
      for (const x of [16,23]) b.add('round',signal,s*x,y,6,1.88,.8,1.88,0,0,Math.PI/2);
    }
    // The signal cable spans to a braced relay with a shallow hanging curve.
    const x=s*(s>0?67:88), h=s>0?30:23;
    for (const side of sides) {
      b.limb([x+4.4*side,0,12],[x+side,h,12],1.22,steel,'box');
      for (let i=0;i<4;i++) b.limb(
        [x+side*(4.4-.85*i),i*h/4,12],[x-side*(3.55-.85*i),(i+1)*h/4,12],.67,steel,'box');
    }
    b.add('box',ink,x,h,12,10,3.1,4);
    b.add('box',signal,x,h+1.7,12,11,1.25,4.2);
    b.add('box',white,x,h+5,12,3,6,3);
    b.add('box',ink,x,h+9,12,1,3,1);
    const end=x-s*4;
    for (const back of [0,1]) {
      const at=(t:number):[number,number,number]=>[
        8*s*(1-t)+end*t, 66*(1-t)+(h+2)*t-(61+back*9)*t*(1-t), 6+6*t-back,
      ];
      for (let i=0;i<16;i++) b.limb(at(i/16),at((i+1)/16),back ? .43 : .64,back ? ink : signal,'hex');
    }
  }

  // Elevated siding on the downhill approach. Use one opaque batch for
  // guard beams, stock and sleepers, with broad unbroken window strips.
  for(let i=0;i<10;i++) {
    const x=-72-16*i, z=38;
    b.add('box',stone,x,4.6,z,2.9,12,3.1);
    b.add('box',steel,x,10.8,z,6.2,1.1,5.6);
    b.add('box',ink,x-8,12.2,z,16,1.8,5.4);
    b.add('box',white,x-8,13.4,z,16,.65,5.8);
    truss(b,x-8,10.2,z+2.2,16,2.1,5,.39);
  }
  for(let i=0;i<4;i++) {
    const x=-103-17*i;
    b.add('box',ink,x,14.3,38,15,1.4,3.4);
    b.add('box',white,x,16.84,38,16.65,4.2,4.1);
    b.add('box',glass,x,17.4,38,16.78,1.65,4.2);
    b.add('box',signal,x,15.71,38,16.8,.56,4.26);
    b.add('box',steel,x-3,19.21,38,6,.62,3.1);
    for(const dx of [-6,-3,0,3,6]) b.add('box',white,x+dx,17.45,40.18,.35,1.9,.16);
  }

  // Freight gallery connects to the left transfer hall, leaving the lower
  // third of the main mast open for the large switchgear sockets.
  b.add('box',ink,-45,14.4,-4,73,1.5,6);
  truss(b,-45,9.5,-.9,72,4.2,22,.85);
  for (const x of [-72,-52,-36]) {
    b.add('box',stone,x,5,-4,3.6,11,5);
    b.add('box',steel,x,9.6,-4,6,1.4,6);
  }
  b.add('box',signal,-45,15.65,-2,73,.48,1.3);
  for (const [x,z,w,h] of [[-82,-6,22,17],[-58,-21,31,10],[46,-5,23,14],[74,-19,27,8]]) {
    b.add('box',stone,x,h/2-.7,z,w,h+1.4,15);
    b.add('box',glass,x,h-3,z,w+.32,3.45,15.4);
    b.add('box',ink,x,h,z,w+1.1,1.65,16.2);
    b.add('box',white,x,h+1.2,z,w+1.8,.96,17);
    b.add('box',steel,x+4,h+3,z,8,3.8,7);
    for (let i=-2;i<=2;i++) b.add('box',white,x+w*i*.2,h-3,z+7.73,.68,4,.73);
  }
}

const walnut=0x694538, red=0x974d35, lintel=0xb58962;

function maplevale(b: PaintedBatch) {
  // Radial spars, sail seams and the iron hub follow the original mill.
  for (let i=0;i<4;i++) {
    const a=.62+i*Math.PI/2, c=Math.cos(a), s=Math.sin(a);
    b.add('box',walnut,9*c,26+9*s,10.72,18,.47,.39,0,0,a);
    for (const r of [5,10,15]) b.add('box',lintel,r*c,26+r*s,10.66,.24,3.31,.2,0,0,a);
    b.add('box',red,9.5*c-1.5*s,26+9.5*s+1.5*c,10.64,15.7,.37,.25,0,0,a);
  }
  b.add('round',ink,0,26,10.94,4,1.44,4,0,Math.PI/2);
  b.add('round',signal,0,26,11.74,2.4,.65,2.4,0,Math.PI/2);
  b.add('round',walnut,0,25.4,0,16.4,1.1,16.4);
  b.add('round',walnut,0,21.6,0,13.8,.45,13.8);
  b.add('round',walnut,0,10.1,0,14.6,.65,14.6);
  for (let i=-3;i<=3;i++) {
    const a=i*Math.PI/6;
    if (i%2===0) {
      b.add('box',walnut,6.36*Math.sin(a),13.25,6.36*Math.cos(a),2.1,3.26,.86,a);
      b.add('box',lamp,6.8*Math.sin(a),13.25,6.8*Math.cos(a),1.56,2.66,.25,a);
      b.add('box',walnut,6.98*Math.sin(a),13.65,6.98*Math.cos(a),1.76,.24,.15,a);
    }
    b.add('box',walnut,6.48*Math.sin(a),20,6.48*Math.cos(a),.35,3,.4,a);
    b.add('box',walnut,8.72*Math.sin(a),18.5,8.72*Math.cos(a),.28,1.6,.27,a);
    const next=a+Math.PI/6;
    b.limb([8.72*Math.sin(a),19.2,8.72*Math.cos(a)],
      [8.72*Math.sin(next),19.2,8.72*Math.cos(next)],.21,walnut,'box');
  }
  b.add('box',walnut,0,3.6,7.85,5.5,7.3,1.1);
  b.add('box',ink,0,2.86,8.48,3.92,5.72,.44);
  b.add('box',lamp,0,5.95,8.54,3.99,.88,.44);
  b.add('box',red,0,6.9,8.49,7,.53,4,0,.19);

  // Timber gable frames and short porches on the two survey barns.
  for (const s of sides) {
    const x=21*s, z=7*s;
    b.add('box',walnut,x,12.61,z,.8,.92,25.3);
    b.add('box',walnut,x,7.58,z+11.4,17,.68,.94);
    b.add('box',red,x,3.31,z+12.65,12,.57,4,0,.19);
    b.add('box',ink,x+6,14.98,z+5,3,.77,3);
    b.add('box',stone,x,1.06,z+12.4,12,1,4.9);
    for (const side of sides) {
      b.add('box',walnut,x+4.5*side,10,z+12.64,11,.45,.42,0,0,-.46*side);
      b.add('box',walnut,x+side*5.4,1.65,z+14,.4,3.3,.4);
      b.add('box',walnut,x+side*7.5,4,z+11.04,.74,8,.84);
      b.add('box',walnut,x+side*8.76,8.03,z,.55,.69,25.2);
      b.add('box',walnut,x+side*3.08,4,z+11.58,.45,8,.46);
      b.add('box',lamp,x+side*1.5,5,z+11.57,2.65,1.83,.16);
    }
    for (let i=-2;i<=2;i++) {
      b.add('box',walnut,x+i*2,5,z+11.68,.21,2.12,.24);
      b.add('box',walnut,x-8.04,5,z+i*4,.29,3.62,3.2);
      b.add('box',lamp,x-8.21,5,z+i*4,.2,2.98,2.58);
      b.add('box',walnut,x-8.33,5,z+i*4,.18,3.16,.22);
    }
  }

  // Raised grain beds, leaving a lane to the mill between the terraces.
  for (const [x,z,rows,depth,level] of [[-37,19,10,24,1.8],[-14,19,8,18,1.25],[13,31,11,15,.8],
                                       [-31,39,12,11,.66],[-12,36,6,10,.5]]) {
    const w=rows*1.8;
    b.add('box',stone,x,level/2-.17,z,w+1,level+.34,depth+1);
    b.add('box',0x846749,x,level,z,w,.3,depth);
    for (let i=0;i<rows;i++) {
      const u=x+(i-(rows-1)/2)*1.8;
      const h=.9+.12*Math.sin(i*2+z);
      b.add('box',0xb8873d,u,level+h*.45,z,1.39,h*.9,depth-.1);
      // Broad heads of grain break up the row without a mesh for each stalk.
      for (let j=-1;j<=1;j++) {
        const sway=Math.sin(2.7*i+4*j+z);
        b.add('rock',i%3===1 ? 0xe9b849 : 0xeac262,u+.1*sway,level+h,z+j*depth/3,
          2.2,1.04+.2*sway,depth*.54,0,.02,.13*sway);
      }
      b.add('rock',0xdba94a,u+.18*Math.sin(i),level+h,z+depth*.47,1.18,1.22,depth*.13);
    }
    for (const side of sides) {
      b.add('box',0x87928a,x+side*(w*.5+.24),level,z,.5,.54,depth+.92);
      b.add('box',stone,x+side*w*.5,level*.5,z+depth*.5,.9,level+1.05,.91);
    }
    b.add('box',0xbcc2b2,x,level,z+depth*.5,w+.93,.37,.62);
  }
}

/** Static inserts for the close portrait of each northern landmark. */
export function northDetails(batch: PaintedBatch, id: RegionId): void {
  if (id==='frostlake') frostlake(batch);
  if (id==='outpost07') outpost(batch);
  if (id==='maplevale') maplevale(batch);
}
