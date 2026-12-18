import * as T from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { modelUrl } from '../core/ModelAsset';
import { SurfacePaint } from '../visuals/Weathering';
import ferryUrl from '../assets/environment/ferry/Ferry.glb?url';

// Bridge, aerial and deck fittings were modelled in the tilted hull's own
// coordinate system. The hull, gangway, machinery and colliders never move.
export async function installFerry(root:T.Group,loader?:Pick<GLTFLoader,'loadAsync'>) {
  if (!loader) return;
  const proxy=root.getObjectByName('归港号 · 驾驶舱远景');
  if (!(proxy instanceof T.Mesh) || !proxy.parent || proxy.parent instanceof T.LOD) return;
  const hull=proxy.parent;
  try {
    const {scene}=await loader.loadAsync(await modelUrl(ferryUrl));
    if (proxy.parent!==hull) return;
    // Use the same steel, rain and projected shaft uniforms as the hull.
    // The Blender source keeps both paints as independently editable slots.
    const parts=scene.getObjectsByProperty('isMesh',true);
    if (!parts.length) throw new Error('Empty wheelhouse');
    for(const part of parts){
      if (!(part instanceof T.Mesh) || !part.geometry.hasAttribute('color'))
        throw new Error('Missing ferry vertex paint');
      const finish=part.material.name==='Steel' ? SurfacePaint.Steel : SurfacePaint.Enamel;
      const paints=new Uint8Array(part.geometry.getAttribute('position').count).fill(finish);
      part.geometry.setAttribute('surfacePaint',new T.BufferAttribute(paints,1));
      part.material=proxy.material;
      part.castShadow=part.receiveShadow=true;
    }
    const lod=new T.LOD();
    lod.name='归港号 · 船桥';
    lod.addLevel(scene,0);
    lod.addLevel(proxy,58,.12);
    hull.add(lod);
  } catch (error) {
    console.warn('Using the painted ferry bridge',error);
  }
}
