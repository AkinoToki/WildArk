// Offline authoring pass for WildArk's *uncompressed* single-atlas characters.
// Geometry attributes other than NORMAL, and every animation stream, are copied
// exactly. No welding, UV repack, simplification, or material/rig replacement.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { basename, join } from 'node:path';
import { readGlb } from './mesh-assets.mjs';

const stride = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const Data = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
function readAccessor(doc, bytes, index) {
  const a=doc.accessors[index], v=doc.bufferViews[a.bufferView], T=Data[a.componentType], n=stride[a.type];
  assert(T && n && !a.sparse && !v.byteStride && !a.byteOffset);
  const copy=Buffer.from(bytes(v));
  return new T(copy.buffer,copy.byteOffset,a.count*n);
}
function asset(glb) {
  const {doc,bytes,jsonSize}=readGlb(glb);
  assert.equal(doc.meshes.length,1); assert.equal(doc.meshes[0].primitives.length,1);
  const p=doc.meshes[0].primitives[0], read=(key)=>readAccessor(doc,bytes,p.attributes[key]);
  const position=read('POSITION'), normal=read('NORMAL'), uv=read('TEXCOORD_0'),
    joints=read('JOINTS_0'), weights=read('WEIGHTS_0'), index=readAccessor(doc,bytes,p.indices);
  const names=doc.skins[0].joints.map(i=>doc.nodes[i].name);
  assert.equal(doc.images.length,1); assert.equal(doc.images[0].mimeType,'image/png');
  assert.equal(doc.materials[0].extensions.KHR_materials_unlit.constructor,Object);
  return {doc,bytes,jsonSize,p,position,normal,uv,joints,weights,index,names};
}
function repack(glb,a,overrides) {
  const {doc,bytes,jsonSize}=a; let length=0;const blobs=[];
  for(let i=0;i<doc.bufferViews.length;i++){
    const v=doc.bufferViews[i], block=overrides.get(i)??bytes(v);
    blobs.push(block,Buffer.alloc((-block.length)&3));
    v.byteOffset=length;v.byteLength=block.length;length+=block.length+((-block.length)&3);
  }
  doc.buffers[0].byteLength=length;
  const json=Buffer.from(JSON.stringify(doc)), padded=Buffer.concat([json,Buffer.alloc((-json.length)&3,32)]);
  const header=Buffer.from(glb.subarray(0,20));header.writeUInt32LE(28+padded.length+length,8);header.writeUInt32LE(padded.length,12);
  const bh=Buffer.from(glb.subarray(20+jsonSize,28+jsonSize));bh.writeUInt32LE(length,0);
  return Buffer.concat([header,padded,bh,...blobs]);
}
const tuple=(a,i,n)=>Array.from(a.subarray(i*n,(i+1)*n));
const xyz=(a,i)=>tuple(a,i,3).join(',');
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const normalized=a=>{const d=Math.hypot(...a);return a.map(x=>x/d)};
const packKey=(a,i)=>[...tuple(a.joints,i,4),...tuple(a.weights,i,4)].join(',');
function polishSeamNormals(a) {
  const {position,normal,uv,index,joints,names}=a;
  const dst=new Float32Array(normal), edges=new Map(), pairs=new Set(), links=new Map();
  const permitted=/^WA_(Ear|Fringe|Pony|Tuft|Bob|Coat|Hood)/; // no face, joints, markings, shoes, skirt or accessories
  const seamKey=(i,j)=>[xyz(position,i),xyz(position,j)].sort().join('|');
  for(let k=0;k<index.length;k+=3){
    for(let n=0;n<3;n++){
      let i=index[k+n],j=index[k+(n+1)%3];
      if(xyz(position,i)===xyz(position,j))continue;
      if(xyz(position,i)>xyz(position,j))[i,j]=[j,i];
      const key=seamKey(i,j);if(!edges.has(key))edges.set(key,[]);
      edges.get(key).push([i,j]);
    }
  }
  const hasUVSplit=(i,j)=>tuple(uv,i,2).some((v,k)=>v!==uv[j*2+k]);
  // Only a true two-sided geometric edge with a UV split, opposite index-side
  // endpoints, identical skin binding and already nearly smooth normals.
  // Multiple coincident shells/edges are excluded, never globally weld.
  const add=(i,j)=>{
    if(i===j||!hasUVSplit(i,j)||packKey(a,i)!==packKey(a,j)||!permitted.test(names[joints[i*4]]))return;
    const d=dot(tuple(normal,i,3),tuple(normal,j,3));
    if(d>=Math.cos(.5*Math.PI/180)||d<Math.cos(22*Math.PI/180))return;
    pairs.add([i,j].sort((a,b)=>a-b).join(':'));
    if(!links.has(i)) links.set(i,new Set());if(!links.has(j)) links.set(j,new Set());
    links.get(i).add(j);links.get(j).add(i);
  };
  for(const es of edges.values())if(es.length===2){const [[i,j],[k,l]]=es;if(i!==k||j!==l){add(i,k);add(j,l)}}
  let groups=0,points=0,maxDelta=0;const visited=new Set();
  for(const i of links.keys()){
    if(visited.has(i))continue;const work=[i],group=[];visited.add(i);
    while(work.length){const v=work.pop();group.push(v);for(const n of links.get(v)||[])if(!visited.has(n)){visited.add(n);work.push(n)}}
    // No transitive smoothing around a sharp corner.
    if(group.some(v=>group.some(w=>dot(tuple(normal,v,3),tuple(normal,w,3))<Math.cos(22*Math.PI/180))))continue;
    const avg=normalized(group.reduce((s,v)=>s.map((p,k)=>p+normal[v*3+k]),[0,0,0]));
    for(const v of group){maxDelta=Math.max(maxDelta,Math.acos(Math.max(-1,Math.min(1,dot(tuple(normal,v,3),avg))))*180/Math.PI);dst.set(avg,v*3)}
    groups++;points+=group.length;
  }
  return {normal:Buffer.from(dst.buffer),groups,points,maxDeltaDeg:maxDelta};
}

