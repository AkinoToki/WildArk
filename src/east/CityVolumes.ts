import * as T from 'three';
import { urbanPass } from './CityPass';

// A single box prototype, even for the leaning sections. Coordinates in a
// section run along the wall, upwards from the hinge and into the building.
export class CityVolumes {
  readonly matrices:T.Matrix4[]=[];
  readonly parcels:number[]=[];
  // Styles 0–2 select glazing, 3 concrete, 4 steel, 5 beacons, 6 hanging growth.
  section(x:number,y:number,z:number,heading:number,lean:number,seed:number,layer:number,roof:number) {
    const frame=new T.Matrix4().makeRotationFromEuler(new T.Euler(0,heading,lean,'YXZ')).setPosition(x,y,z);
    return (u:number,base:number,v:number,w:number,top:number,d:number,style:number,tilt=0)=>{
      const local=new T.Matrix4().makeRotationZ(tilt).scale(new T.Vector3(w,top-base,d));
      local.setPosition(u,(top+base)/2,v);
      this.matrices.push(local.premultiply(frame));
      this.parcels.push(seed,style,layer,roof);
    };
  }
}

// First read the silhouettes. Leave a valley between the broken end of
// the rail terminal and its counterpart. The raised link never crosses
// the playable edge. The smaller blocks from CityLots recede behind them.
const lean={terminal:.337,west:-.046,north:-.14,south:.048};
export function bayMasses(city:CityVolumes) {
  // The terminal has sheared through its transfer floor. Keep the lift
  // shaft standing, with the office stack hinged down over a real void.
  const block=city.section(235,0,75,-.19,lean.terminal,.27,0,82);
  block(13,-19,0,14,81,24,0);
  block(15,-19,-12,4,91,4,3);
  block(6,-19,6,6,86,13,3);
  block(-7,-19,0,26,21,23,1);
  block(-2,20,0,17,26.5,22,1);
  block(3,25.8,0,7,31.3,20,3);
  block(-9,22,1,23,26,18,1,.43);
  // The inland wall survives. The seaward corner has lost the ends of
  // several floors, exposing two stepped returns behind the broken slabs.
  block(-4,44,-4,22,75,15,0);
  block(-2.25,44,7.5,18.5,75,8,0);
  block(-13.25,69,7.5,3.5,75,8,0);
  block(-12.3,65,6,1.6,69,5,0);
  block(-13.65,60,7.5,4.3,62.6,8,0);
  block(-13.25,44,6,3.5,60,5,0);
  block(-16.8,45,-3,5,57,13,2);
  block(-16.9,52.2,7,5.2,57,7,2);
  block(-16.2,45,6.5,3.8,49,6,2);
  block(-5,73,4,7,80,13,1);
  block(-8,41,0,31,45,22,0,.14);
  block(-15,37.5,0,23,41.4,16,2,.19);
  block(-19,35.9,-3,12,37.3,10,4,.28);
  // The west wing lost an entire strip of housing above the tram line.
  // The vehicle deck still spans several bays past the surviving rooms.
  const west=city.section(143,0,86,.16,lean.west,.75,0,73);
  west(-6,-19,0,17,66,23,1);
  west(0,-19,8,11,75,9,3);
  west(6,-19,0,9,49,19,0);
  west(4,48,0,5,57,19,0);
  west(8,44,-2,8,47,15,1,-.66);
  west(-10,62,-2,8,69,15,2);
  west(15,-19,1,11,23,18,0);
  west(12,22,1,5,29,16,3);
  west(15,34,0,14,39,18,2);
  west(13,37,2,9,45,12,1,-.33);
  west(11,45,4,4,51,7,3,-.27);
  west(23,30,0,24,34,10,2,-.31);
  west(24,27,0,23,28.2,11,3,-.31);
  // The eastward view is framed by a leaning curtain wall with its top
  // cut away, opposite the hollow remains of a stair and service tower.
  const north=city.section(218,0,-3,-Math.PI/2+.17,lean.north,.62,0,87);
  north(-8,-19,0,17,73,22,0);
  north(-12,71,-1,8,82,17,1);
  north(-6,68,2,9,75,17,1,-.62);
  north(1,-19,-5,7,62,11,3);
  north(7,-19,1,14,25,19,0);
  north(7,24,0,17,28.8,18,2,-.41);
  north(4,40,1,9,64,19,0);
  north(9,42,2,8,57,14,1);
  north(9,40,0,21,44,14,0,-.35);
  north(12,37,1,20,38.7,12,3,-.51);
  const south=city.section(228,0,43,-Math.PI/2-.12,lean.south,.85,0,67);
  // Leave the riser behind the open corner of the service tower.
  south(4.25,-19,0,10.5,67,24,2);
  south(11.25,-19,-2,3.5,67,20,2);
  south(11.25,48,10,3.5,67,4,2);
  south(11.25,-19,10,3.5,31,4,2);
  south(12.4,34.7,10.2,5.8,39.2,4.4,1);
  south(11,62,0,5,73,17,3);
  south(-3,-19,6,6,57,13,3);
  south(-7,-19,0,13,30,20,1);
  south(-11,26,0,16,30,14,0,.48);
  south(-5,44,0,11,53,19,2);
  south(-8,42,1,17,45,15,3,.18);
  if (urbanPass==='mass') return;
  detailTerminal(block,west,north,south);
}

