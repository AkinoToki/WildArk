import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { packStreams, readGlb } from './mesh-assets.mjs';

// Vertex-painted, self-contained Blender props only. Keep PBR, authored
// normals, occlusion colours and extension data, with no character atlas.
export async function packProp(glb) {
  const data=readGlb(Buffer.from(glb));
  const {doc}=data;
  assert(!doc.buffers[0].uri && !doc.images?.length && !doc.textures?.length, 'Expected a self-contained painted prop');
  for(const mesh of doc.meshes) for(const p of mesh.primitives) {
    assert((p.mode??4)===4 && p.indices!==undefined, 'Expected indexed triangles');
    for(const key of ['POSITION','NORMAL','COLOR_0']) assert(p.attributes[key]!==undefined, 'Missing '+key);
  }
  // Shorten insignificant mantissa tails before delta compression. Keep
  // standard float accessors. Maximum position error per axis is 0.031 mm.
  const visited=new Set();
  for (const mesh of doc.meshes) for (const {attributes} of mesh.primitives) {
    for(const [name,index] of Object.entries(attributes)){
      if(visited.has(index)) continue;
      visited.add(index);
      const a=doc.accessors[index];
      if(a.componentType!==5126 || a.type!=='VEC3') continue;
      const raw=data.bytes(doc.bufferViews[a.bufferView]);
      assert(raw.length===12*a.count && !a.byteOffset);
      const steps=name==='POSITION'?16384:4096;
      const round=v=>Math.round(v*steps)/steps;
      for(let i=0;i<raw.length;i+=4) raw.writeFloatLE(round(raw.readFloatLE(i)),i);
      if(a.min) a.min=a.min.map(round);
      if(a.max) a.max=a.max.map(round);
    }
  }
  return packStreams(glb,data);
}

const paintedModels = ['garden-station/GardenStation', 'ferry/Ferry', 'viaduct/Viaduct']
  .map(asset=>'/environment/'+asset+'.glb?url');

export function propAssets() {
  return {
    name:'wildark-painted-props', apply:'build', enforce:'pre',
    async load(id) {
      if(id.endsWith('/deep-mine/Excavator.glb?url')){
        // Compress vertex streams, keeping the four embedded texture views.
        const file=id.split('?')[0], glb=readFileSync(file), data=readGlb(glb);
        const source=await packStreams(glb,data,(views,append)=>{
          for(const image of data.doc.images){
            const encoded=data.bytes(data.doc.bufferViews[image.bufferView]);
            image.bufferView=views.push(append(encoded))-1;
          }
        });
        const ref=this.emitFile({type:'asset',name:basename(file),source});
        return 'export default import.meta.ROLLUP_FILE_URL_'+ref+';';
      }
      if(!paintedModels.some(path=>id.endsWith(path))) return;
      const file=id.split('?')[0];
      const source=await packProp(readFileSync(file));
      const ref=this.emitFile({type:'asset', name:basename(file), source});
      return 'export default import.meta.ROLLUP_FILE_URL_'+ref+';';
    },
  };
}