function textureMask(a,actor,n,filename) {
  const filter=actor==='rabbit'?/^WA_Ear_/:/^WA_(Bob|Fringe|Tuft)_/;
  const {uv,joints,weights,names,index,position,normal}=a;
  const strength=i=>{let v=0;for(let k=0;k<4;k++)if(filter.test(names[joints[i*4+k]]))v+=weights[i*4+k];return v};
  // Actual UV triangles, not arbitrary image rectangles. Selection requires
  // strong ownership at every corner, so eyes/skin/trim remain untouched.
  const selected=[];for(let t=0;t<index.length;t+=3){
    const ids=Array.from(index.subarray(t,t+3));
    if(ids.every(i=>strength(i)>.88))selected.push(ids);
  }
  // Rasterize the UV triangles into a binary coverage map. Using an
  // exact per-texel mask avoids an SVG delegate and any colour management.
  const pixels=Buffer.alloc(n*n), earHeight=actor==='rabbit'?new Float32Array(n*n):null;
  const cross=(ax,ay,bx,by)=>ax*by-ay*bx;
  for(const ids of selected){
    const [a,b,c]=ids.map(i=>[uv[i*2]*n,uv[i*2+1]*n]);
    const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),x1=Math.min(n-1,Math.ceil(Math.max(a[0],b[0],c[0])));
    const y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),y1=Math.min(n-1,Math.ceil(Math.max(a[1],b[1],c[1])));
    const det=cross(b[0]-a[0],b[1]-a[1],c[0]-a[0],c[1]-a[1]);
    if(Math.abs(det)<1e-10)continue;
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const px=x+.5-a[0],py=y+.5-a[1],u=cross(px,py,c[0]-a[0],c[1]-a[1])/det,v=cross(b[0]-a[0],b[1]-a[1],px,py)/det;
      if(u>=0&&v>=0&&u+v<=1) {
        const off=y*n+x;pixels[off]=255;
        // Front-facing ear surface only. Chart coordinates stay original;
        // height is the actual longitudinal coordinate of the model.
        if(earHeight){
          const [i,j,k]=ids, z = normal[i*3+2]*(1-u-v) + normal[j*3+2]*u + normal[k*3+2]*v;
          if(z>.12)earHeight[off]=position[i*3+1]*(1-u-v)+position[j*3+1]*u+position[k*3+1]*v;
        }
      }
    }
  }
  writeFileSync(filename,Buffer.concat([Buffer.from(`P5\n${n} ${n}\n255\n`),pixels]));
  return { triangles:selected.length,earHeight };
}
function magick(args,input){return execFileSync('magick',args,{input,stdio:'pipe',maxBuffer:100e6})}
function polishTexture(a,actor,n,input,output,temp){
  const coverageFile=join(temp,`${actor}-${n}-mask.pgm`),mask=join(temp,`${actor}-${n}-mask.png`),
    soft=join(temp,`${actor}-${n}-soft-mask.png`),blur=join(temp,`${actor}-${n}-filtered.png`);
  const {triangles,earHeight}=textureMask(a,actor,n,coverageFile);
  const q=n/2048,sigma=(actor==='rabbit'?5.0:2.3)*q,erode=Math.ceil(sigma*3.0),
    feather=(actor==='rabbit'?2.0:1.2)*q;
  magick([coverageFile,'-alpha','off','-colorspace','Gray','-threshold','45%',mask]);
  // Erosion is deliberately wider than the filter radius: no neighbouring
  // chart colour can reach paint that will be committed. Feather only inside.
  magick([mask,'-morphology','Erode',`Disk:${erode}`,'-blur',`0x${feather}`,mask,'-compose','Multiply','-composite','-evaluate','multiply',actor==='rabbit'?'0.75':'0.44',soft]);
  // Blend a low frequency sample from its own UV island. Do not sharpen or
  // bleach the whole atlas. Broad colour, outline and original alpha stay.
  magick([input,'-channel','RGB','-blur',`0x${sigma}`,'+channel',blur]);
  // Blend raw samples only where mask>0, preserving all protected texels
  // byte-for-byte, and keep the source sRGB palette rather than regrading it.
  const orig=magick([input,'-depth','8','rgb:-']), low=magick([blur,'-depth','8','rgb:-']),
    coverage=magick([soft,'-depth','8','gray:-']);
  assert.equal(orig.length,n*n*3);assert.equal(low.length,orig.length);assert.equal(coverage.length,n*n);
  // For Rabbit's visibly speckled ear interior, derive a very restrained
  // longitudinal colour ramp from the original warm midtone texels. This is
  // not a new palette: unpainted rim/light trim/dark contour are protected.
  const earRamp=earHeight?new Map():null, earBin=y=>Math.min(23,Math.max(0,Math.floor((y-.78)/.24*24)));
  const warm=(r,g,b)=>r>92&&r<218&&g<175&&r-g>16&&g-b>0&&r-b>22;
  if(earRamp) for(let p=0;p<coverage.length;p++){
    const y=earHeight[p],i=p*3;if(coverage[p]<40||y<.79||!warm(orig[i],orig[i+1],orig[i+2]))continue;
    const k=earBin(y);if(!earRamp.has(k))earRamp.set(k,[[],[],[]]);const a=earRamp.get(k);
    for(let c=0;c<3;c++)a[c].push(orig[i+c]);
  }
  if(earRamp)for(const [k,a] of earRamp){
    if(a[0].length<50){earRamp.delete(k);continue}
    earRamp.set(k,a.map(x=>{x.sort((a,b)=>a-b);return x[Math.floor(x.length/2)]}));
  }
  function rampAt(y){
    const t=(y-.78)/.24*24-.5,k=Math.floor(t),frac=t-k,
      a=earRamp.get(k),b=earRamp.get(k+1);
    if(a&&b)return a.map((v,c)=>v*(1-frac)+b[c]*frac);return a??b;
  }
  let changed=0,covered=0,maxDelta=0,rampPixels=0;
  for(let p=0;p<coverage.length;p++){
    if(!coverage[p])continue;covered++;const f=coverage[p]/255;
    let any=false;
    const i=p*3, ramp=earRamp&&earHeight[p]>.81&&warm(orig[i],orig[i+1],orig[i+2])?rampAt(earHeight[p]):null;
    if(ramp)rampPixels++;
    for(let c=0;c<3;c++){
      const k=i+c, target=ramp?low[k]*.35+ramp[c]*.65:low[k];
      const next=Math.round(orig[k]+(target-orig[k])*f);
      maxDelta=Math.max(maxDelta,Math.abs(next-orig[k]));any||=next!==orig[k];orig[k]=next;
    }if(any)changed++;
  }
  magick(['-size',`${n}x${n}`,'-depth','8','rgb:-','-set','colorspace','sRGB','-define','png:color-type=2','-define','png:compression-level=9',output],orig);
  return {triangles,sigma,erode,feather,covered,changed,maxDelta,rampPixels};
}