type Section=ReturnType<CityVolumes['section']>;
// Draw in section space, including on the leaning cores. A snapped truss
// is defined by its two anchors, so its ends stay on the broken floors.
function tie(box:Section,u:number,h:number,to:number,y:number,v:number,t:number,d=t,kind=4) {
  const mid=(h+y)/2;
  box((u+to)/2,mid-t*.5,v,Math.hypot(to-u,y-h)+.035,mid+t*.5,d,kind,Math.atan2(y-h,to-u));
}
function cable(box:Section,x:number,h:number,to:number,y:number,v:number,sag:number,t:number,incline:number) {
  let u=x,top=h;
  for (let i=1;i<=8;i++) {
    // Project gravity into the local frame, keeping both anchors fixed.
    const f=i/8,drop=4*sag*f*(1-f);
    const a=x+(to-x)*f-drop*Math.sin(incline),b=h+(y-h)*f-drop*Math.cos(incline);
    tie(box,u,top,a,b,v,t);
    u=a;
    top=b;
  }
}

// A few deep cuts first, then thin surviving parapets. Keep the gaps
// open through the corner so the two sides separate as the camera turns.
function brokenCorners(block:Section,south:Section) {
  // Terminal upper storeys. A piece of the outer frame is hanging from
  // the roof, out of line with the short stump on the transfer floor.
  block(-14.4,73,8,6.6,73.53,8.1,3);
  block(-15.7,71.2,9.8,1.4,73.1,3.6,2);
  block(-13.9,68.65,9.1,4.9,69.23,6.3,3);
  tie(block,-15.8,69,-17.5,65.1,11.4,.41,.58,3);
  tie(block,-16.7,73.2,-17.6,70.5,10.8,.17);
  cable(block,-16.1,69,-11.35,69,11.35,4.75,.119,lean.terminal);
  tie(block,-13.6,69,-15.9,66.4,11.4,.18);
  tie(block,-11,65.4,-13.6,64.1,7.7,.51,3.7,3);
  tie(block,-11.1,62.3,-17.3,61.9,8,.39,8.3,3);
  tie(block,-16.1,62,-15.9,63.8,10.2,.24);
  tie(block,-16.6,61.8,-18,58.2,9.9,.17);
  // The lower bank of offices has slid outwards, leaving the floor
  // below open to the sky through its last bent window ribs.
  block(-19.1,56.42,7.3,4.9,57.11,7.4,3);
  block(-19.8,54.9,8.8,1.6,56.48,2.7,3);
  tie(block,-15,52.5,-23.4,51.4,7,.48,8.3,3);
  tie(block,-23,51.6,-24.5,51.9,10.8,.17);
  tie(block,-22.35,51.6,-23.3,49.4,10.5,.27);
  block(-21.15,51.66,8.7,1.63,53.34,3.03,3,.14);
  tie(block,-21.6,51.9,-20.1,48.7,10,.39,.62,3);
  tie(block,-18.9,52,-18.4,50.1,10,.22);
  tie(block,-20.3,52,-20.8,50,10,.17);
  tie(block,-16.2,49,-20,48.5,8.3,.42,5.1);
  tie(block,-18,46,-20.7,46.6,6,.37,7.4,3);
  tie(block,-20.4,46.4,-21.1,45,9.2,.21);

  // Lower lip. A snapped track with a cable loop still attached to
  // the sloping fascia, then just the short ends of the tension bars.
  tie(block,-19,43.24,-25.6,42.23,8.7,.53,5.6,3);
  tie(block,-24.8,42.4,-24,39.4,10,.28,.42);
  tie(block,-25.2,42.2,-28,41.5,10.3,.23,.48);
  tie(block,-26,42.1,-26.7,43.4,10.3,.2);
  tie(block,-25,39.5,-27.8,39,6.9,.47,3.6,3);
  tie(block,-24,37,-28.8,35.5,6.6,.25);
  tie(block,-25.5,37.1,-26,33.2,7,.18);
  cable(block,-24.5,42.4,-26.9,39.1,8.6,5.3,.135,lean.terminal);

  // Service tower. The maintenance walk folds away from the empty
  // corner. Its partial handrail and torn braces frame a strip of sky.
  south(13,49.25,10.9,4.2,49.84,4.8,3);
  tie(south,10,47.92,15.9,47.6,11,.41,5.7,3);
  tie(south,14.8,49.3,15.2,47.6,13,.26);
  tie(south,11,48,14.5,44.9,13.1,.31);
  tie(south,15.3,47.7,14.8,43.3,13.45,.18);
  tie(south,12.4,47.94,12,42.5,11.8,.24);
  tie(south,10,42.6,13.7,41.5,10.3,.44,5.4,3);
  south(13,38.94,10.9,7.9,39.53,5.8,3);
  for(const u of [12.2,14.6,16.2]) south(u,39.5,13.41,.14,40.65,.15,4);
  tie(south,12.2,40.6,16.4,40.6,13.41,.13);
  south(13.8,34.31,10.55,7,34.89,5.3,3);
  south(15,34.8,12.5,.53,39.22,.66,3);
  tie(south,16.7,34.5,12.8,30.5,11.5,.39,.66);
  tie(south,15.7,34.6,14.6,29.1,12.6,.22);
  tie(south,10,31,14,30.3,10.3,.52,5.1,3);
  south(13,25.8,11.4,3.6,26.14,3.7,4);
  tie(south,14.7,25.95,13,24.2,12.2,.22);
}

