// Offline only. Inspect and edit the shipped bind-space mesh without a glTF
// round trip, including Meshopt secondary buffers and normalised 16-bit UVs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const meshopt = 'EXT_meshopt_compression';
const types = { 5120:Int8Array, 5121:Uint8Array, 5123:Uint16Array, 5125:Uint32Array, 5126:Float32Array };
const magick = (input, ...args) => execFileSync('magick',args,{input,maxBuffer:128*1024*1024});
export function pixels(input,size) {
  return magick(input,'-', '-resize',String(size),'-depth','8','rgb:-');
}
export function encode(rgb,size,kind) {
  const args=kind==='png'?['-define','png:color-type=2','png:-']:
    kind==='enemy'?['-define','webp:method=5','-define','webp:use-sharp-yuv=true','-quality','95','webp:-']:
    ['-define','webp:method=5','-define','webp:lossless=true','webp:-'];
  return magick(rgb,'-size',size+'x'+size,'-depth','8','rgb:-','-set','colorspace','sRGB','-strip',...args);
}
export function openModel(glb) {
  assert.equal(glb.toString('ascii',0,4),'glTF');
  assert.equal(glb.readUInt32LE(8),glb.length);
  const length=glb.readUInt32LE(12);
  const doc=JSON.parse(glb.subarray(20,20+length)), bin=glb.subarray(length+28);
  const blocks=doc.bufferViews.map(v=>v.extensions?.[meshopt]??v);
  const raw=blocks.map(v=>{
    assert.equal(v.buffer,0);
    const start=v.byteOffset??0;
    return bin.subarray(start,start+v.byteLength);
  });
  const streams=new Map();
  function attr(i) {
    const a=doc.accessors[i], k=a.bufferView, e=blocks[k], v=doc.bufferViews[k];
    assert(!a.sparse && !a.byteOffset && (!v.byteStride || v.byteStride===e.byteStride));
    if (!streams.has(k)) {
      const b=Buffer.alloc(v.byteLength);
      if(e.mode) MeshoptDecoder.decodeGltfBuffer(b,e.count,e.byteStride,raw[k],e.mode,e.filter);
      else raw[k].copy(b);
      streams.set(k,b);
    }
    const b=streams.get(k);
    return new types[a.componentType](b.buffer,b.byteOffset,b.length/types[a.componentType].BYTES_PER_ELEMENT);
  }
  function saveAttribute(i) {
    const a=doc.accessors[i], k=a.bufferView,e=blocks[k], bytes=streams.get(k);
    assert(!e.filter);
    if(a.min && a.max){
      const stride=a.type==='VEC4'?4:3; assert(['VEC3','VEC4'].includes(a.type));
      const data=attr(i);
      for(let d=0;d<stride;d++){
        let lo=Infinity, hi=-Infinity;
        for(let j=d;j<data.length;j+=stride){ lo=Math.min(lo,data[j]); hi=Math.max(hi,data[j]); }
        a.min[d]=lo; a.max[d]=hi;
      }
    }
    raw[k]=e.mode?Buffer.from(MeshoptEncoder.encodeGltfBuffer(bytes,e.count,e.byteStride,e.mode)):bytes;
  }
  function serialize() {
    const arrays=[];
    let offset=0;
    for (const [i,block] of raw.entries()){
      const layout=blocks[i], pad=(-block.length)&3;
      layout.byteOffset=offset; layout.byteLength=block.length;
      arrays.push(block,Buffer.alloc(pad)); offset+=block.length+pad;
    }
    doc.buffers[0].byteLength=offset;
    const json=Buffer.from(JSON.stringify(doc)), padding=Buffer.alloc((-json.length)&3,32);
    const head=Buffer.from(glb.subarray(0,20)), bh=Buffer.from(glb.subarray(20+length,28+length));
    head.writeUInt32LE(28+json.length+padding.length+offset,8);
    head.writeUInt32LE(json.length+padding.length,12); bh.writeUInt32LE(offset);
    return Buffer.concat([head,json,padding,bh,...arrays]);
  }
  const p=doc.meshes[0].primitives[0], a=p.attributes;
  const uv=attr(a.TEXCOORD_0);
  const texture=doc.textures[doc.materials[p.material].pbrMetallicRoughness.baseColorTexture.index];
  const image=doc.images[texture.source??texture.extensions.EXT_texture_webp.source];
  return {doc,attr,saveAttribute,raw,serialize, image:image.bufferView,
    pos:attr(a.POSITION), uv:uv instanceof Uint16Array?Float32Array.from(uv,x=>x/65535):uv,
    index:attr(p.indices), bones:doc.skins?.[0].joints.map(i=>doc.nodes[i].name),
    ids:a.JOINTS_0===undefined?null:attr(a.JOINTS_0)};
}

