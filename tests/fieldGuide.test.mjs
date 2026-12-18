import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { Texture, SkinnedMesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { AdminRig } from '../src/visuals/AdminRig';
import { OperatorMotion } from '../src/visuals/OperatorMotion';
import { OperatorSwitch } from '../src/player/OperatorSwitch';
import { briefing } from '../src/player/FieldGuide';

it('loads the real skin, clasp and two independently weighted tapes on the Astra motion skeleton',async()=>{
  const data=readFileSync('src/assets/characters/wildark-admin/Web/WildArk-Admin-Web.glb');
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(()=>({name:'EXT_texture_webp',loadTexture:async()=>new Texture()}));
  const {scene}=await loader.parseAsync(Uint8Array.from(data).buffer,'');
  const rig=new AdminRig(scene);
  new OperatorMotion(rig.skin.skeleton,true);
  const used=new Set();
  scene.traverse(mesh=>{
    if (!(mesh instanceof SkinnedMesh)) return;
    const {skinWeight:w,skinIndex:i}=mesh.geometry.attributes;
    let max=0;
    for(let j=0;j<w.count;j++){
      max=Math.max(max,Math.abs(w.getX(j)+w.getY(j)+w.getZ(j)+w.getW(j)-1));
      used.add(mesh.skeleton.bones[i.getX(j)].name);
    }
    expect(max).toBeLessThan(.0001);
  });
  for(const name of ['WA_Pin_R','WA_Tape_L_02','WA_Tape_R_02','WA_Pauldron_L_01','WA_Belt_R_02']) expect(used.has(name)).toBe(true);
});

it('restores the previous operator after a guide handoff',async()=>{
  const actor=()=>({activate:vi.fn(),deactivate:vi.fn(),update:vi.fn()});
  const guide=actor(),astra=actor(),sw=new OperatorSwitch(async()=>astra);
  await sw.toggle();
  sw.commit({hp:1,locomotion:'grounded'});
  sw.toggleGuide(guide);
  expect(sw.asAstra).toBe(false);
  expect(sw.asGuide).toBe(true);
  sw.cancel();
  sw.toggleGuide(guide);
  expect(sw.asAstra).toBe(true);
  expect(astra.activate).toHaveBeenCalledTimes(2);
  expect(guide.deactivate).toHaveBeenCalledOnce();
});

it('selects the next unfinished beacon or the east letter route',()=>{
  const route={lake:true,rift:false,tower:false};
  expect(briefing(route,false,false)).toContain('Z-01');
  expect(briefing(route,true,false)).toContain('黄匣');
  expect(briefing({...route,rift:true},false,false)).toContain('Z-04');
});