function detailTerminal(block:Section,west:Section,north:Section,south:Section) {
  // Facade piers run through intact bays and end at the failed joints.
  for (const u of [-14.6,-12,-7.4,-6.2,-1.6,3.1,6.4]) {
    block(u,44,-11.55,.46,75,1.27,3);
    block(u,-9,-11.54,.38,u<-10?21:26.5,.82,3);
  }
  for (const u of [-13.8,-9.7,-8.2,-3.5,1.1]) {
    west(u,-15,-11.7,.48,66,1.08,3);
    north(u-2,-14,11.25,.48,73,1.1,3);
    const pier=12+u*.8;
    if(pier<9.5) south(pier,-16,12.2,.4,67,.9,3);
    else {
      south(pier,-16,12.2,.4,31,.9,3);
      south(pier,47.6,12.2,.4,67,.9,3);
    }
  }
  for (let i=0;i<7;i++) {
    const y=7+10.6*i;
    north(-8,y,0,18.1,y+.48,23.2,3);
    if(i<6) south(6,y,0,15,y+.56,25.1,3);
    if(i<6) west(-6,y,0,18.1,y+.56,24.1,3);
    if(i<2) block(-7,y,0,27.1,y+.57,24.3,3);
    if(i>=4) block(-4,y,0,23,y+.64,24.1,3);
    if(i<5) west(6,y-.6,0,10,y,20.2,3);
  }
  brokenCorners(block,south);
  // Slipped floors and shear bars inside the large aperture.
  tie(block,-22,40.92,7,45,-.3,.68,23.4,3);
  tie(block,-24,37.5,-7,40.9,.2,.42,17.2);
  tie(block,-25,34.5,-9,37.48,-1,.52,16,3);
  tie(block,-18,44.6,-12,46,-5,.37,10,3);
  tie(block,-23,19,-9,25,0,.47,18,3);
  tie(block,-13,25,1,27,0,.44,21.2);
  tie(block,-9,28,1.5,31.4,2,.4,14.1,3);
  tie(block,-1,26.6,-.7,42,-7.5,.91,.66,3);
  tie(block,-5,27,-4,42.5,7,.65);
  tie(block,-6,27,-1,36,-6,.62);
  tie(block,-16.5,37.8,-14,30.4,-6,.46);
  tie(block,-12,22.8,-13,28.8,-6,.36);
  tie(block,-21,40.9,-17,46,1,.51);
  tie(block,-22,40.9,-22.5,44.1,-4,.54);
  cable(block,-19,38,-4,41,-7.4,8,.12,lean.terminal);
  cable(block,-18,38,-8,40,-6.9,6,.07,lean.terminal);
  for(let j=0;j<7;j++){
    tie(block,-24,35.9,-29+j*.5,33.3-j*.25,-6+j,.145);
    block(-14.7+j*1.2,74,-9,.33,76+(j%3)*2.4,.45,4,.04*j);
  }
  // The truss has sagged away from the tram deck. End ribs are twisted.
  tie(west,11,33.1,36,25,0,.48,11.8);
  tie(west,13,37.6,33,31.25,0,.34,11.3,3);
  tie(west,12,30.8,37,22.64,0,.64,12.1,3);
  tie(west,22,27.6,34,20.3,-4,.43,.73);
  tie(west,31,26,36,19.4,1,.47,.82);
  west(15,33.7,0,15,34.4,19,3);
  west(15,38.9,0,14.9,39.55,18.9,3);
  west(15,22.65,1,13,23.2,19.2,3);
  for (let i=0;i<6;i++){
    const u=21+2.55*i,y=30-(u-23)*.322;
    tie(west,u,y-2.4,u+.83,y,-5.47,.26);
    if(i!==4) tie(west,u,y,u+1.2,y+4.25,-5.1,.32,.38,3);
    tie(west,u,y-2.4,u+3.32,y-.9,-5.35,.13);
    if(i!==2) tie(west,8+i*1.46,46-i*1.2,8.13+i*1.58,53-i*1.8,2,.42);
  }
  tie(west,9,50,17,44,1,.58,13,3);
  tie(west,11,23,11,34,-6,.75,.82,3);
  tie(west,18,23,15.8,33.9,5,.35);
  tie(west,16,23,16.7,29.3,-7,.48);
  tie(west,6,55,15.8,48.2,4,.47,.77);
  cable(west,6,55,34,30,-4.13,7.8,.13,lean.west);
  cable(west,12,47,31,30,-3.6,6.9,.085,lean.west);
  cable(west,10,34,29,25,1,6.7,.12,lean.west);
  for(let i=0;i<5;i++) {
    tie(west,34,25,34.5+i*.59,19+i*.96,-3+.4*i,.15);
    west(-1+i*1.4,74,5,.31,76+i%3*3,.39,4);
  }
  // Secondary skyline from the street. Broken crown, tilted head beams,
  // upright service spines and a few widely spaced open trusses.
  tie(north,-2,73,-10,80,0,.42,20,3);
  tie(north,2,44,21,37,1,.58,15.4,3);
  tie(north,2,42,23,31,0,.5,14);
  tie(north,1,29,18,22,0,.71,20,3);
  tie(north,8,29,10,43,7,.48);
  tie(north,4,24,3.5,43,-6,.77,.9,3);
  tie(north,5,29,9,37,6,.44);
  tie(north,15,36,14,41,-4,.56);
  tie(north,6.6,40.6,20,32,4,.26);
  tie(south,-18,41,-1,44.4,0,.55,17,3);
  tie(south,-19,24,-5,31,0,.62,16,3);
  tie(south,-12,27,-9,41,7,.51,.56,3);
  tie(south,-14,42.26,-16,34,1,.42);
  tie(south,-12,26,-7,33,3,.45);
  cable(north,10,42,20,34,6,6.7,.1,lean.north);
  cable(south,-16,42,-5,43,6,4.4,.12,lean.south);
  for(let i=0;i<5;i++){
    north(3+i,64,4,.56,65+(i%3)*3,1,4,.1);
    south(4+i,65,3,.43,69+i,.67,4);
    north(4,42+i*4.2,1,10,42.45+i*4.2,20,3);
    south(-9-i*.68,39+i*.4,2,.37,43,3,4,.2+i*.1);
  }
  // Step the crown away from the core, leaving a serrated patch of
  // gutted offices above the intact parapet.
  tie(block,15,87,4,81,-6,.64,13,3);
  tie(block,12,83,-8,76,0,.77,19,3);
  tie(block,5,84,-8,76,-7,.35);
  tie(block,-9,76,-17,70,0,.61,20,3);
  tie(block,-13,72,-20,65,-3,.39,.93);
  tie(block,-17,70,-17,66,-3,.36);
  tie(block,-13,68,-17.7,71,-6,.36);
  tie(block,-15,58,-21,53.3,-4,.38,1.1);
  tie(block,-20,59,-19,53.9,-4,.28);
  tie(block,-20,59,-16,55,-4,.18);
  tie(block,15,88.3,8,82.8,-10,.32,.58);
  block(15,88,-12,1.7,93,2,4);
  block(15,92,-12,.32,98,.39,4);
  // Across the bay, echo the collapse with a shorter broken stair
  // and the last two uprights of its rooftop aerial.
  west(5.7,68.1,9.7,3.7,71.5,4.7,2);
  west(6.3,67.75,9.1,5.9,68.3,7.9,3);
  tie(west,4.9,71.9,9.4,71,10,.34,5.4,3);
  tie(west,8.6,71.2,9.3,67.9,11.7,.28);
  tie(west,8.8,67.9,5,64.1,11.9,.29);
  tie(west,4,74.4,6.2,79.2,10.8,.29);
  tie(west,5.1,76.8,9.2,75.2,10.8,.22);
  tie(west,5.1,58,9.1,56.6,8,.47,5.6,3);
  tie(west,8.1,57,10.3,54.1,10.3,.24);
  tie(west,18.3,39.3,20.6,42.6,7.8,.34);
  tie(west,21.9,39.1,23.7,38.7,8.1,.29,.38);
  tie(west,-1,69,8,60,-1,.65,14,3);
  tie(west,-10,67,6,62,3,.54,15,3);
  tie(north,8,64,13,55,1,.53,10,3);
  tie(north,4,66,10,62,0,.41,14);
  tie(north,-10,74,-.5,68,0,.59,18);
  tie(south,8,68,-1,62,-2,.62,16,3);
  tie(south,12,73,5,68,1,.65,18,3);
  tie(south,2,67,8.7,71,7,.38,.41);
  tie(south,6,65,5,71,7,.35);
  south(6,66.8,0,14.8,67.43,25,3);
  tie(south,-5,55,-11,49,1,.5,18,3);
  for(let j=0;j<5;j++){
    const u=-6+j*3.9;
    block(u,74,-8,.43,78+1.5*j+j%2,.49,4);
    west(1+j*.87,61.1+.45*(4-j),-4,.32,68+(j%2)*4-j*.69,.47,4,-.16);
    north(-13+j*2,69,6,.42,85-j*3+.5*(j%2),.53,4);
  }
  if (urbanPass!=='paint') return;
  // Curtains are rooted at actual ledges. Counter-rotate the long strands
  // against the lean and stagger the anchors on sloping concrete.
  const curtain=(put:Section,lean:number,ledges:number[][])=>{
    for(const [u,y,v,width,height] of ledges) {
      const mid=y-Math.cos(lean)*height/2;
      put(u-Math.sin(lean)*height/2,mid-height/2,v,width,mid+height/2,.68,6,-lean);
    }
  };
  curtain(block,lean.terminal,[
    [-16,73.4,12.21,4,6],[-15.4,62.1,12.32,5.6,5],
    [-20.5,51.97,11.3,5.4,5.7],[-20.1,46.5,9.84,4,7],
    [-22.85,42.3,11.71,5,6],[-25.5,39.1,8.92,3.8,6.5],
    [-9,50,-12.2,8,14],[-13.2,49.8,-12.3,6.5,8],[-16.9,45.6,-10.27,5,10],
    [-20,41.6,-12.17,6,12],[-14,42.3,-12.2,6,8],[-23.1,35.5,-9.12,5,11.2],
    [-17,36.5,-9.24,6,8],[-7.5,39,-8.27,6.5,9],[-8,26.7,-11.27,7,8.5],
    [2.4,60,-12.2,9,10.4],[7.8,41,-12.18,4,7],[-14.2,21,-11.7,8,12],
  ]);
  curtain(west,lean.west,[
    [7,68.3,13.2,4,7.5],[8,57,10.9,3,5.9],[20,39.5,9.64,5,6],
    [-7,50,-12.2,14,16],[4,39,-10.26,8,14],[7,28.2,-10.21,7,10],
    [15,39.5,-9.55,13,9],[19,34.15,-9.68,7,12],[18,23.3,-8.84,7,6.3],
    [24,34.1,-5.93,8,8],[31,31.9,-5.94,8,11],[34,24,-6.25,6,7],
    [24.5,27.4,-6.18,9,6.7],[-8,28.3,-12.22,13,12],
  ]);
  curtain(north,lean.north,[
    [-4,50,11.9,12,12],[-10,39.25,11.84,12.8,10],[-6,28.7,11.84,15,9.9],
    [4.9,42.6,11.2,9.5,12],[9,38.6,7.3,6,10],[13.3,40,8.97,7,13],
    [18,38,9,6,8.5],[12,24.6,10.8,8,11.7],
  ]);
  curtain(south,lean.south,[
    [14.5,47.8,13.99,3.8,6.2],[14,39.5,13.93,5.6,4.8],
    [15.2,34.8,13.4,4.6,9.1],[12.6,26,13.34,4.6,6.9],
    [7,50,12.83,14,13],[1,39.2,12.84,6,7.5],[8.4,28.8,12.8,10,12],
    [-4,44.3,9.8,9,10],[-13,42,8.58,8.5,12.4],[-7,30.1,10.3,12,11.7],
  ]);
}

// Each tall volume shares a single climbable wall with the street floors.
export const streetFloor=3.38;
export { streetCrowns } from './CourtPlan';
