import * as T from 'three';
import { PaintedBatch } from '../recovery/world/PaintedBatch';
import type { PowerNodeKind } from './PowerGridSim';

// Local +Y is measured from the surveyed pad. The conductor meets the centre
// of the yellow ceramic head, below the status lamp and separate from the reel.
export const socketY: Record<PowerNodeKind, number> = {
  protocolCore: 9.4, relayTower: 7.61, subPylon: 2.76, stationBox: 2.96, generator: 1.33,
};
const graphite = 0x262b30, steel = 0x59646b, white = 0xd9ddd7, yellow = 0xf5b82e;
const ash = 0x939ea6, lead = 0x38444e, slate = 0x495663, ivory = 0xbec5c7;
const sides = [-1, 1];
const horizontal = Math.PI / 2;

// A clipped steel extrusion keeps broad, plane facets even on the small units.
const profile = new T.Shape();
profile.moveTo(-.39,-.5);
for (const [x,z] of [[.39,-.5],[.5,-.39],[.5,.39],[.39,.5],[-.39,.5],[-.5,.39],[-.5,-.39]])
  profile.lineTo(x,z);
profile.closePath();
const casing = new T.ExtrudeGeometry(profile,{depth:1, bevelEnabled:false})
  .rotateX(-horizontal).translate(0,-.5,0);
const rim = new T.TorusGeometry(.46,.04,6,24);

function base(b: PaintedBatch, width: number, depth: number, h: number) {
  // Embed the skirt to hide small changes in height across the footprint.
  b.add(casing,slate,0,h*.22-.34,0,width,h*.44+.68,depth);
  b.add(casing,graphite,0,h*.67,0,width*.98,h*.48,depth*.98);
  b.add(casing,steel,0,h*.9,0,width*.94,h*.2,depth*.94);
  for (const i of sides) for (const j of sides) {
    const x=i*width*.376, z=j*depth*.376;
    b.add(casing,lead,x,h*.89,z,width*.185,h*.55,depth*.185);
    b.add('hex',ash,x,h*1.18,z,h*.4,h*.15,h*.4);
  }
}

function core(b: PaintedBatch) {
  base(b,5.6,5.6,.46);
  b.add(casing,graphite,0,1.07,0,3.64,1.31,3.64);
  b.add('round',steel,0,1.78,0,3.91,.33,3.91);
  b.add('round',lead,0,5.14,0,2.5,6.45,2.5);
  b.add('round',yellow,0,8.47,0,2.93,.3,2.93);
  b.add('round',graphite,0,8.83,0,3.18,.48,3.18);
  b.add(casing,yellow,0,socketY.protocolCore,0,2.22,.71,2.22);
  b.add('round',steel,0,9.91,0,2.73,.38,2.73);
  b.add('round',lead,0,10.97,0,.37,1.85,.37);
  b.add('round',yellow,0,11.91,0,.56,.18,.56);
  for (let i=0;i<4;i++) {
    const a=i*horizontal, sx=Math.sin(a), sz=Math.cos(a);
    // Four flared wing panels with dark returns, pinned struts and a
    // recessed conductor between the light ceramic fairings.
    const plate=(tint:number,d:number,y:number,w:number,h:number,thick:number,pitch=0,side=0) =>
      b.add(casing,tint,d*sx+side*sz,y,d*sz-side*sx,w,h,thick,a,pitch);
    plate(graphite,1.6,4.98,1.73,6.82,.68,.105);
    plate(yellow,1.93,4.91,.33,5.02,.19,.105);
    plate(steel,1.92,2.09,1.82,.92,.81);
    plate(white,2.24,8.06,1.78,.72,.69,.105);
    plate(slate,2.24,8.56,.78,.27,.54);
    plate(steel,2.02,1.2,1.25,1.12,.45);
    plate(graphite,2.28,1.24,.86,.69,.17);
    plate(yellow,2.39,1.25,.57,.19,.13);
    for (const s of sides) {
      plate(white,1.91,5.07,.47,5.33,.48,.105,s*.61);
      plate(ash,1.88,3.16,.52,.28,.54,.105,s*.61);
      plate(lead,2.49,7.54,.36,.54,.14,.105,s*.61);
      plate(steel,2.12,1.79,.37,3.24,.42,-.31,s*1.11);
      plate(yellow,2.53,.68,.48,.18,.51,0,s*1.11);
      plate(ash,2.36,1.39,.08,.08,.09,0,s*.49);
    }
  }
}

