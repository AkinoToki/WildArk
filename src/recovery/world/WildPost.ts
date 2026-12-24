import * as T from 'three';
import { PaintedBatch } from './PaintedBatch';
import { lightTheStreet, postBeacon } from './PostFestival';
import { stations } from '../sim/homestead';

const enamel = [0x388881, 0xb75c32, 0x4579a1],
  frame = 0x253e42,
  brass = 0xe0a957,
  cream = 0xf5e0b5;

// One tall six-light window faces the track. The ridged roof, hanging
// sheaf and transom stay in place when the shutters open.
function canteen(b: PaintedBatch, glow: PaintedBatch, open: boolean) {
  const timber = 0x623c30, tile = 0xc35432, trim = 0xffc16b, glass = open ? glow : b;
  b.add('box', 0x354547, 0, 1.61, -.47, 2.38, 2.92, .3);
  b.add('box', 0x946145, 0, 1.19, -.11, 2.47, .14, .75);
  for (const side of [-1,1]) {
    b.add('box', timber, side*1.13, 1.74, -.08, .16, 2.98, .65);
    b.add('box', brass, side*1.13, 2.53, -.075, .177, .1, .67);
    b.limb([side*1.13,2.48,.19], [side*1.13,3.01,.81], .085, timber, 'box');
    // The two slopes meet along a short copper ridge.
    b.add('box', 0x4e3932, side*.72,3.29,0,1.61,.15,1.96,0,0,-side*.41);
    b.add('box', tile, side*.72,3.4,0,1.62,.13,2,0,0,-side*.41);
    b.add('box', cream, side*.72,3.36,.99,1.64,.08,.068,0,0,-side*.41);
    for (const z of [-.94,-.38,.18,.74])
      b.add('box', 0xee8552, side*.72,3.48,z,1.63,.051,.055,0,0,-side*.41);
    b.add('box', 0x2c4245, side*1.36,3.0,.02,.18,.14,2.04);
    if (open) {
      b.add('box', 0x3b7772, side*1.22,2.01,-.16,.29,1.44,.14);
      for (const y of [1.48,2.51]) b.add('box',brass,side*1.22,y,-.075,.3,.076,.06);
    }
  }
  // Timber gable under the ridge, clear of the counter beneath it.
  b.add('box', brass, 0,3.74,0,.18,.13,2.08);
  for (let step=0;step<5;step++)
    b.add('box',step%2 ? 0x7c4931 : 0x824c33,0,3.11+step*.104,.26,2.45-step*.46,.108,.09);
  b.add('box',timber,0,3.33,.34,.092,.58,.11);
  for (const side of [-1,1]) b.limb([0,3.15,.347],[side*.44,3.41,.347],.08,timber,'box');
  b.add('box', 0x50312b, 0,2.96,.08,2.54,.28,.72);
  for(let j=-2;j<=2;j++) b.add('box',j%2?cream:tile,j*.455,2.86,.48,.448,.36,.065);
  for(let j=-1;j<=1;j++) for (let r=0;r<2;r++) {
    const x=j*.667,y=1.6+.704*r;
    glass.add('box', open ? (r ? 0xffc45f : 0xffe590) : 0x517980, x,y,-.243,.605,.657,.055);
    // Reflected sky when closed, warm interior highlights when lit.
    glow.add('box', open ? 0xfff3c2 : 0x61878e, x-.09,y+.12,-.211,.286,.05,.009,0,0,.5);
    b.add('box', timber, x-.333,2,-.192,.058,1.52,.12);
  }
  b.add('box', timber, 0,1.95,-.18,2.08,.057,.12);
  if (!open) {
    b.add('box', 0x7e4a31, 0,1.94,-.07,2.09,.213,.064,0,0,.33);
    for(const side of [-1,1]) b.add('hex',brass,side*.88,1.94+side*.30,-.025,.083,.04,.083,0,1.57);
  } else {
    // A loaf on a cutting board and the cook's two copper pots.
    b.add('box',0xb46732,-.21,1.294,.23,.61,.052,.24);
    for(let j=0;j<3;j++) b.add('canopy',0xf49d36,-.4+j*.19,1.392,.228,.201,.187,.22,0,0,-.28);
    for(const x of [.235,.463]){
      b.add('round',0x995332,x,1.367,.11,.2,.22,.2);
      b.add('round',trim,x,1.484,.11,.226,.032,.226);
    }
  }
  // A two-sided brass grain emblem on a projecting bracket reads from
  // either end of the street, independent of the UI language.
  b.add('box',frame,-1.24,2.97,.63,.1,.12,.83);
  b.add('box',frame,-1.24,2.63,.93,.043,.58,.043);
  b.add('round',timber,-1.24,2.18,.93,.84,.14,.84,0,0,Math.PI/2);
  (open ? glow : b).add('round',open ? 0xffda66 : 0xdc8139,-1.24,2.18,.93,.73,.15,.73,0,0,Math.PI/2);
  for(const side of [-1,1]){
    const x=-1.24+.08*side;
    b.add('box',timber,x,2.15,.93,.021,.44,.034);
    for(let i=0;i<3;i++) for(const s of [-1,1])
      b.add('bud',timber,x,2.09+.103*i,.93+s*.085,.17,.085,.021,-Math.PI/2,0,s*.56);
  }
  if(open) for (const x of [-.85,.85]) {
    b.add('box',timber,x,2.65,.73,.032,.54,.032);
    glow.add('hex',0xffae39,x,2.33,.73,.28,.4,.28);
    for(const y of [2.11,2.55]) b.add('hex',frame,x,y,.73,.29,.061,.29);
  }
}

