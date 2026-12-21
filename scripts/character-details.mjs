// R2 bind-space redraw. Always start from the R1 checkpoint.
// node scripts/character-details.mjs path/to/characters scratch-output [actor...]
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { Matrix4, Matrix3, Vector3 } from 'three';
import { openModel, components, bake, encode } from './character-surface.mjs';

const {abs,min,max,hypot} = Math;
const clamp=t=>max(0,min(1,t));
function smooth(a,b,t){ const u=clamp((t-a)/(b-a)); return u*u*(3-2*u); }
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const shade=(a,t)=>a.map(v=>v*t);
const box=(x,y,w,h)=>max(abs(x)-w,abs(y)-h);
function segment(x,y,a,b,c,d){
  const u=c-a,v=d-b,t=clamp(((x-a)*u+(y-b)*v)/(u*u+v*v));
  return hypot(x-a-t*u,y-b-t*v);
}
function four(x,y) { return max(abs(x),abs(y))+2.55*min(abs(x),abs(y)); }

// Align the whole pin, including the edge and inlays, on the front-left
// slope as seen by the camera. Same matrix for the editable Blender mesh.
function fitPin(m,out) {
  const V=(...args)=>new Vector3(...args);
  function basis(normal) {
    const z=normal.normalize(),x=V(0,1,0).cross(z).normalize(),y=z.clone().cross(x);
    return new Matrix4().makeBasis(x,y,z);
  }
  const transform=new Matrix4().makeTranslation(-.129,.837,.154)
    .multiply(basis(V(-.52,.205,.83)))
    .multiply(new Matrix4().makeRotationZ(.145))
    .multiply(new Matrix4().makeScale(1.22,1.15,1))
    .multiply(basis(V(-.689,.245,.683)).invert())
    .multiply(new Matrix4().makeTranslation(.159,-.842,-.135));
  const normal=new Matrix3().getNormalMatrix(transform);
  const p=m.doc.meshes[0].primitives;
  assert.deepEqual(p.slice(1).map(q=>m.doc.materials[q.material].name),['Ink','Pewter','Inlay']);
  for(const {attributes:a} of p.slice(1)){
    const pos=m.attr(a.POSITION),nor=m.attr(a.NORMAL);
    for(let i=0;i<pos.length;i+=3){
      V().fromArray(pos,i).applyMatrix4(transform).toArray(pos,i);
      V().fromArray(nor,i).applyNormalMatrix(normal).toArray(nor,i);
    }
    m.saveAttribute(a.POSITION); m.saveAttribute(a.NORMAL);
  }
  writeFileSync(join(out,'pin.json'),JSON.stringify(transform.elements));
}

function admin(x,y,z,r,g,b) {
  const a=abs(x), c=[r,g,b], l=(r+g+b)/3;
  // Keep the fringe divisions. The broad broken arc and two short glints
  // follow the curvature on both sides of the head.
  if(y>.83 && y<.939 && l>44 && abs(r-b)<22) {
    const t=y-(z>0?.866:.863)-.94*a*a;
    let v=mix(c,[74,74,75],.52*smooth(44,67,l)*smooth(.055,.026,abs(t)));
    if(a<.115 && abs(t)<.022 && l>64){
      const arc=abs(t+.003*Math.sin(x*98))-.010;
      const m=smooth(.002,-.002,arc)*smooth(.112,.075,a)*smooth(59,81,l);
      v=mix(v,[109,109,108],m*(z>0?.86:.94));
    }
    for(const [u,h,w] of [[.112,.001,.0028],[.125,.005,.0042],[.136,.007,.0024]]){
      const dist=hypot((a-u+.32*(t-h))/w,(t-h)/(.0075+w*.3));
      v=mix(v,[203,202,199],smooth(1.2,.72,dist));
    }
    return v;
  }
  // Green pauldron indicator and the dark metal bezel.
  if(x<0 && z>.045 && z<.094 && y>.49 && y<.55) {
    const u=x+.129,v=y-.522,d=hypot(u*1.08,v);
    if(d<.023){
      let led=mix([49,86,59],[134,207,137],smooth(.011,.002,d));
      led=mix(led,[227,255,211],smooth(.006,.002,hypot(u+.002,v-.002)));
      led=mix(led,[33,36,35],smooth(.008,.011,d));
      led=mix(led,v>0?[119,124,123]:[74,77,79],smooth(.013,.015,d));
      return mix(c,led,smooth(.023,.018,d));
    }
  }
  if(y<.438 && y>.12 && z<-.082 && r>135 && g>120 && r>b+19){
    const v=smooth(19,42,r-b)*smooth(135,193,r);
    return mix(c,[255,214+22*smooth(.16,.43,y),57],.91*v);
  }

  if(a>.082 && y>.50 && y<.59 && r>146 && g>108 && r>b+54)
    return mix(c,[255,225,47],.7*smooth(130,215,r));
}