function relay(b: PaintedBatch) {
  base(b,1.65,1.65,.25);
  b.add(casing,graphite,0,.73,0,.94,.96,.94);
  b.add(casing,ash,0,1.3,0,.88,.24,.88);
  b.add(casing,graphite,0,4.15,0,.31,5.67,.31);
  b.add(casing,steel,0,6.97,0,.83,.46,.83);
  b.add(casing,white,0,7.3,0,.91,.34,.91);
  b.add(casing,yellow,0,socketY.relayTower,0,1.02,.41,1.02);
  b.add(casing,graphite,0,7.91,0,.76,.21,.76);
  b.add(casing,white,0,8.04,0,.69,.17,.69);
  b.add(casing,graphite,0,8.42,0,.42,.16,.42);
  for (const i of sides) {
    b.add('box',yellow,0,4.13,.167*i,.117,5.3,.08);
    b.add('box',white,0,1.97,.345*i,.78,1.01,.13);
    b.add('box',lead,0,.84,.48*i,.46,.54,.12);
    b.add('box',yellow,0,.85,.55*i,.27,.11,.03);
    b.add('box',yellow,.98*i,7.61,0,1.13,.21,.29);
    b.limb([.28*i,6.67,0],[1.39*i,7.57,0],.125,steel,'box');
    b.add('round',graphite,1.34*i,7.72,0,.21,.5,.21);
    for (const y of [7.81,7.95]) b.add('round',ivory,1.34*i,y,0,.28,.085,.28);
    for (const j of sides) {
      b.limb([.63*i,.31,.63*j],[.31*i,1.47,.31*j],.154,lead,'box');
      b.add('box',yellow,.59*i,.45,.59*j,.185,.119,.185);
      b.add('box',steel,.3*i,4.05,.3*j,.138,5.48,.138);
      b.add(casing,white,.3*i,5.54,.3*j,.19,2.61,.19);
      b.add(casing,white,.3*i,1.95,.3*j,.19,1.1,.19);
      for (let row=0;row<4;row++) {
        const p=.3*j*(row%2 ? 1 : -1), y=2.43+row*1.09;
        b.limb([.3*i,y,p],[.3*i,y+1.09,-p],.092,steel,'box');
      }
    }
  }
  for (const y of [2.44,4.62,6.79]) b.add(casing,lead,0,y,0,.86,.21,.86);
}

function pylon(b: PaintedBatch) {
  base(b,1.2,1.2,.19);
  b.add(casing,lead,0,.51,0,.67,.78,.67);
  b.add(casing,graphite,0,1.62,0,.47,1.91,.47);
  b.add(casing,steel,0,2.46,0,.78,.34,.78);
  b.add(casing,yellow,0,socketY.subPylon,0,.72,.34,.72);
  b.add(casing,lead,0,3.12,0,.51,.16,.51);
  for (const s of sides) {
    b.add('box',yellow,0,1.6,.24*s,.095,1.34,.044);
    for (const j of sides) {
      b.limb([.45*s,.21,.45*j],[.22*s,.84,.22*j],.095,steel,'box');
      b.add(casing,white,.216*s,1.59,.216*j,.167,1.55,.167);
      b.add('box',yellow,.43*s,.29,.43*j,.135,.07,.135);
    }
    for (const a of [0,horizontal]) {
      const x=Math.cos(a)*s,z=-Math.sin(a)*s;
      b.add('box',slate,.71*x,2.73,.71*z,.94,.19,.19,a);
      b.add('box',ivory,.83*x,2.77,.83*z,.62,.17,.22,a);
      b.add('box',yellow,1.15*x,2.77,1.15*z,.12,.14,.16,a);
    }
  }
}

export const IMPELLER_X = -.59, IMPELLER_Y = 1.36;
export const SPOUT_X = 1.28;
function pump(b: PaintedBatch) {
  base(b,4,3,.24);
  // Twin inspection faces on the impeller shaft make startup readable from
  // either bank. The outlet sits over an integral return trough on the right.
  const x=IMPELLER_X,y=IMPELLER_Y;
  b.add(casing,graphite,x,1.26,0,2.35,2.05,2.1);
  b.add(casing,white,x,2.17,0,2.56,.74,2.22);
  b.add(casing,steel,x,2.57,0,2.29,.17,1.91);
  b.add(casing,lead,0,2.74,0,.82,.24,.86);
  b.add(casing,yellow,0,socketY.stationBox,0,.69,.23,.77);
  b.add(casing,graphite,0,3.18,0,.75,.12,.83);
  b.add(casing,graphite,SPOUT_X,.38,0,1.33,.35,2.21);
  b.add(casing,steel,SPOUT_X,.565,0,1.28,.12,2.13);
  b.add(casing,lead,SPOUT_X,.628,0,1.08,.044,1.94);
  b.add('round',steel,SPOUT_X,1.51,0,.67,1.94,.67);
  b.add('round',yellow,SPOUT_X,1.74,0,.71,.18,.71);
  b.limb([x+.5,2.36,0],[SPOUT_X,2.36,0],.49,lead,'round');
  b.add('round',ash,SPOUT_X,2.47,0,.78,.14,.78);
  for (const s of sides) {
    b.add('box',slate,x,2.34,1.122*s,1.54,.23,.08);
    b.add('box',yellow,x+.4,2.35,1.172*s,.5,.16,.032);
    b.add('round',steel,x,y,1.079*s,1.72,.2,1.72,0,horizontal);
    b.add('round',graphite,x,y,1.186*s,1.39,.067,1.39,0,horizontal);
    b.add(rim,ash,x,y,1.21*s,1.55,1.55,1.55);
    for (const j of sides) {
      b.add(casing,white,x+1.016*j,1.33,s*1.056,.274,1.87,.26);
      b.add('box',steel,x+1.016*j,.72,s*1.064,.306,.35,.29);
      b.add('box',yellow,x+1.016*j,1.92,s*1.187,.14,.41,.04);
      b.add('hex',ash,x+1.016*j,1.11,s*1.196,.108,.06,.108,0,horizontal);
    }
    b.add('round',steel,SPOUT_X,2.1,.34*s,.35,.66,.35,0,horizontal);
    b.add('round',lead,SPOUT_X,2.1,.637*s,.44,.17,.44,0,horizontal);
    b.add('round',yellow,SPOUT_X,2.1,.702*s,.392,.06,.392,0,horizontal);
    b.add('box',slate,SPOUT_X,.65,1.05*s,1.26,.22,.11);
    b.add('box',steel,SPOUT_X+.58*s,.65,0,.12,.22,2.04);
    b.add('box',white,-1.78,1.33,.81*s,.16,1.92,.22);
  }
  for (let i=0;i<5;i++) b.add('box',ash,-1.792,.86+i*.21,0,.09,.091,1.31);
}