// Local spill on the paving under the window. No extra shadow map,
// fullscreen pass or per-fragment light on the rest of the valley.
function windowSpill() {
  const pool = new T.Mesh(new T.PlaneGeometry(4.9,4.2), new T.ShaderMaterial({
    transparent:true, depthWrite:false, blending:T.AdditiveBlending,
    uniforms:{power:{value:1}},
    vertexShader:`varying vec2 p;
      void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 p;
      uniform float power;
      void main(){
        vec2 v=p*vec2(1.,.9);
        float wash=max(0.,1.-dot(v,v));
        float frame=smoothstep(.025,.076,abs(abs(v.x)-.165));
        gl_FragColor=vec4(1.,.47,.115,power*wash*wash*(.24+.12*frame));
      }`,
  }));
  pool.name='暖窗 · 投影';
  pool.position.set(0,.067,1.1);
  pool.rotation.x=-Math.PI/2;
  return pool;
}
/** A seed stall, a shuttered canteen and a winch. Their field signs share the map colours. */
export function wildPost(i: number, repaired: boolean) {
  const group = new T.Group(),
    b = new PaintedBatch(),
    glow = new PaintedBatch(),
    paint = enamel[i];
  const side = i === 0 ? -1 : 1;
  b.add('box', 0x56615b, 0, 0.09, 0, 2.6, 0.18, 1.42);
  for (let j = -4; j <= 4; j++)
    b.add('box', j % 2 ? 0x9e764f : 0xb2885d, j * 0.28, 0.2, 0, 0.269, 0.05, 1.4);
  const tall = i === 2 ? 2.95 : i === 1 ? 3.02 : 2.3;
  for (const x of [-1.05, 1.05]) {
    b.add('box', frame, x, tall * 0.5, -0.36, 0.11, tall, 0.13);
    b.add('box', brass, x, 0.44, -0.36, 0.16, 0.4, 0.16);
    b.limb([x, tall - 0.65, -0.36], [x, tall - 0.14, 0.32], 0.068, frame, 'box');
  }
  b.add('box', paint, 0, tall, -0.36, 2.48, 0.21, 0.2);
  b.add('box', frame, 0, 0.6, -0.075, 2.1, 0.69, 0.69);
  if (i===1) {
    b.add('box', 0x49342c, 0,1.05,-.11,2.06,.23,.65);
    for (let p=-5;p<=5;p++) b.add('box', brass,p*.17,1.05,.229,.089,.159,.031);
  } else b.add('box', 0xcea268, 0, 0.96, -0.02, 2.32, 0.095, 0.93);
  b.add('box', paint, 0, 0.62, 0.28, 1.92, 0.46, 0.045);
  for (let j = 0; j < i + 1; j++)
    b.add('box', cream, -0.71 + j * 0.155, 0.64, 0.312, 0.074, 0.32, 0.02, 0, 0, -0.28);
  if (i !== 1) for (const x of [-0.44, 0.24, 0.72]) {
    b.add('box', 0x895738, x, 1.095, -0.06, 0.42, 0.22, 0.6);
    b.add('box', 0xd69f57, x, 1.14, -0.06, 0.45, 0.045, 0.62);
  }
  if (i === 2) {
    b.add('box', brass, 0.12, 2.96, 0, 0.17, 0.17, 1.73);
    b.add('round', frame, 0.12, 2.84, 0.69, 0.4, 0.14, 0.4, 0, 0, Math.PI / 2);
    b.limb([0.12, 2.86, 0.83], [0.12, 1.6, 0.83], 0.032, frame);
    b.add('hex', brass, 0.12, 1.64, 0.83, 0.36, 0.2, 0.36);
    for (let n = 0; n < 9; n++)
      b.add(
        'rock',
        n % 3 ? 0x5b635f : 0xaa5a37,
        Math.sin(n * 5) * 0.75,
        1.3,
        -0.05,
        0.32,
        0.42,
        0.37,
        n,
        n,
      );
  } else if (i === 1) {
    canteen(b, glow, repaired);
    if (repaired) {
      lightTheStreet(group,b,glow);
      group.add(windowSpill());
    }
  } else {
    // Alternating canvas seams stay legible at gliding height.
    for (let j = -4; j <= 4; j++) {
      const c = j % 3 === 1 ? cream : paint;
      b.add('box', c, j * 0.299, 2.27, 0.08, 0.3, 0.06, 1.53, 0, 0.145);
      b.add('box', c, j * 0.299, 2.08, 0.83, 0.295, 0.2, 0.054);
    }
    b.add('box', frame, 0, 1.55, -0.46, 2.04, 1.03, 0.08);
    for (let j = 0; j < 5; j++) {
      const x = (j - 2) * 0.38;
      (repaired ? glow : b).add('box', repaired ? 0xffda7e : 0x4c625d, x, 1.62, -0.4, 0.35, 0.73, 0.03);
    }
    if (!repaired) b.add('box', 0x9c7857, 0, 1.53, -0.32, 1.86, 0.18, 0.04, 0, 0, 0.32);
  }
  if (i === 0 || (i === 2 && repaired))
    for (let j = 0; j < 18; j++) {
      const x = Math.sin(j * 13) * 1.02,
        z = 0.2 * Math.cos(j * 6.6);
      const y = 1.22 + 0.09 * Math.cos(j);
      b.add('canopy', j % 2 ? 0x759338 : 0x577337, x, y, z, 0.32, 0.24, 0.24, j);
      if (repaired) b.add('rock', j % 3 ? 0xffbd39 : 0xfff7cd, x, y + 0.135, z, 0.14, 0.135, 0.132);
    }
  if (repaired && i !== 1) {
    postBeacon(b,glow,i===0);
    for (let j = 0; j < 7; j++) b.add('box', 0xbd8d5e, 0, 1 + j * 0.28, -0.56, 2.04, 0.09, 0.1);
    for (let j = 0; j < 14; j++)
      b.add(
        'canopy',
        j % 2 ? 0x63904e : 0x8aab46,
        side * (1 + 0.15 * Math.cos(j)),
        1 + j * 0.096,
        -0.1,
        0.38,
        0.28,
        0.47,
        j,
      );
  }
  if (i !== 1) {
    b.add('box', frame, side * 1.04, tall + 0.45, -0.36, 0.07, 1.4, 0.07);
    b.add('box', cream, side * 0.66, tall + 0.77, -0.36, 0.72, 0.38, 0.055, 0, 0, -0.04);
    b.add('box', paint, side * 0.66, tall + 0.77, -0.33, 0.42, 0.13, 0.03);
  }
  glow.add('box', repaired ? 0x72ffe0 : 0xffcf4e, 0, 0.83, 0.314, 1.88, 0.041, 0.034);
  const body = new T.Mesh(b.bake(), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.83 }));
  body.castShadow = body.receiveShadow = true;
  const accents = new T.Mesh(glow.bake(), new T.MeshBasicMaterial({ vertexColors: true }));
  if (i===1 && repaired) accents.name = '暖窗 · 灯芯';
  group.add(body, accents);
  group.name = stations[i].name;
  return group;
}