// Component ordinals refer to the exact R1 Warden, descending by split
// vertex count. The hash check prevents applying them to an unrelated export.
function armour(m,groups){
  const a=m.doc.meshes[0].primitives[0].attributes;
  const w=m.attr(a.WEIGHTS_0), ids=m.ids, stats={};
  assert(w instanceof Uint8Array);
  groups.sort((a,b)=>b.ids.length-a.ids.length);
  assert.equal(groups.length,119);
  const done=new Set();
  function assign(i,bone,second=bone,t=0){
    const u=m.bones.indexOf(bone),v=m.bones.indexOf(second),q=Math.round(t*255);
    assert(u>=0 && v>=0);
    ids.set([u,q?v:0,0,0],4*i);
    w.set([255-q,q,0,0],4*i);
  }
  function rigid(label,parts,bone){
    stats[label]=0;
    for(const n of parts){
      assert(!done.has(n));done.add(n);
      const {ids,min,max}=groups[n];
      const side=min[0]+max[0]>0?'Left':'Right';
      for(const i of ids)assign(i,bone.replace('*',side));
      stats[label]+=ids.length;
    }
  }
  rigid('pauldrons',[6,7,21,23,25,30,49,50,63,66],'*Arm');
  rigid('pack',groups.flatMap(({min,max},j)=>max[2]<-.27 && min[2]<-.38 && min[1]>.945?[j]:[]),'Spine2');
  rigid('harness',[15,17,19,24,27,29,56,57,61,62,64,65,72,82,83,85,91,100,101,103],'Spine2');
  rigid('utility belt',[10,11,14,22,26,28,31,35,36,37,38,67,68,75,77,78,80,81,84,89,96,98,99,110],'Spine');
  rigid('pelvis',[60,92,94],'Hips');
  rigid('thigh pouches',[8,9,102,104,106,107],'*UpLeg');
  rigid('vambraces',[52,53,54,55,111,112,113,114,115,116,117,118],'*ForeArm');
  // A continuous torso and two sleeves share flexible areas. Blend at
  // the waist, elbow and armhole instead of projecting rigid-island weights.
  for(const i of groups[1].ids){
    const y=m.pos[3*i+1];
    if(y>.79)assign(i,'Hips','Spine2',smooth(.79,1.04,y));
    else {
      const x=m.pos[3*i],side=x>0?'Left':'Right';
      if(y>.56)assign(i,side+'UpLeg','Hips',max(smooth(.61,.79,y),smooth(.083,.015,abs(x))));
      else if(y>.31)assign(i,side+'Leg',side+'UpLeg',smooth(.36,.55,y));
      else assign(i,side+'Foot',side+'Leg',smooth(.18,.305,y));
    }
  }
  for(const j of [18,20])for(const i of groups[j].ids){
    const x=m.pos[3*i],y=m.pos[3*i+1],side=x>0?'Left':'Right';
    const arm=smooth(.268,.46,abs(x)), elbow=smooth(1.025,1.198,y);
    const spine=Math.round(255*(1-arm)),upper=Math.round((255-spine)*elbow);
    ids.set(['Spine2',side+'Arm',side+'ForeArm'].map(s=>m.bones.indexOf(s)).concat(0),4*i);
    w.set([spine,upper,255-spine-upper,0],4*i);
  }
  console.log('Rigid armour',stats);
  m.saveAttribute(a.JOINTS_0); m.saveAttribute(a.WEIGHTS_0);
}
function guard(x,y,z,r,g,b) {
  const a=abs(x-.006), c=[r,g,b],l=(r+g+b)/3;
  if(y>1.704 && y<1.81 && z>.104 && z<.285 && a>.056 && a<.22){
    const u=a-.159, v=y-1.755-.34*u;
    const d=hypot(u/.035,v/.016);
    const glow=mix([19,12,16],[112,13,22],.92*smooth(2.25,.58,d));
    const core=mix([244,29,45],[255,129,105],smooth(.85,.05,d));
    return mix(c,mix(glow,core,smooth(1.10,.77,d)),smooth(2.6,1.6,d));
  }
  if(a>.49 && y>1.28 && y<1.56 && z>-.183 && z<.078) {
    const u=-z-(x>0?.053:.066)+.098*(y-1.423);
    const v=y-1.423-.076*u;
    if(abs(u)<.105 && abs(v)<.111){
      const d=segment(abs(u),abs(v),.032,.033,.057,.091);
      let plate=mix([151,153,157],[186,187,189],.53+.36*v/.11);
      plate=mix(plate,[214,214,211],smooth(.020,.014,d));
      plate=mix(plate,[38,40,44],smooth(.017,.007,d));
      return mix(c,plate,smooth(.105,.086,abs(u))*smooth(.111,.098,abs(v)));
    }
  }

  if(z>.28 && y>.78 && y<.89 && a>.18 && a<.31 && r>113 && r>b+64)
    return mix(c,[255,162,45],smooth(113,201,r)*.74);
}