function generator(b: PaintedBatch) {
  base(b,1.51,1.23,.17);
  b.add(casing,white,0,.737,0,1.28,1.09,1.05);
  b.add(casing,yellow,0,socketY.generator,0,.68,.18,.52);
  for (const s of sides) {
    b.add(casing,lead,.49*s,.74,0,.18,1.19,1.15);
    b.add('box',slate,0,.72,s*.53,.79,.64,.09);
    for (let i=0;i<3;i++) b.add('box',steel,0,.53+i*.17,s*.58,.62,.08,.045);
  }
}

/** A single static bake per type. Repeated units share it via InstancedMesh. */
export function powerBody(kind: PowerNodeKind, distant=false) {
  const b=new PaintedBatch();
  if (distant) {
    const tall=kind==='protocolCore', machine=kind==='stationBox';
    const width=tall?3.67:machine?2.9:kind==='generator'?1.27:.66;
    const h=socketY[kind];
    b.add('box',slate,0,h*.32,0,width,h*.84,width);
    b.add('box',ivory,0,h*.68,0,width*.94,h*.6,width*.94);
    b.add('box',yellow,0,h,0,kind==='relayTower'?3:width,tall?.58:.24,width);
    if (tall) b.add('round',lead,0,10.67,0,.84,2.66,.84);
  } else {
    ({protocolCore:core,relayTower:relay,subPylon:pylon,stationBox:pump,generator})[kind](b);
  }
  return b.bake();
}

export function pumpRotor() {
  const b=new PaintedBatch();
  for (const s of sides) {
    b.add('round',steel,0,0,1.29*s,.43,.15,.43,0,horizontal);
    b.add('hex',yellow,0,0,1.375*s,.316,.083,.316,0,horizontal);
    for (let i=0;i<6;i++) {
      const a=i*Math.PI/3;
      b.add(casing,i===0 ? yellow : ivory,.389*Math.cos(a),.389*Math.sin(a),1.276*s,
        .49,.154,.07,0,0,a+.32);
    }
  }
  return b.bake();
}

/** Intake runs east from the back of the surveyed west-bank pump. */
export function intakePipe(length: number) {
  const b=new PaintedBatch();
  b.limb([1.05,.22,0],[length,.22,0],.39,steel,'round');
  for (const x of [1.55,length*.49,length*.78,length-.22]) {
    b.add('round',lead,x,.22,0,.49,.18,.49,0,0,horizontal);
    b.add('round',yellow,x,.22,0,.5,.065,.5,0,0,horizontal);
  }
  b.add('round',graphite,length,-.06,0,.51,.87,.51);
  b.add('round',ash,length,.39,0,.55,.12,.55);
  return b.bake();
}

export function protocolHalo() {
  const b=new PaintedBatch();
  b.add(rim,0x49c9fa,0,0,0,3.54,3.54,2.1,0,horizontal);
  b.add(rim,yellow,0,.13,0,2.33,2.33,1.64,0,horizontal);
  for (let i=0;i<6;i++) {
    const a=i*Math.PI/3;
    b.add(casing,ivory,1.64*Math.sin(a),0,1.64*Math.cos(a),.33,.21,.38,a);
  }
  return b.bake();
}

export function portableReel() {
  const b=new PaintedBatch();
  b.add('round',yellow,0,0,0,.233,.21,.233,0,horizontal);
  for (const s of sides) {
    b.add('round',graphite,0,0,s*.092,.3,.045,.3,0,horizontal);
    b.add(rim,yellow,0,0,s*.119,.253,.253,.234);
    b.add('hex',white,0,0,s*.125,.141,.044,.141,0,horizontal);
    b.add('round',lead,0,0,s*.146,.065,.024,.065,0,horizontal);
  }
  return b.bake();
}