const [actor,root,mode='preview',temp='character-polish-work']=process.argv.slice(2);
assert(['rabbit','astra'].includes(actor)&&root,'Usage: node scripts/character-polish.mjs rabbit|astra <character-root> [preview|apply] [workdir]');
assert(['preview','apply'].includes(mode));mkdirSync(temp,{recursive:true});
const name='WildArk-'+actor[0].toUpperCase()+actor.slice(1), results=[];
for(const [kind,n,texture] of [['Web',2048,'WA_BaseColor_2K.png'],['Game',4096,'WA_BaseColor.png']]){
  const path=join(root,kind,name+(kind==='Web'?'-Web':'')+'.glb'), glb=readFileSync(path), a=asset(glb);
  const texPath=join(root,'Textures',texture),candidate=join(temp,`${actor}-${n}-polished.png`);
  const textureData=polishTexture(a,actor,n,texPath,candidate,temp),ns=polishSeamNormals(a);
  const imageView=a.doc.images[0].bufferView,normalView=a.doc.accessors[a.p.attributes.NORMAL].bufferView,
    updated=repack(glb,a,new Map([[imageView,readFileSync(candidate)],[normalView,ns.normal]]));
  const out=mode==='apply'?path:join(temp,basename(path));
  writeFileSync(out,updated);if(mode==='apply')writeFileSync(texPath,readFileSync(candidate));
  const {normal,...normalStats}=ns;results.push({kind,bytesBefore:glb.length,bytesAfter:updated.length,texture: textureData,normal:normalStats});
}
console.log(JSON.stringify(results,null,2));