function slug(x,y,z,r,g,b) {
  const c=[r,g,b],l=.32*r+.56*g+.12*b;
  // Preserve the boundary used by SlugRig's amber mask. Isolate the
  // incandescent seam from the ochre foot and the metallic spine ridges.
  if(z>.286 && y>.024 && y<.31 && r>76 && r-b>61 && r>g*1.035){
    let core=mix([235,79,10],[255,203,54],smooth(42,146,g));
    core=mix(core,[255,233,108],smooth(140,197,g));
    return mix(c,core,smooth(75,165,r)*smooth(60,115,r-b)*smooth(.025,.055,y));
  }
  if(y<.05 || (y<.15 && r>g*1.54 && r-b>55))return;
  // Compress scattered micro-shadows towards a small set of planes. Leave
  // the dark lines between plates and the existing linear PBR maps alone.
  const tip=max(smooth(.543,.65,y),smooth(.415,.51,abs(x)));

  const light=15+19*smooth(18,32,l)+24*smooth(35,52,l)+26*smooth(59,78,l)
    +29*smooth(85,105,l)+35*smooth(113,143,l)+40*smooth(148,175,l);
  const v=[light*1.055,light*.985,light*.899];
  const plane=mix(c,v,smooth(.047,.14,y)*(.69-.14*tip)*smooth(8,20,l));
  return mix(plane,[r*1.12,g*1.15,b*1.09],tip*smooth(25,62,r-b)*.74);
}