// Barycentric samples at texel centres. A caller may project into a fixed
// camera instead of atlas space to audit what is actually visible.
export function raster({index,uv},n,visit) {
  for(let i=0;i<index.length;i+=3) {
    const a=index[i],b=index[i+1],c=index[i+2];
    const ax=uv[a*2]*n-.5, ay=uv[a*2+1]*n-.5;
    const bx=uv[b*2]*n-.5, by=uv[b*2+1]*n-.5;
    const cx=uv[c*2]*n-.5, cy=uv[c*2+1]*n-.5;
    const det=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay);
    if(Math.abs(det)<1e-9)continue;
    const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx))), x1=Math.min(n-1,Math.max(ax,bx,cx));
    const y0=Math.max(0,Math.ceil(Math.min(ay,by,cy))), y1=Math.min(n-1,Math.max(ay,by,cy));
    for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++) {
      const q=((x-ax)*(cy-ay)-(y-ay)*(cx-ax))/det;
      const r=((bx-ax)*(y-ay)-(by-ay)*(x-ax))/det;
      if(q>=0 && r>=0 && q+r<=1) visit(y*n+x,a,b,c,1-q-r,q,r);
    }
  }
}

// Components are labelled in memory only. Never collapse UV seams in the asset.
export function components({pos,index}) {
  const parent=Int32Array.from({length:pos.length/3},(_,i)=>i);
  const seen=new Map(), groups=new Map();
  function root(i) {
    while(i!==parent[i]) { parent[i]=parent[parent[i]]; i=parent[i]; }
    return i;
  }
  for(let i=0;i<parent.length;i++){
    const key=pos.subarray(3*i,3*i+3).join('/');
    if(seen.has(key))parent[i]=seen.get(key); else seen.set(key,i);
  }
  for(let i=0;i<index.length;i+=3){
    const a=root(index[i]);
    parent[root(index[i+1])]=a; parent[root(index[i+2])]=a;
  }
  for(let i=0;i<parent.length;i++){
    const k=root(i);
    if(!groups.has(k))groups.set(k,{ids:[],min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]});
    const {ids,min,max}=groups.get(k);
    ids.push(i);
    for(let d=0;d<3;d++) {
      min[d]=Math.min(min[d],pos[i*3+d]); max[d]=Math.max(max[d],pos[i*3+d]);
    }
  }
  return [...groups.values()];
}

// Bake a bind-space pattern into existing UVs. Padding only spreads from
// changed texels, stopping at the Voronoi boundary with untouched islands.
export function bake(m,n,paint,padding) {
  const rgb=pixels(m.raw[m.image],n), owners=new Uint8Array(n*n), changed=new Uint8Array(n*n);
  assert.equal(rgb.length,n*n*3);
  const P=m.pos;
  let edits=0;
  raster(m,n,(i,a,b,c,t,u,v)=>{
    if(owners[i])return;
    owners[i]=1;
    const A=a*3,B=b*3,C=c*3,j=i*3;
    const x=P[A]*t+P[B]*u+P[C]*v,y=P[A+1]*t+P[B+1]*u+P[C+1]*v,z=P[A+2]*t+P[B+2]*u+P[C+2]*v;
    const color=paint(x,y,z,rgb[j],rgb[j+1],rgb[j+2],a);
    if(!color)return;
    for(let k=0;k<3;k++)rgb[j+k]=Math.max(0,Math.min(255,Math.round(color[k])));
    changed[i]=1; edits++;
  });
  for(let step=1;step<=padding;step++){
    for(let y=0;y<n;y++) for(let x=0;x<n;x++){
      const i=y*n+x;
      if(owners[i])continue;
      let donor=-1;
      for(const k of [x?i-1:-1,x<n-1?i+1:-1,i-n,i+n]){
        if(owners[k]===step){ donor=k; if(!changed[k])break; }
      }
      if(donor<0)continue;
      owners[i]=step+1;
      if(!changed[donor])continue;
      changed[i]=1;
      for(let d=0;d<3;d++)rgb[3*i+d]=rgb[3*donor+d];
    }
  }
  return {rgb,edits};
}