// Narrow stencil on the left of the front view. Rows are five-bit masks.
const glyph={
  R:[30,17,17,30,20,18,17],H:[17,17,17,31,17,17,17],O:[14,17,17,17,17,17,14],
  D:[30,17,17,17,17,17,30],E:[31,16,16,30,16,16,31],S:[15,16,16,14,1,1,30],
  I:[14,4,4,4,4,4,14],L:[16,16,16,16,16,16,31],A:[14,17,17,31,17,17,17],
  N:[17,25,25,21,19,19,17]
};
function label(u,y) {
  const row=(.0081-u)/.00231, col=(.5075-y)/.00154;
  let ink=0;
  for(const dx of [-.27,0,.27])for(const dy of [-.22,0,.22]){
    const char='RHODES ISLAND'[Math.floor((col+dx)/6)];
    const bit=4-Math.floor((col+dx)%6);
    if(bit>=0 && ((glyph[char]?.[Math.floor(row+dy)]??0) & (1<<bit)))ink++;
  }
  return min(1,ink/6);
}
function rabbit(x,y,z,r,g,b) {
  const a=abs(x),c=[r,g,b];
  // Cloth stripe behind the hood. Stop short of the silver buckle, pony
  // and clip. Its painted section had been interrupted by the waist seam.
  if(y>.324 && y<.418 && x>.042 && x<.086 && z<.018 && z>-.077){
    const u=x-(.060+(.404-y)*.092);
    if(abs(u)<.011){
      let band=mix([24,26,31],[245,176,30],smooth(.0074,.0058,abs(u)));
      band=mix(band,[255,214,73],smooth(.0018,0,abs(u-.004)));
      return mix(c,band,smooth(.011,.009,abs(u))*smooth(.324,.33,y)*smooth(.418,.414,y));
    }
  }
  if(y>.373 && y<.521 && x>-.104 && x<-.049 && z>.055 && z<.156 && z<.151+(.404-y)*.43) {
    const u=x+.073+.038*(y-.467)+max(0,y-.483)*.24;
    const d=box(u,y-.447,.0145,.069);
    if(d<.004 && abs(g-b)<42) {
      let flat=mix([10,20,29],[31,45,54],smooth(.014,.011,abs(u)));
      const edge=abs(u)>.011 && abs(u)<.0125 && y>.39 && y<.510;
      flat=mix(flat,[228,237,236],edge?1:label(u,y));
      return mix(c,flat,smooth(.004,.0001,d));
    }
  }
  if(y>.341 && y<.441 && a<.042 && z>.106 && z<.137 && r>49 && abs(g-b)<18 && r>=b-2) {
    const u=x+.004*(.405-y);
    let base=mix([187,179,176],[238,236,231],smooth(.04,.016,a));
    const stripe=abs(y-.385-.8*x*x);
    base=mix(base,[192,182,179],smooth(.009,.006,stripe));
    base=mix(base,[137,126,125],.82*smooth(.0015,.00045,abs(abs(u)-.015)));
    const edge=smooth(.041,.032,a)*smooth(.341,.348,y)*smooth(.442,.408,y);
    return mix(c,base,edge);
  }
  if(y>.346 && y<.535 && a<.11 && z>.053 && g>85 && b-r>58 && g-r>52) {
    const tint=mix([23,136,161],[54,209,218],smooth(102,189,g));
    return mix(c,tint,.63*smooth(55,98,g-r));
  }
}
function astra(x,y,z,r,g,b,part) {
  const a=abs(x),c=[r,g,b];
  if(part===1 || part===2){
    const u=x-(part===1?.119:.135),v=y-(part===1?.835:.777);
    const U=(u+.177*v)/.030,V=(v-.20*u)/.032;
    const d=four(U,V);
    // Keep the actual metal silhouette, with inset enamel and centre jewel.
    let s=mix([46,42,57],[226,221,219],smooth(1.23,.99,d));
    s=mix(s,[89,87,105],smooth(.89,.74,d));
    s=mix(s,V>U?[255,249,239]:[211,209,220],smooth(.70,.56,d));
    s=mix(s,[85,80,105],smooth(.29,.19,four(U,V)));
    return s;
  }
  if(z<-.046 && abs(y-.516)<.024 && a<.027){
    const d=four(x/.019,(y-.516)/.020);
    const base=mix([52,56,93],[31,33,63],smooth(1.52,1.05,d));
    const s=mix(base,y>.516+x?[255,243,220]:[219,209,202],smooth(1.10,.91,d));
    return mix(c,s,smooth(.025,.019,hypot(x,y-.516)));
  }
  if(z>.032 && a>.133 && a<.217 && y>.376 && y<.435) {
    const u=a-.177, v=y-.405;
    const dist=hypot(u,v);
    if(dist<.028) {
      const U=(u-v)*.707,V=(v+u)*.707;
      const d=four(U/.024,V/.026);
      const base=mix([57,62,105],[35,36,67],smooth(1.55,1.04,d));
      const s=mix(base,V>U?[255,244,221]:[228,215,204],smooth(1.08,.91,d));
      return mix(c,s,smooth(.028,.022,dist));
    }
  }
}

// These spatial masks are asset-specific. Prevent accidental repeated baking.
const expected={
  Admin: 'f87b4e4157e936f074ae63180c7f5d5b2778daa2f909f9bd282b093dea67beaa',
  Astra: '44818314c7d02f514c6f60fc0dce031ccd0212a1f10026f220add8610c6e1a11',
  Astra4: 'c300c0721d1d225ba09140e30844cafb3b1e01c6e6ebf94223e0398154f3023a',
  Guard: '646658bfb7aeacc3d5272ed769b7a3accc0a8da45fa7778b5c54843b2083e3bc',
  Rabbit: '075e35d7dd49d365f5c8b6f0b1bcb36dbb82b42c422d373b4c0f28496bb34a31',
  Rabbit4: '18249317c0a498ca8bd52c0d62cb45ffdaa676ddb317c50085a22d26684692c5',
  Slug: '40954aa44f64e12dcbf9693bc7a64c4ec7470f04a7a7fc28c0c78898231f9591',
};
const [src,out,...only]=process.argv.slice(2);
assert(src && out,'Pass R1 character directory and a separate staging directory');
mkdirSync(out,{recursive:true});
for(const name of only.length?only:['Admin','Guard','Slug','Rabbit','Astra','Rabbit4','Astra4']){
  const actor=name.replace(/4$/,''), game=actor!==name, png=['Rabbit','Astra'].includes(actor);
  const file=join(src,'wildark-'+actor.toLowerCase(),game?'Game':'Web','WildArk-'+actor+(game?'':'-Web')+'.glb');
  const bytes=readFileSync(file);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),expected[name],
    'Expected the R1 asset for '+name+'. Recheck masks and component IDs before using other revisions.');
  const m=openModel(bytes), groups=components(m);
  const part=new Uint8Array(m.pos.length/3);
  if(actor==='Admin')fitPin(m,out);
  if(actor==='Guard')armour(m,groups);
  if(actor==='Astra'){
    for(const {ids,min:[x,y,z],max:[X,Y]} of groups) {
      if(x>.085 && X<.174 && z>.08 && y>.74 && Y<.872 && Y-y>.05)
        for(const i of ids)part[i]=y>.80?1:2;
    }
    assert(part.includes(1)&&part.includes(2));
  }
  const size=game?4096:png?2048:1024;
  const paint={Admin:admin,Guard:guard,Slug:slug,Rabbit:rabbit,Astra:astra}[actor];
  const {rgb,edits}=bake(m,size,(x,y,z,r,g,b,i)=>paint(x,y,z,r,g,b,part[i]),size/1024+1);
  assert(edits);
  const kind=png?'png':'webp';
  const atlas=encode(rgb,size,png||actor==='Admin'?kind:'enemy');
  writeFileSync(join(out,name+'.'+kind),atlas);
  m.raw[m.image]=atlas;
  const result=m.serialize();
  writeFileSync(join(out,name+'.glb'),result);
  console.log(name,edits,'touched texels',atlas.length,'atlas bytes',result.length,'glb bytes');
}
